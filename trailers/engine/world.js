// Shared cinematic world for Echelon trailers: renderer, sky, light, terrain, vegetation and post-processing.
// Presentation only. Nothing here reads or changes simulation state; films feed it recorded snapshots or scripted
// concept scenes and it draws them deterministically (seeded noise, no wall-clock time).
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const rng = seed => () => { seed |= 0; seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, f) => a + (b - a) * f;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- value noise (JS, deterministic) ----------
function hash2(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return mix(mix(a, b, u), mix(c, d, u), v);
}
export function fbm(x, y, oct = 4) { let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f); f *= 2.03; a *= .5; } return s; }

// ---------- look presets ----------
export const looks = {
  golden: { sunElev: 7.5, sunAzim: 200, sun: "#ffb069", sunI: 3.4, hemiSky: "#a9b9d0", hemiGround: "#5a4630", hemiI: .85,
    zenith: "#2d4a73", horizon: "#f2b07a", fog: "#d4a27c", fogD: .0042, exposure: .95, cloud: .5, cloudLit: "#ffd2a0", cloudDark: "#5a5068",
    grade: { warm: .55, contrast: 1.12, sat: 1.05, vignette: .55, lift: [.02, .015, .03] } },
  overcast: { sunElev: 18, sunAzim: 210, sun: "#ffe0bb", sunI: 2.2, hemiSky: "#a7b6c4", hemiGround: "#4c4636", hemiI: 1.1,
    zenith: "#4d6077", horizon: "#c9c2b5", fog: "#b9b2a3", fogD: .0048, exposure: .95, cloud: .72, cloudLit: "#e9e0d2", cloudDark: "#6c6a70",
    grade: { warm: .25, contrast: 1.12, sat: .9, vignette: .55, lift: [.02, .02, .03] } },
  dusk: { sunElev: 1.5, sunAzim: 205, sun: "#ff7a3c", sunI: 2.2, hemiSky: "#6d7fa6", hemiGround: "#3a2c24", hemiI: .7,
    zenith: "#1b2a4a", horizon: "#e8784a", fog: "#9a6656", fogD: .005, exposure: .95, cloud: .55, cloudLit: "#ff9a62", cloudDark: "#3a3048",
    grade: { warm: .5, contrast: 1.15, sat: 1.0, vignette: .62, lift: [.02, .01, .035] } },
  night: { sunElev: 22, sunAzim: 30, sun: "#8fa8ff", sunI: .55, hemiSky: "#34466e", hemiGround: "#0d1018", hemiI: .5,
    zenith: "#050a18", horizon: "#1d2a48", fog: "#141d33", fogD: .0058, exposure: 1.15, cloud: .35, cloudLit: "#5b6c96", cloudDark: "#0b0f1c",
    grade: { warm: -.35, contrast: 1.18, sat: .85, vignette: .7, lift: [.0, .01, .04] }, moon: 1 },
  dawn: { sunElev: 4, sunAzim: 70, sun: "#ffc7a0", sunI: 2.6, hemiSky: "#9fb2d6", hemiGround: "#4b4038", hemiI: .8,
    zenith: "#3b5a8c", horizon: "#f7c09a", fog: "#d8b7a6", fogD: .0052, exposure: 1.0, cloud: .45, cloudLit: "#ffd9c0", cloudDark: "#6c6a84",
    grade: { warm: .35, contrast: 1.1, sat: 1.0, vignette: .55, lift: [.02, .02, .035] } },
};
export function blendLook(a, b, f) {
  const out = {}; const ca = new THREE.Color(), cb = new THREE.Color();
  for (const k of Object.keys(a)) {
    const va = a[k], vb = b[k] ?? va;
    if (typeof va === "number") out[k] = mix(va, vb, f);
    else if (typeof va === "string") out[k] = "#" + ca.set(va).lerp(cb.set(vb), f).getHexString();
    else if (k === "grade") { out.grade = {}; for (const g of Object.keys(va)) out.grade[g] = Array.isArray(va[g]) ? va[g].map((x, i) => mix(x, vb[g][i], f)) : mix(va[g], vb[g], f); }
    else out[k] = f < .5 ? va : vb;
  }
  out.moon = mix(a.moon ?? 0, b.moon ?? 0, f);
  return out;
}

// ---------- sky ----------
function makeSky() {
  const uniforms = { sunDir: { value: new THREE.Vector3(0, .1, -1) }, zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sunColor: { value: new THREE.Color() }, cloudLit: { value: new THREE.Color() }, cloudDark: { value: new THREE.Color() },
    cover: { value: .5 }, time: { value: 0 }, moon: { value: 0 }, groundTint: { value: new THREE.Color("#3a3326") } };
  const mat = new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 sunDir, zenith, horizon, sunColor, cloudLit, cloudDark, groundTint; uniform float cover, time, moon; varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.02+vec2(17.3,9.1); a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        float sd = max(dot(d, normalize(sunDir)), 0.);
        vec3 col = mix(horizon, zenith, pow(clamp(y, 0., 1.), .55));
        col += sunColor * (pow(sd, 6.) * .35 + pow(sd, 64.) * .6) * (1. - moon * .7);
        col = mix(col, horizon * 1.05, pow(1. - clamp(y, 0., 1.), 8.) * .6);
        if (y < 0.) col = mix(horizon * .8, groundTint, clamp(-y * 6., 0., 1.));
        // sun / moon disc
        col += sunColor * smoothstep(.9994, .9998, sd) * (moon > .5 ? 1.2 : 6.);
        // clouds on a virtual plane
        if (y > 0.) {
          vec2 uv = d.xz / (y + .08) * .9 + vec2(time * .004, time * .0015);
          float c = fbm(uv * 1.3); float c2 = fbm(uv * 3.1 + 4.);
          float dens = smoothstep(1. - cover - .1, 1. - cover + .32, c * .75 + c2 * .35);
          float lit = pow(sd, 3.) * .8 + .25 * (1. - c2);
          vec3 cc = mix(cloudDark, cloudLit, clamp(lit + (c2 - .5) * .6, 0., 1.));
          cc += sunColor * pow(sd, 18.) * (1. - dens) * 1.5; // silver lining
          col = mix(col, cc, dens * smoothstep(0., .12, y) * .95);
          if (moon > .5) { float s = h(floor(d.xz / (y + .3) * 420.)); col += vec3(step(.9975, s) * (1. - dens) * smoothstep(.05, .4, y)); }
        }
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return { mesh, uniforms };
}

// ---------- grade shader ----------
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, warm: { value: .4 }, contrast: { value: 1.1 }, sat: { value: 1 }, vignette: { value: .5 },
    lift: { value: new THREE.Vector3() }, grain: { value: .035 }, seed: { value: 0 }, fade: { value: 0 }, aspect: { value: 16 / 9 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float warm, contrast, sat, vignette, grain, seed, fade, aspect; uniform vec3 lift; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + seed) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(.2126,.7152,.0722));
      // split tone: warm highlights, cool shadows
      vec3 hi = warm > 0. ? vec3(1.06, 1.0, .9) : vec3(.92, .98, 1.08);
      vec3 lo = warm > 0. ? vec3(.92, .98, 1.06) : vec3(.9, .96, 1.1);
      c *= mix(lo, hi, smoothstep(.15, .75, l)) * abs(warm) + (1. - abs(warm));
      c = mix(vec3(l), c, sat);
      c = (c - .5) * contrast + .5 + lift * (1. - c);
      vec2 q = (vUv - .5) * vec2(aspect, 1.) / aspect * 1.6;
      c *= 1. - vignette * smoothstep(.35, 1.15, length(q));
      c += (h(vUv * 1000.) - .5) * grain;
      c = mix(c, vec3(0.), fade);
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }` };

// ---------- terrain ----------
export function makeTerrainFn(map, seed = 3) {
  const cx = map.width / 2, cz = map.height / 2;
  return (x, z) => {
    const dx = Math.max(0, Math.abs(x - cx) - map.width / 2 - 4), dz = Math.max(0, Math.abs(z - cz) - map.height / 2 - 4);
    const out = Math.hypot(dx, dz);
    const micro = (fbm(x * .08 + seed, z * .08) - .5) * .35;
    const hills = (fbm(x * .011 + 11, z * .011 + 5, 5) - .35) * 40 + (fbm(x * .004, z * .004 + 9, 3) - .4) * 60;
    return micro + smooth(0, 70, out) * Math.max(-2, hills) * smooth(0, 1, out / 8);
  };
}

function groundTexture(map, features, extent, seed) {
  const size = 4096, c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"); const r = rng(seed); const s = size / extent;
  const cx = map.width / 2 - extent / 2, cz = map.height / 2 - extent / 2;
  const P = (x, z) => [(x - cx) * s, (z - cz) * s];
  g.fillStyle = "#5d6a39"; g.fillRect(0, 0, size, size);
  // farm plots outside the battlefield
  for (let i = 0; i < 260; i++) {
    const x = cx + r() * extent, z = cz + r() * extent;
    if (x > -6 && x < map.width + 6 && z > -6 && z < map.height + 6) continue;
    const w = 14 + r() * 30, h = 10 + r() * 26, a = (r() - .5) * .5;
    const tone = ["#8a7d45", "#6f7a3c", "#9a8a4e", "#5b6234", "#7a6a3e", "#a39456", "#6a5a38"][Math.floor(r() * 7)];
    const [px, pz] = P(x, z); g.save(); g.translate(px, pz); g.rotate(a); g.fillStyle = tone; g.globalAlpha = .7;
    g.fillRect(-w * s / 2, -h * s / 2, w * s, h * s);
    g.globalAlpha = .12; g.fillStyle = "#2a2a18"; for (let k = -w / 2; k < w / 2; k += .9) g.fillRect(k * s, -h * s / 2, .25 * s, h * s);
    g.restore();
  }
  g.globalAlpha = 1;
  // meadow variation
  for (let i = 0; i < 9000; i++) {
    const x = cx + r() * extent, z = cz + r() * extent, rad = (1 + r() * 7) * s;
    const [px, pz] = P(x, z); const grd = g.createRadialGradient(px, pz, 0, px, pz, rad);
    const col = ["rgba(140,140,70,", "rgba(60,80,40,", "rgba(170,150,80,", "rgba(80,95,50,", "rgba(110,100,55,"][Math.floor(r() * 5)];
    grd.addColorStop(0, col + ".22)"); grd.addColorStop(1, col + "0)"); g.fillStyle = grd; g.fillRect(px - rad, pz - rad, rad * 2, rad * 2);
  }
  // fine speckle
  const tile = document.createElement("canvas"); tile.width = tile.height = 512; const tg2 = tile.getContext("2d");
  const timg = tg2.createImageData(512, 512), td = timg.data;
  for (let i = 0; i < td.length; i += 4) { const n = r(); const v = n < .5 ? 0 : 255; td[i] = td[i + 1] = td[i + 2] = v; td[i + 3] = Math.abs(n - .5) * 2 * 26; }
  tg2.putImageData(timg, 0, 0); g.fillStyle = g.createPattern(tile, "repeat"); g.fillRect(0, 0, size, size);
  // woods understory
  for (const f of features.filter(f => f.kind === "woods")) {
    const [px, pz] = P(f.x, f.y); g.save(); g.translate(px, pz); g.scale(f.rx * s * 1.1, f.ry * s * 1.1);
    const grd = g.createRadialGradient(0, 0, .2, 0, 0, 1); grd.addColorStop(0, "rgba(38,46,26,.85)"); grd.addColorStop(1, "rgba(38,46,26,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
  }
  // roads (sim road patches, extended past the map edge as scenery)
  g.lineCap = "round";
  for (const f of features.filter(f => f.kind === "road")) {
    const vertical = f.ry > f.rx; const half = vertical ? f.rx : f.ry;
    const steps = 160, pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps * 2 - 1, along = t * (vertical ? extent / 2 : extent / 2);
      const wob = Math.sin(along * .045 + (vertical ? 1 : 2)) * 1.2 + Math.sin(along * .13) * .35;
      pts.push(vertical ? [f.x + wob, map.height / 2 + along] : [map.width / 2 + along, f.y + wob]);
    }
    for (const [w, col] of [[half * 2.5, "rgba(120,98,62,.55)"], [half * 1.75, "rgba(158,128,86,.95)"], [half * 1.1, "rgba(176,146,100,.9)"]]) {
      g.strokeStyle = col; g.lineWidth = w * s; g.beginPath(); pts.forEach(([x, z], i) => { const [px, pz] = P(x, z); i ? g.lineTo(px, pz) : g.moveTo(px, pz); }); g.stroke();
    }
    g.strokeStyle = "rgba(95,74,46,.45)"; g.lineWidth = .22 * s;
    for (const o of [-.45, .45]) { g.beginPath(); pts.forEach(([x, z], i) => { const [px, pz] = P(vertical ? x + o * half : x, vertical ? z : z + o * half); i ? g.lineTo(px, pz) : g.moveTo(px, pz); }); g.stroke(); }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

function treeGeometries(r) {
  const trunk = new THREE.CylinderGeometry(.09, .16, 2.2, 6); trunk.translate(0, 1.1, 0);
  const blobs = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.IcosahedronGeometry(1, 1); const p = b.attributes.position;
    for (let k = 0; k < p.count; k++) { const f = .8 + r() * .4; p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * .85, p.getZ(k) * f); }
    const sc = 1.1 - i * .12; b.scale(sc, sc, sc); b.translate((r() - .5) * 1.1, 2.6 + i * .55 + r() * .3, (r() - .5) * 1.1); blobs.push(b);
  }
  const canopy = mergeGeometries(blobs.map(b => b.toNonIndexed())); canopy.computeVertexNormals();
  return { trunk, canopy };
}

// villages: scenery hamlet centres (defaults are Trailer One's); terrainMod(x, z, h) lets a concept film add landforms
export function createWorld({ width = 1920, height = 1080, canvas, map, features, seed = 7, scenery = true, grassCount = 380000, villages, terrainMod, hillFort = true, grassAreas, grassHoles }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1); renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, width / height, .1, 4000);
  const sky = makeSky(); scene.add(sky.mesh);
  scene.fog = new THREE.FogExp2("#d4a27c", .004);
  const hemi = new THREE.HemisphereLight("#a9b9d0", "#5a4630", .8); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#ffb069", 3); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 600 });
  scene.add(sun, sun.target);
  const baseH = makeTerrainFn(map, seed); const terrainH = terrainMod ? (x, z) => terrainMod(x, z, baseH(x, z)) : baseH;
  const extent = 700;
  // terrain mesh (dense near the map, coarse far away)
  const tg = new THREE.PlaneGeometry(extent, extent, 350, 350); tg.rotateX(-Math.PI / 2); tg.translate(map.width / 2, 0, map.height / 2);
  const tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setY(i, terrainH(tp.getX(i), tp.getZ(i)));
  tg.computeVertexNormals();
  const texExtent = 360;
  const uv = tg.attributes.uv;
  for (let i = 0; i < tp.count; i++) uv.setXY(i, (tp.getX(i) - (map.width / 2 - texExtent / 2)) / texExtent, 1 - (tp.getZ(i) - (map.height / 2 - texExtent / 2)) / texExtent);
  const groundTex = groundTexture(map, features, texExtent, seed); groundTex.flipY = true;
  groundTex.wrapS = groundTex.wrapT = THREE.ClampToEdgeWrapping;
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: groundTex, roughness: .95, metalness: 0 }));
  terrain.receiveShadow = true; scene.add(terrain);
  const inWoods = (x, z) => features.some(f => f.kind === "woods" && ((x - f.x) / f.rx) ** 2 + ((z - f.y) / f.ry) ** 2 <= 1);
  const onRoad = (x, z) => features.some(f => f.kind === "road" && (f.ry > f.rx ? Math.abs(x - f.x) < f.rx * 1.2 : Math.abs(z - f.y) < f.ry * 1.2));
  const r = rng(seed * 31 + 5);
  // trees: sim woods + scenery outside the battlefield
  const treeSpots = [];
  for (const f of features.filter(f => f.kind === "woods")) {
    const n = Math.round(f.rx * f.ry * 1.5);
    for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()); treeSpots.push([f.x + Math.cos(a) * d * f.rx, f.y + Math.sin(a) * d * f.ry, .8 + r() * .55]); }
  }
  if (scenery) {
    for (let i = 0; i < 2600; i++) {
      const x = map.width / 2 + (r() - .5) * 520, z = map.height / 2 + (r() - .5) * 520;
      if (x > -10 && x < map.width + 10 && z > -10 && z < map.height + 10) continue;
      const cluster = fbm(x * .02, z * .02) > .52 || r() < .06; if (!cluster) continue;
      treeSpots.push([x, z, .9 + r() * .8]);
    }
  }
  const tgeo = treeGeometries(r);
  const trunks = new THREE.InstancedMesh(tgeo.trunk, new THREE.MeshStandardMaterial({ color: "#4a3a2a", roughness: 1 }), treeSpots.length);
  const canopies = new THREE.InstancedMesh(tgeo.canopy, new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: .9, flatShading: false }), treeSpots.length);
  const m = new THREE.Object3D(), col = new THREE.Color();
  treeSpots.forEach(([x, z, s], i) => {
    m.position.set(x, terrainH(x, z) - .05, z); m.rotation.set(0, r() * 6.28, 0); m.scale.setScalar(s * .72); m.updateMatrix();
    trunks.setMatrixAt(i, m.matrix); canopies.setMatrixAt(i, m.matrix);
    canopies.setColorAt(i, col.setHSL(.2 + r() * .09, .35 + r() * .2, .17 + r() * .1));
  });
  for (const t of [trunks, canopies]) { t.castShadow = true; t.receiveShadow = true; scene.add(t); }
  // grass clumps across the battlefield (sway in vertex shader)
  const blade = [];
  for (let k = 0; k < 5; k++) {
    const g = new THREE.PlaneGeometry(.022, .12, 1, 3); g.translate(0, .06, 0);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const yy = p.getY(i) / .12; p.setX(i, p.getX(i) * (1 - yy * .9)); p.setZ(i, yy * yy * .025); }
    g.rotateY(k * 1.256 + .3); g.translate(Math.cos(k * 2.2) * .03, 0, Math.sin(k * 2.2) * .03); blade.push(g);
  }
  const bladeGeo = mergeGeometries(blade);
  const grassMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: .9, side: THREE.DoubleSide });
  const windU = { value: 0 };
  grassMat.onBeforeCompile = sh => { sh.uniforms.wind = windU; sh.vertexShader = "uniform float wind;\n" + sh.vertexShader.replace("#include <begin_vertex>",
    `#include <begin_vertex>
     vec4 wp = instanceMatrix * vec4(0.,0.,0.,1.);
     float sway = sin(wind * 1.7 + wp.x * .35 + wp.z * .2) * .5 + sin(wind * 3.1 + wp.x * 1.3) * .2;
     transformed.x += sway * position.y * .25; transformed.z += sway * position.y * .1;`); };
  const grassSpots = [];
  // grassAreas (optional): [{x0, z0, x1, z1}] rectangles that share grassCount by area (concept films with large maps)
  const areas = grassAreas ?? [{ x0: -14, z0: -14, x1: map.width + 14, z1: map.height + 14 }];
  const areaSum = areas.reduce((s, a) => s + (a.x1 - a.x0) * (a.z1 - a.z0), 0);
  for (let i = 0; i < grassCount; i++) {
    let A = areas[0]; if (areas.length > 1) { let pick = r() * areaSum; for (const a of areas) { const w = (a.x1 - a.x0) * (a.z1 - a.z0); if (pick < w) { A = a; break; } pick -= w; } }
    const x = A.x0 + r() * (A.x1 - A.x0), z = A.z0 + r() * (A.z1 - A.z0);
    if (onRoad(x, z) && r() < .92) continue;
    if (inWoods(x, z) && r() < .5) continue;
    if (grassHoles && grassHoles.some(h => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1)) continue; // e.g. tent floors (no rng use)
    grassSpots.push([x, z]);
  }
  const grass = new THREE.InstancedMesh(bladeGeo, grassMat, grassSpots.length);
  grassSpots.forEach(([x, z], i) => {
    const s = .45 + r() * .6; m.position.set(x, terrainH(x, z), z); m.rotation.set(0, r() * 6.28, 0); m.scale.set(s, s * (.5 + r() * .6), s); m.updateMatrix();
    grass.setMatrixAt(i, m.matrix); grass.setColorAt(i, col.setHSL(.15 + r() * .07, .35 + r() * .25, .22 + r() * .16));
  });
  grass.receiveShadow = true; scene.add(grass);
  const world = { renderer, scene, camera, sun, hemi, sky, terrainH, inWoods, onRoad, features, map, windU, extras: [] };
  if (scenery) addScenery(world, r, { villages, hillFort });
  // post
  const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(1); composer.setSize(width, height);
  composer.addPass(new RenderPass(scene, camera));
  const bokeh = new BokehPass(scene, camera, { focus: 30, aperture: .0004, maxblur: .006 }); bokeh.enabled = false; composer.addPass(bokeh);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), .32, .6, .86); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader); grade.uniforms.aspect.value = width / height; composer.addPass(grade);
  Object.assign(world, { composer, bokeh, bloom, grade });
  world.applyLook = (look, time = 0) => {
    const el = THREE.MathUtils.degToRad(look.sunElev), az = THREE.MathUtils.degToRad(look.sunAzim);
    const dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    sky.uniforms.sunDir.value.copy(dir); sky.uniforms.zenith.value.set(look.zenith); sky.uniforms.horizon.value.set(look.horizon);
    sky.uniforms.sunColor.value.set(look.sun); sky.uniforms.cloudLit.value.set(look.cloudLit); sky.uniforms.cloudDark.value.set(look.cloudDark);
    sky.uniforms.cover.value = look.cloud; sky.uniforms.time.value = time; sky.uniforms.moon.value = look.moon ?? 0;
    sun.color.set(look.sun); sun.intensity = look.sunI; hemi.color.set(look.hemiSky); hemi.groundColor.set(look.hemiGround); hemi.intensity = look.hemiI;
    scene.fog.color.set(look.fog); scene.fog.density = look.fogD; renderer.toneMappingExposure = look.exposure;
    world.sunDir = dir;
    const gr = look.grade; grade.uniforms.warm.value = gr.warm; grade.uniforms.contrast.value = gr.contrast; grade.uniforms.sat.value = gr.sat;
    grade.uniforms.vignette.value = gr.vignette; grade.uniforms.lift.value.set(...gr.lift);
  };
  world.focusShadows = (x, z, radius = 45) => {
    sun.target.position.set(x, 0, z); sun.position.set(x + world.sunDir.x * 300, world.sunDir.y * 300 + 20, z + world.sunDir.z * 300);
    const c = sun.shadow.camera; c.left = c.bottom = -radius; c.right = c.top = radius; c.updateProjectionMatrix();
  };
  world.render = (time, frameIndex) => {
    windU.value = time; grade.uniforms.seed.value = (frameIndex * 7.13) % 97;
    sky.mesh.position.copy(camera.position);
    composer.render();
  };
  return world;
}

// Decorative surroundings beyond the playable area (no gameplay meaning): farmhouses, a church and a distant hill fort.
function addScenery(world, r, { villages: vlist, hillFort = true } = {}) {
  const { scene, terrainH, map } = world;
  const wall = new THREE.MeshStandardMaterial({ color: "#cbbba0", roughness: .95 }), roof = new THREE.MeshStandardMaterial({ color: "#7a3f2c", roughness: .9 });
  const stone = new THREE.MeshStandardMaterial({ color: "#9a9384", roughness: 1 });
  const house = (x, z, w, d, h, rot) => {
    const g = new THREE.Group(); const y = terrainH(x, z);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall); b.position.y = h / 2; g.add(b);
    const rf = new THREE.Mesh(new THREE.CylinderGeometry(.01, w * .62, h * .6, 4, 1), roof); rf.rotation.y = Math.PI / 4; rf.scale.set(1, 1, d / w); rf.position.y = h + h * .3; g.add(rf);
    g.position.set(x, y - .2, z); g.rotation.y = rot; g.traverse(o => { o.castShadow = o.receiveShadow = true; }); scene.add(g);
  };
  const villages = vlist ?? [[-34, -18], [150, 84], [-40, 92], [162, -30], [54, 128], [60, -70]];
  for (const [vx, vz] of villages) for (let i = 0; i < 7; i++) house(vx + (r() - .5) * 26, vz + (r() - .5) * 22, 3 + r() * 3, 4 + r() * 4, 2.4 + r() * 1.5, r() * 3);
  // church
  const cx = -38, cz = 98, cy = terrainH(cx, cz);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 11, 3), wall); tower.position.set(cx, cy + 5.5, cz); scene.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.3, 6, 4), roof); spire.position.set(cx, cy + 14, cz); spire.rotation.y = Math.PI / 4; scene.add(spire);
  if (!hillFort) return;
  // distant hill fortress
  const fx = map.width / 2 + 210, fz = map.height / 2 - 160; const fy = terrainH(fx, fz) + 22;
  const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#56603a", roughness: 1 }));
  hill.scale.set(1.4, .45, 1); hill.position.set(fx, fy - 26, fz); scene.add(hill);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2; const t = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 10 + (i % 3) * 4, 8), stone);
    t.position.set(fx + Math.cos(a) * 22, fy + 3 + (i % 3) * 2, fz + Math.sin(a) * 14); scene.add(t);
    const w = new THREE.Mesh(new THREE.BoxGeometry(16, 6, 2), stone); w.position.set(fx + Math.cos(a + .35) * 21, fy + 1, fz + Math.sin(a + .35) * 13.5); w.rotation.y = -a - .35 + Math.PI / 2; scene.add(w);
  }
  const keep = new THREE.Mesh(new THREE.BoxGeometry(10, 18, 10), stone); keep.position.set(fx, fy + 7, fz); scene.add(keep);
}
