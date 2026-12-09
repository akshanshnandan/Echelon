// Marsh and river presentation: animated shallow water, reed clumps and bridges.
// Original procedural code (cheap analytic ripple shader, primitive-built geometry).
import * as THREE from "three";
import type { Bridge, Relief } from "./heightfield";
import { mergeParts, transform, type Part } from "./geometry";
import { mulberry } from "./noise";
import { puddleOutline, riverAcross, riverRows, type Puddle, type Reed } from "./placement";
import type { TerrainPlan } from "./plan";

const vertex = /* glsl */ `
  attribute float aEdge;
  varying vec3 vWorld;
  varying float vEdge;
  #include <fog_pars_vertex>
  void main() {
    vEdge = aEdge;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir, uSun, uSky, uDeep, uShallow;
  varying vec3 vWorld;
  varying float vEdge;
  #include <fog_pars_fragment>
  void main() {
    vec2 p = vWorld.xz;
    float a = sin(p.x * 1.9 + uTime * 1.1 + sin(p.y * .8 + uTime * .6) * 1.6);
    float b = sin(p.y * 2.6 - uTime * 1.4 + sin(p.x * 1.2 - uTime * .3) * 1.3);
    float c = sin((p.x + p.y) * 4.1 + uTime * 2.3);
    vec3 n = normalize(vec3(a * .07 + c * .025, 1.0, b * .07 - c * .02));
    vec3 v = normalize(cameraPosition - vWorld);
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 colour = mix(uShallow, uDeep, smoothstep(.1, 1.0, vEdge));
    colour = mix(colour, uSky, .1 + .45 * fresnel);
    vec3 h = normalize(uSunDir + v);
    colour += uSun * pow(max(dot(n, h), 0.0), 160.0) * .7;
    float alpha = .86 * smoothstep(0.0, .4, vEdge);
    gl_FragColor = vec4(colour, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export function waterMaterial(sunDirection: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSunDir: { value: sunDirection.clone().normalize() },
      uSun: { value: new THREE.Color("#ffe0b0") }, uSky: { value: new THREE.Color("#a3b0b4") },
      uDeep: { value: new THREE.Color("#2e4a4c") }, uShallow: { value: new THREE.Color("#5f6f5a") },
    }]),
  });
}

/** Water geometry: the river strip plus marsh pools. Returns undefined when there is no water. */
export function waterGeometry(plan: TerrainPlan, relief: Relief, puddles: readonly Puddle[]) {
  const positions: number[] = [], edges: number[] = [], indices: number[] = [];
  const rows = riverRows(plan, relief);
  const across = [0, .5, 1, .5, 0];
  rows.forEach((row, r) => {
    for (let k = 0; k < 5; k++) {
      const t = riverAcross[k];
      positions.push(row.left.x + (row.right.x - row.left.x) * t, row.level, row.left.y + (row.right.y - row.left.y) * t);
      // Fade out only at the river's two ends; runs cut by embankments end against solid ground.
      edges.push(across[k] * (r === 0 || r === rows.length - 1 ? 0 : 1));
    }
    if (r && rows[r - 1].run === row.run) for (let k = 0; k < 4; k++) {
      const a = (r - 1) * 5 + k, b = a + 1, c = r * 5 + k, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  });
  for (const puddle of puddles) {
    const outline = puddleOutline(puddle);
    const level = Math.max(...outline.map(p => relief.ground(p.x, p.y)), relief.ground(puddle.x, puddle.y)) + .025;
    const base = positions.length / 3;
    positions.push(puddle.x, level, puddle.y); edges.push(1);
    for (const p of outline) { positions.push(p.x, level, p.y); edges.push(0); }
    for (let i = 0; i < outline.length; i++) indices.push(base, base + 1 + (i + 1) % outline.length, base + 1 + i);
  }
  if (!indices.length) return undefined;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aEdge", new THREE.Float32BufferAttribute(edges, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** One reed clump (unit scale ~0.5 tall): thin leaning blades, dark at the base, straw at the tips. */
export function reedGeometry() {
  const random = mulberry(4441);
  const positions: number[] = [], colors: number[] = [];
  const base = new THREE.Color("#3f4a2a"), tip = new THREE.Color("#b5a66a"), mid = new THREE.Color("#6f7a3e");
  for (let i = 0; i < 9; i++) {
    const a = random() * Math.PI * 2, r = random() * .09, lean = .1 + random() * .25, h = .19 + random() * .17;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, w = .022;
    const dir = random() * Math.PI * 2, px = Math.cos(dir + Math.PI / 2) * w, pz = Math.sin(dir + Math.PI / 2) * w;
    const tx = x + Math.cos(a) * lean * h, tz = z + Math.sin(a) * lean * h;
    positions.push(x - px, 0, z - pz, x + px, 0, z + pz, tx, h, tz);
    const top = i % 3 === 0 ? tip : mid;
    colors.push(base.r, base.g, base.b, base.r, base.g, base.b, top.r, top.g, top.b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // Blades are lit mostly from above regardless of their facing.
  const normal = geometry.getAttribute("normal");
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, normal.getX(i) * .4, .9, normal.getZ(i) * .4);
  return geometry;
}

export function reedMesh(reeds: readonly Reed[], heightAt: (x: number, y: number) => number) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(reedGeometry(), material, reeds.length);
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
  reeds.forEach((reed, i) => {
    matrix.compose(new THREE.Vector3(reed.x, heightAt(reed.x, reed.y) - .02, reed.y), q.setFromAxisAngle(up, reed.rotation),
      new THREE.Vector3(reed.scale, reed.scale * (.85 + reed.tint * .3), reed.scale));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color.setRGB(reed.tint, reed.tint, reed.tint * .95));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.name = "reeds";
  return mesh;
}

/** Masonry bridges with low parapets; the deck follows relief.standing so figures walk on it. */
export function bridgeGeometry(bridges: readonly Bridge[], relief: Relief) {
  if (!bridges.length) return undefined;
  const parts: Part[] = [];
  const stone = "#9a907e", dark = "#6e675b", cap = "#b3a994";
  for (const b of bridges) {
    const segments = 8, thickness = .22;
    for (let i = 0; i < segments; i++) {
      const u0 = -1 + 2 * i / segments, u1 = -1 + 2 * (i + 1) / segments;
      const x0 = b.x + u0 * b.halfLength, x1 = b.x + u1 * b.halfLength;
      const h0 = relief.standing(x0, b.y), h1 = relief.standing(x1, b.y);
      const length = Math.hypot(x1 - x0, h1 - h0) + .02, angle = Math.atan2(h1 - h0, x1 - x0);
      const mx = (x0 + x1) / 2, my = (h0 + h1) / 2;
      parts.push({ geometry: new THREE.BoxGeometry(length, thickness, b.halfWidth * 2), color: stone,
        matrix: transform(mx, my - thickness / 2 + .005, b.y, 0, 0, angle) });
      for (const side of [-1, 1]) parts.push({ geometry: new THREE.BoxGeometry(length, .2, .14), color: i % 2 ? stone : cap,
        matrix: transform(mx, my + .09, b.y + side * (b.halfWidth - .07), 0, 0, angle) });
    }
    // Abutments and a central pier (with a cutwater) down into the river bed.
    for (const u of [-1, 1]) {
      const x = b.x + u * (b.halfLength - .25), top = relief.standing(x, b.y), bottom = relief.ground(x, b.y) - .35;
      parts.push({ geometry: new THREE.BoxGeometry(.6, top - bottom, b.halfWidth * 2 + .12), color: dark,
        matrix: transform(x, (top + bottom) / 2 - .02, b.y) });
    }
    if (b.halfLength > 1.6) {
      const top = relief.standing(b.x, b.y) - thickness, bottom = relief.ground(b.x, b.y) - .3;
      parts.push({ geometry: new THREE.BoxGeometry(.38, top - bottom, b.halfWidth * 2 - .2), color: dark, matrix: transform(b.x, (top + bottom) / 2, b.y) });
      for (const side of [-1, 1]) parts.push({ geometry: new THREE.CylinderGeometry(.19, .19, top - bottom, 4, 1), color: dark,
        matrix: transform(b.x, (top + bottom) / 2, b.y + side * (b.halfWidth - .1), 0, Math.PI / 4, 0) });
    }
  }
  return mergeParts(parts);
}
