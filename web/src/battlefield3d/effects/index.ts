// 3D battlefield effects layer: black-powder smoke, muzzle and gun flashes, roundshot with
// ground-skip grazes, arrow volleys, cavalry/route dust and contact haze. Presentation only: it
// reads the authoritative recent-event window (FrameInput.recent) and never touches simulation.
//
// Draw calls: one instanced billboard mesh for smoke + dust + flashes (premultiplied alpha, so
// additive flashes share the batch), one instanced mesh for projectiles, one for graze decals.
import * as THREE from "three";
import type { EffectsLayer, FrameInput, LayerContext, QualitySettings } from "../types";
import { EffectScheduler, sampleDecal, samplePuff, sampleProjectile, type EffectBudgets, type Puff,
  type ProjectileSample, type PuffSample } from "./schedule";
import { createChurnedEarthTexture, createEffectAtlas, createSmokeAtlas } from "./textures";
import { hash01 } from "./random";

export { EffectScheduler } from "./schedule";

/** Hard caps derived from the quality preset. */
export function effectBudgets(settings: QualitySettings): EffectBudgets {
  return {
    smoke: Math.max(0, Math.floor(settings.smokeBudget)),
    sparks: Math.max(0, Math.floor(settings.sparkBudget)),
    dust: Math.max(0, Math.floor(settings.dustBudget)),
    projectiles: Math.max(16, Math.round(settings.sparkBudget * 0.6)),
    decals: settings.quality === "low" ? 24 : settings.quality === "medium" ? 48 : 64,
  };
}

/** Highest per-puff opacity for smoke and dust, so tactical information always reads through. */
export const smokeOpacityCap = 0.3;

const particleVertex = /* glsl */`
attribute vec4 iPosSize;
attribute vec4 iColor;
attribute vec2 iMisc;
varying vec2 vUv;
varying vec2 vSmokeUv;
varying vec4 vColor;
varying float vAdditive;
varying float vTile;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(iPosSize.xyz, 1.0);
  float c = cos(iMisc.x), s = sin(iMisc.x);
  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
  mvPosition.xy += q * iPosSize.w;
  // iMisc.y = tile (0 puff, 1 flash) + 2 * additive + 4 * smoke variant (0..3).
  float variant = floor(iMisc.y / 4.0);
  float code = iMisc.y - variant * 4.0;
  float tile = mod(code, 2.0);
  vAdditive = step(1.5, code);
  vTile = tile;
  vUv = vec2((uv.x + tile) * 0.5, uv.y);
  vSmokeUv = (uv + vec2(mod(variant, 2.0), floor(variant / 2.0))) * 0.5;
  vWorld = (modelMatrix * vec4(iPosSize.xyz, 1.0)).xyz;
  vColor = iColor;
  // Fade puffs that are almost on the camera so ground views never fill with a wall of smoke.
  vColor.a *= smoothstep(0.25, 1.6, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fogMix = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  lin = mix(lin, fogColor, fogFactor);
#endif
#ifdef TONE_MAPPING
  lin = toneMapping(lin);
#endif`;

const particleFragment = /* glsl */`
uniform sampler2D map;
uniform sampler2D smokeMap;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uLit;
varying vec2 vUv;
varying vec2 vSmokeUv;
varying vec4 vColor;
varying float vAdditive;
varying float vTile;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  // Both fetched (no texture reads in divergent branches): wispy smoke cell, or the flash tile.
  vec4 t = mix(texture2D(smokeMap, vSmokeUv), texture2D(map, vUv), vTile);
  float a = t.a * vColor.a;
  if (a < 0.002) discard;
  vec3 lin = pow(vColor.rgb, vec3(2.2)) * t.rgb;
  // Sun-lit smoke (after the trailer renderer): a faint warm cast, and thin edges glow when the
  // camera looks towards the sun through them (forward scattering). Flashes are left as they are.
  float lit = uLit * (1.0 - vAdditive) * (1.0 - vTile);
  float forward = pow(max(dot(normalize(vWorld - cameraPosition), uSunDir), 0.0), 6.0);
  lin *= mix(vec3(1.0), uSunColor, 0.12 * lit) * (1.0 + lit * forward * 1.1 * (1.0 - t.a) * uSunColor);
  ${fogMix}
  vec3 c = linearToOutputTexel(vec4(lin, 1.0)).rgb;
  // Premultiplied alpha: additive flashes write zero alpha so they brighten instead of cover.
  gl_FragColor = vec4(c * a, a * (1.0 - vAdditive));
}`;

const decalVertex = /* glsl */`
attribute vec4 iDecal;
attribute vec2 iDecalB;
varying vec2 vUv;
varying float vAlpha;
#include <fog_pars_vertex>
void main() {
  float c = cos(iDecalB.x), s = sin(iDecalB.x);
  vec3 p = vec3(c * position.x - s * position.z, position.y, s * position.x + c * position.z) * iDecal.w + iDecal.xyz;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vUv = uv;
  vAlpha = iDecalB.y;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const decalFragment = /* glsl */`
uniform sampler2D map;
varying vec2 vUv;
varying float vAlpha;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  float a = t.a * vAlpha;
  if (a < 0.003) discard;
  vec3 lin = t.rgb;
  ${fogMix}
  gl_FragColor = vec4(linearToOutputTexel(vec4(lin, 1.0)).rgb * a, a);
}`;

const premultiplied = {
  transparent: true, depthWrite: false, fog: true,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Opacity multiplier for smoke/dust: thinner when the camera is high or looking straight down. */
export function smokeVisibility(camera: THREE.Camera): number {
  const direction = camera.getWorldDirection(new THREE.Vector3());
  const steep = Math.min(1, Math.max(0, -direction.y));
  const height = camera.getWorldPosition(new THREE.Vector3()).y;
  return (1 - 0.6 * smoothstep(0.55, 0.95, steep)) * (1 - 0.35 * smoothstep(35, 110, height));
}

/** Which of the four wispy smoke-atlas cells a puff uses: stable for the puff's whole life. */
export function smokeVariant(puff: Pick<Puff, "event" | "birth" | "x">): number {
  return Math.floor(hash01(puff.event * 131 + puff.birth * 17 + Math.round(puff.x * 7)) * 4) & 3;
}

export function createEffectsLayer(ctx: LayerContext): EffectsLayer {
  const budgets = effectBudgets(ctx.settings);
  const scheduler = new EffectScheduler({ ...budgets, heightAt: ctx.heightAt });
  const object = new THREE.Group();
  object.name = "battlefield-effects";

  // Billboards: smoke, dust and flashes in one batch.
  const capacity = Math.max(1, budgets.smoke + budgets.dust + budgets.sparks);
  const atlas = createEffectAtlas();
  const smokeAtlas = createSmokeAtlas(ctx.settings.quality === "low" ? 64 : 128);
  const quad = new THREE.PlaneGeometry(1, 1);
  const particleGeometry = new THREE.InstancedBufferGeometry();
  particleGeometry.setIndex(quad.getIndex());
  particleGeometry.setAttribute("position", quad.getAttribute("position"));
  particleGeometry.setAttribute("uv", quad.getAttribute("uv"));
  const posSize = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const misc = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
  particleGeometry.setAttribute("iPosSize", posSize);
  particleGeometry.setAttribute("iColor", colors);
  particleGeometry.setAttribute("iMisc", misc);
  particleGeometry.instanceCount = 0;
  const particleMaterial = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: atlas }, smokeMap: { value: smokeAtlas },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) }, uLit: { value: 0 } },
    vertexShader: particleVertex, fragmentShader: particleFragment, ...premultiplied,
  });
  const particles = new THREE.Mesh(particleGeometry, particleMaterial);
  particles.name = "effects-particles";
  particles.frustumCulled = false;
  particles.renderOrder = 20;
  particles.visible = false;
  object.add(particles);

  // Projectiles: roundshot (iron balls) and arrows (stretched spindles), lit by the scene.
  const projectileGeometry = new THREE.OctahedronGeometry(1, 1);
  const projectileMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.3 });
  const projectiles = new THREE.InstancedMesh(projectileGeometry, projectileMaterial, Math.max(1, budgets.projectiles));
  projectiles.name = "effects-projectiles";
  projectiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  projectiles.setColorAt(0, new THREE.Color());
  projectiles.frustumCulled = false;
  projectiles.count = 0;
  projectiles.visible = false;
  object.add(projectiles);

  // Churned-earth decals at roundshot grazes (bounded, fading).
  const earth = createChurnedEarthTexture();
  const ground = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const decalGeometry = new THREE.InstancedBufferGeometry();
  decalGeometry.setIndex(ground.getIndex());
  decalGeometry.setAttribute("position", ground.getAttribute("position"));
  decalGeometry.setAttribute("uv", ground.getAttribute("uv"));
  const decalCapacity = Math.max(1, budgets.decals);
  const decalA = new THREE.InstancedBufferAttribute(new Float32Array(decalCapacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const decalB = new THREE.InstancedBufferAttribute(new Float32Array(decalCapacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
  decalGeometry.setAttribute("iDecal", decalA);
  decalGeometry.setAttribute("iDecalB", decalB);
  decalGeometry.instanceCount = 0;
  const decalMaterial = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: earth } },
    vertexShader: decalVertex, fragmentShader: decalFragment, ...premultiplied,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const decals = new THREE.Mesh(decalGeometry, decalMaterial);
  decals.name = "effects-decals";
  decals.frustumCulled = false;
  decals.renderOrder = 1;
  decals.visible = false;
  object.add(decals);

  // Per-frame scratch (no allocation in the render loop).
  const sample: PuffSample = { x: 0, y: 0, z: 0, size: 0, alpha: 0, rot: 0 };
  const shot: ProjectileSample = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
  const staging = new Float32Array(capacity * 10);
  const depth = new Float32Array(capacity);
  const order: number[] = [];
  const cameraPosition = new THREE.Vector3(), cameraDirection = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion(), heading = new THREE.Vector3(), xAxis = new THREE.Vector3(1, 0, 0);
  const iron = new THREE.Color().setRGB(0.13, 0.13, 0.14, THREE.SRGBColorSpace);
  const shaft = new THREE.Color().setRGB(0.36, 0.29, 0.2, THREE.SRGBColorSpace);
  const counts = { smoke: 0, sparks: 0, dust: 0, projectiles: 0, decals: 0 };

  function stagePool(items: readonly Puff[], tick: number, fade: number, key: "smoke" | "dust" | "sparks", n: number) {
    let visible = 0;
    for (const puff of items) {
      if (n >= capacity || !samplePuff(puff, tick, scheduler.wind, sample)) continue;
      const alpha = puff.additive ? sample.alpha : Math.min(smokeOpacityCap, sample.alpha) * fade;
      if (alpha < 0.003 || sample.size <= 0) continue;
      const o = n * 10;
      staging[o] = sample.x; staging[o + 1] = sample.y; staging[o + 2] = sample.z; staging[o + 3] = sample.size;
      staging[o + 4] = puff.r; staging[o + 5] = puff.g; staging[o + 6] = puff.b; staging[o + 7] = alpha;
      staging[o + 8] = sample.rot; staging[o + 9] = puff.tile + (puff.additive ? 2 : 0) + 4 * smokeVariant(puff);
      depth[n] = (sample.x - cameraPosition.x) * cameraDirection.x + (sample.y - cameraPosition.y) * cameraDirection.y +
        (sample.z - cameraPosition.z) * cameraDirection.z;
      n++; visible++;
    }
    counts[key] = visible;
    return n;
  }

  function update(input: FrameInput) {
    const { frame, tick, recent, overlay, camera } = input;
    scheduler.update(frame, tick, recent, !!overlay.reduced);
    camera.getWorldPosition(cameraPosition);
    camera.getWorldDirection(cameraDirection);
    const fade = smokeVisibility(camera);

    let n = 0;
    n = stagePool(scheduler.smoke.items, tick, fade, "smoke", n);
    n = stagePool(scheduler.dust.items, tick, fade, "dust", n);
    n = stagePool(scheduler.sparks.items, tick, 1, "sparks", n);
    // Back-to-front so overlapping translucent puffs blend correctly.
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => depth[b] - depth[a]);
    const p = posSize.array as Float32Array, c = colors.array as Float32Array, m = misc.array as Float32Array;
    for (let k = 0; k < n; k++) {
      const o = order[k] * 10;
      p[k * 4] = staging[o]; p[k * 4 + 1] = staging[o + 1]; p[k * 4 + 2] = staging[o + 2]; p[k * 4 + 3] = staging[o + 3];
      c[k * 4] = staging[o + 4]; c[k * 4 + 1] = staging[o + 5]; c[k * 4 + 2] = staging[o + 6]; c[k * 4 + 3] = staging[o + 7];
      m[k * 2] = staging[o + 8]; m[k * 2 + 1] = staging[o + 9];
    }
    particleGeometry.instanceCount = n;
    particles.visible = n > 0;
    if (n > 0) {
      posSize.clearUpdateRanges(); colors.clearUpdateRanges(); misc.clearUpdateRanges();
      posSize.addUpdateRange(0, n * 4); colors.addUpdateRange(0, n * 4); misc.addUpdateRange(0, n * 2);
      posSize.needsUpdate = colors.needsUpdate = misc.needsUpdate = true;
    }

    let shots = 0;
    for (const projectile of scheduler.projectiles.items) {
      if (shots >= budgets.projectiles || !sampleProjectile(projectile, tick, shot)) continue;
      position.set(shot.x, shot.y, shot.z);
      if (projectile.kind === "ball") {
        quaternion.identity();
        scale.setScalar(projectile.size);
        projectiles.setColorAt(shots, iron);
      } else {
        heading.set(shot.dx, shot.dy, shot.dz);
        if (heading.lengthSq() < 1e-9) heading.set(1, 0, 0);
        quaternion.setFromUnitVectors(xAxis, heading.normalize());
        scale.set(0.2, 0.016, 0.016);
        projectiles.setColorAt(shots, shaft);
      }
      projectiles.setMatrixAt(shots++, matrix.compose(position, quaternion, scale));
    }
    projectiles.count = shots;
    projectiles.visible = shots > 0;
    counts.projectiles = shots;
    if (shots > 0) {
      projectiles.instanceMatrix.needsUpdate = true;
      if (projectiles.instanceColor) projectiles.instanceColor.needsUpdate = true;
    }

    let marks = 0;
    const da = decalA.array as Float32Array, db = decalB.array as Float32Array;
    for (const decal of scheduler.decals.items) {
      const alpha = marks < decalCapacity ? sampleDecal(decal, tick) : 0;
      if (alpha <= 0.003) continue;
      da[marks * 4] = decal.x; da[marks * 4 + 1] = decal.y; da[marks * 4 + 2] = decal.z; da[marks * 4 + 3] = decal.size;
      db[marks * 2] = decal.rot; db[marks * 2 + 1] = alpha;
      marks++;
    }
    decalGeometry.instanceCount = marks;
    decals.visible = marks > 0;
    counts.decals = marks;
    if (marks > 0) decalA.needsUpdate = decalB.needsUpdate = true;
  }

  return {
    object,
    update,
    setLighting(sunDirection: THREE.Vector3, sunColor: THREE.ColorRepresentation) {
      particleMaterial.uniforms.uSunDir.value.copy(sunDirection).normalize();
      particleMaterial.uniforms.uSunColor.value.set(sunColor);
      particleMaterial.uniforms.uLit.value = 1;
    },
    stats: () => ({ ...counts, drawCalls: Number(particles.visible) + Number(projectiles.visible) + Number(decals.visible) }),
    dispose() {
      object.removeFromParent();
      scheduler.clear();
      quad.dispose(); ground.dispose();
      particleGeometry.dispose(); projectileGeometry.dispose(); decalGeometry.dispose();
      particleMaterial.dispose(); projectileMaterial.dispose(); decalMaterial.dispose();
      atlas.dispose(); smokeAtlas.dispose(); earth.dispose();
      projectiles.dispose();
    },
  };
}
