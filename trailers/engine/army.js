// Representative 3D regiments for trailer footage. Presentation only: unit positions, facings, strengths, formations,
// activities and events come from a recorded track (engine-reproduced snapshots of a verified replay, or a clearly
// labelled scripted concept track). One drawn figure stands for several men (MEN_PER_FIGURE); a figure falls only when
// the recorded alive count crosses a figure threshold, at that tick, and stays on the field as a casualty.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng, clamp, mix, smooth } from "./world.js";

export const S = 0.42 / 1.75;            // metres -> field units (a 1.75 m man is 0.42 field units tall)
export const MEN_PER_FIGURE = { line: 2, guard: 2, pike: 2, archer: 2, light: 3, heavy: 3, artillery: 6 };
const mounted = k => k === "heavy" || k === "light";

// ---------------------------------------------------------------- geometry helpers (metres, +X forward, +Z right)
const C = c => new THREE.Color(c);
function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute("uv");
  const col = C(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g;
}
function place(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  return geo.applyMatrix4(m);
}
const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg, 1);
const sph = (r, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
// segment from a to b (2D in XY plane at z) as a cylinder
function seg(ax, ay, bx, by, z, r0, r1, n = 6) { const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
  const g = cyl(r1, r0, L, n); g.translate(0, L / 2, 0); return place(g, ax, ay, z, 0, 0, -Math.atan2(dx, dy)); }
function merge(list) { const g = mergeGeometries(list.map(([geo, col]) => paint(geo, col))); g.computeVertexNormals(); g.scale(S, S, S); g.computeBoundingSphere(); return g; }

export const palettes = {
  blue: { coat: "#24386e", facing: "#b8231f", trousers: "#e4e0d4", plume: "#c22a22", saddle: "#1f3266", flag: "#1f3a8a", lace: "#e9e4d6" },
  red: { coat: "#a3221c", facing: "#e9e2c8", trousers: "#5b5f68", plume: "#f0ece0", saddle: "#7d1714", flag: "#9c1b17", lace: "#e9e4d6" },
};
const SKIN = "#d6a080", BLACK = "#16161a", LEATHER = "#3b2a1c", WOOD = "#5a3a20", STEEL = "#a8adb5", BRASS = "#b48a3c", WHITE = "#e8e3d4";

// Infantry: parts are built around their pivots. torso pivot = hip (0,.95,0).
function infantryParts(kind, p) {
  const archer = kind === "archer", pike = kind === "pike", guard = kind === "guard";
  const coat = p.coat;
  const torso = [
    [place(cyl(.205, .165, .56, 9), 0, .29, 0, 0, 0, 0, .62, 1, 1), coat],              // coat body
    [place(cyl(.15, .13, .2, 8), -.02, -.04, 0, 0, 0, 0, .7, 1, 1), coat],                // waist / skirts
    [place(box(.05, .4, .28), -.085, -.12, 0), coat],                                     // coat tails
    [place(box(.02, .42, .12), .125, .3, 0), p.facing],                                   // lapels
    [place(box(.18, .07, .34), 0, .02, 0), WHITE],                                       // waist belt
    [place(cyl(.075, .085, .1, 8), 0, .6, 0), SKIN],                                     // neck
    [place(cyl(.085, .09, .07, 8), 0, .56, 0), p.facing],                                // collar
    [place(sph(.105), .01, .73, 0, 0, 0, 0, 1, 1.12, .95), SKIN],                         // head
  ];
  if (!pike) torso.push([place(box(.03, .7, .05), .118, .3, 0, .62, 0, 0), WHITE], [place(box(.03, .7, .05), .118, .3, 0, -.62, 0, 0), WHITE]); // crossbelts
  if (!archer && !pike) torso.push([place(box(.13, .26, .3), -.17, .32, 0), LEATHER], [place(cyl(.05, .05, .3, 6), -.17, .5, 0, Math.PI / 2, 0, 0), "#6a6a5a"]);
  if (archer) torso.push([place(cyl(.06, .05, .55, 7), -.15, .38, -.06, -.35, 0, .2), LEATHER], [place(cyl(.012, .012, .16, 4), -.18, .7, -.13, -.35, 0, .2), "#d8d0b0"]);
  if (pike) torso.push([place(cyl(.215, .175, .42, 9), 0, .33, 0, 0, 0, 0, .66, 1, 1.03), "#8e939b"]); // breastplate
  // headgear
  if (pike) torso.push([place(sph(.13, 10, 6), .0, .79, 0, 0, 0, 0, 1, .75, .9), STEEL], [place(cyl(.2, .2, .015, 12), 0, .78, 0, 0, 0, .25, 1.1, 1, .6), STEEL], [place(box(.18, .06, .02), 0, .9, 0), STEEL]);
  else if (archer) torso.push([place(cyl(.1, .11, .12, 10), 0, .86, 0), "#2b2a24"], [place(cyl(.19, .19, .015, 12), 0, .8, 0), "#2b2a24"], [place(box(.02, .08, .03), .02, .95, .09, 0, 0, 0), p.plume]);
  else if (guard) torso.push([place(cyl(.12, .1, .3, 10), 0, .95, 0, 0, 0, 0, 1, 1, .95), "#121212"], [place(sph(.12, 10, 6), 0, 1.1, 0, 0, 0, 0, 1, .5, .95), "#121212"]);
  else torso.push([place(cyl(.105, .095, .2, 10), .005, .9, 0), BLACK], [place(box(.1, .015, .17), .1, .8, 0, 0, 0, -.3), BLACK],
    [place(box(.015, .05, .08), .1, .9, 0), BRASS], [place(cyl(.025, .018, .13, 6), .07, 1.06, 0), p.plume], [place(box(.01, .02, .19), .1, .82, 0), WHITE]);
  const thigh = [[place(cyl(.075, .068, .46, 7), 0, -.23, 0), p.trousers]];
  const shin = [[place(cyl(.064, .052, .3, 7), 0, -.15, 0), p.trousers], [place(cyl(.058, .052, .17, 7), 0, -.37, 0), BLACK], [place(box(.24, .07, .1), .05, -.46, 0), BLACK]];
  const arm = [[place(cyl(.058, .05, .5, 7), 0, -.25, 0), coat], [place(cyl(.054, .054, .07, 7), 0, -.47, 0), p.facing], [place(sph(.045, 6, 5), 0, -.56, 0), SKIN]];
  let weapon;
  if (pike) weapon = [[place(cyl(.018, .022, 3.4, 5), 0, 1.0, 0), "#7a5a36"], [place(new THREE.ConeGeometry(.03, .26, 5), 0, 2.83, 0), STEEL]]; // ~1.8x figure height (game 3D uses 3.5)
  else if (archer) { const bow = new THREE.TorusGeometry(.78, .016, 4, 14, 1.9); bow.rotateZ(Math.PI - .95 + Math.PI); weapon = [[place(bow, .62, 0, 0), WOOD], [place(cyl(.004, .004, 1.42, 3), -.08, 0, 0), "#ddd6c0"]]; }
  else weapon = [[place(cyl(.024, .03, .95, 6), 0, -.1, 0), WOOD], [place(cyl(.012, .014, .95, 6), .02, .75, 0), STEEL], [place(box(.04, .26, .07), -.01, -.5, 0), WOOD],
    [place(cyl(.006, .008, .42, 4), .045, 1.4, 0), STEEL], [place(box(.01, .5, .02), -.03, .3, 0), WHITE]];
  return { torso: merge(torso), thigh: merge(thigh), shin: merge(shin), arm: merge(arm), weapon: merge(weapon) };
}

// Cavalry: horse body pivot at (0,1.2,0); rider pivot at saddle (0,1.62,0)
function cavalryParts(kind, p) {
  const heavy = kind === "heavy";
  const horse = [
    [place(sph(1, 14, 10), 0, 0, 0, 0, 0, 0, .98, .42, .34), "#ffffff"],
    [place(sph(1, 12, 8), .62, .06, 0, 0, 0, 0, .44, .5, .33), "#ffffff"],
    [place(sph(1, 12, 8), -.6, .08, 0, 0, 0, 0, .48, .48, .36), "#ffffff"],
    [seg(.72, .2, 1.1, .82, 0, .26, .14, 9), "#ffffff"],
    [seg(1.12, .86, 1.45, .42, 0, .15, .085, 8), "#ffffff"],
    [seg(.68, .42, 1.12, .9, 0, .05, .05, 5), "#1e1612"],                         // mane
    [place(new THREE.ConeGeometry(.035, .12, 4), 1.13, .96, .06, 0, 0, -.3), "#ffffff"], [place(new THREE.ConeGeometry(.035, .12, 4), 1.13, .96, -.06, 0, 0, -.3), "#ffffff"],
    [seg(-1.0, .2, -1.18, -.55, 0, .07, .04, 6), "#1e1612"],                        // tail
    [place(box(.75, .05, .78), -.06, .43, 0), p.saddle], [place(box(.62, .03, .8), -.06, .46, 0), p.lace],
    [place(box(.3, .1, .36), .02, .48, 0), LEATHER], [place(box(.4, .1, .32), -.42, .44, 0), "#55524a"],   // saddle + portmanteau
  ];
  const legF = [[seg(0, 0, .02, -.52, 0, .095, .06, 6), "#ffffff"], [seg(.02, -.52, 0, -1.0, 0, .05, .045, 6), "#ffffff"], [place(cyl(.055, .065, .08, 6), 0, -1.04, 0), "#1a1512"]];
  const legH = [[seg(0, 0, -.1, -.5, 0, .11, .065, 6), "#ffffff"], [seg(-.1, -.5, -.02, -1.0, 0, .05, .045, 6), "#ffffff"], [place(cyl(.055, .065, .08, 6), -.02, -1.04, 0), "#1a1512"]];
  const rider = [
    [place(cyl(.19, .16, .52, 9), 0, .32, 0, 0, 0, 0, .64, 1, 1), p.coat],
    [place(cyl(.2, .17, .4, 9), 0, .34, 0, 0, 0, 0, .68, 1, 1.03), heavy ? "#b7bcc4" : p.facing],
    [place(cyl(.07, .08, .1, 8), 0, .62, 0), SKIN], [place(sph(.1), .01, .75, 0, 0, 0, 0, 1, 1.12, .95), SKIN],
    [seg(0, .05, .38, -.1, .14, .085, .075, 7), p.trousers], [seg(.38, -.1, .3, -.56, .17, .07, .06, 7), BLACK],
    [seg(0, .05, .38, -.1, -.14, .085, .075, 7), p.trousers], [seg(.38, -.1, .3, -.56, -.17, .07, .06, 7), BLACK],
    [place(box(.03, .7, .05), .11, .32, 0, .6, 0, 0), WHITE],
  ];
  if (heavy) rider.push([place(sph(.125, 10, 7), 0, .82, 0, 0, 0, 0, 1, .9, .92), STEEL], [place(box(.34, .07, .03), -.02, .95, 0, 0, 0, -.35), BRASS],
    [seg(.05, .95, -.24, .7, 0, .03, .02, 5), "#111111"], [place(box(.12, .015, .2), .12, .78, 0, 0, 0, -.3), BLACK], [place(cyl(.02, .015, .16, 5), .02, 1.0, 0), p.plume]);
  else rider.push([place(cyl(.11, .1, .26, 10), 0, .9, 0), "#1d1b18"], [place(cyl(.025, .02, .14, 5), .07, 1.08, 0), p.plume]);
  const armR = [[place(cyl(.055, .048, .5, 7), 0, -.25, 0), p.coat], [place(sph(.045, 6, 5), 0, -.53, 0), "#e8e0cc"],
    [place(box(.02, .82, .035), 0, -.98, 0), STEEL], [place(box(.1, .03, .05), 0, -.58, 0), BRASS]];
  const armL = [[place(cyl(.055, .048, .5, 7), 0, -.25, 0), p.coat], [place(sph(.045, 6, 5), 0, -.53, 0), "#e8e0cc"]];
  return { horse: merge(horse), legF: merge(legF), legH: merge(legH), rider: merge(rider), armR: merge(armR), armL: merge(armL) };
}

function flagTexture(p, seed) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 200; const g = c.getContext("2d");
  g.fillStyle = p.flag; g.fillRect(0, 0, 256, 200);
  g.strokeStyle = "#d8b35a"; g.lineWidth = 10; g.strokeRect(8, 8, 240, 184);
  g.lineWidth = 3; g.strokeRect(20, 20, 216, 160);
  // abstract gold device: laurel ring with a chevron star (not a real national emblem)
  g.translate(128, 100); g.strokeStyle = "#e1bf68"; g.fillStyle = "#e1bf68"; g.lineWidth = 6;
  g.beginPath(); g.arc(0, 0, 52, Math.PI * .65, Math.PI * 2.35); g.stroke();
  for (let i = 0; i < 14; i++) { const a = Math.PI * .7 + i / 13 * Math.PI * 1.6; g.save(); g.rotate(a); g.beginPath(); g.ellipse(52, 0, 12, 5, .7, 0, Math.PI * 2); g.fill(); g.restore(); }
  g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 13 : 30; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------------------------------------------------------------- track helpers
const lerpAngle = (a, b, f) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * f; };

// layout slot (forward, lateral) for figure i of n
function slotFor(kind, layout, i, n) {
  const cav = mounted(kind);
  const sx = cav ? .24 : kind === "archer" ? .16 : .13, sz = cav ? .66 : kind === "archer" ? .26 : .17;
  if (layout === "square" && !cav) {
    const face = i % 4, k = Math.floor(i / 4), per = Math.ceil(n / 4), ranks = 2, files = Math.ceil(per / ranks);
    const file = k % files, rank = Math.floor(k / files), half = files * sx / 2 + .1;
    const lat = (file - (files - 1) / 2) * sx, fwd = half - rank * sz, a = face * Math.PI / 2;
    return [fwd * Math.cos(a) - lat * Math.sin(a), fwd * Math.sin(a) + lat * Math.cos(a), a];
  }
  let ranks = cav ? 2 : kind === "pike" ? 4 : kind === "archer" ? 2 : 3;
  let files = Math.ceil(n / ranks);
  if (layout === "column") { files = cav ? 4 : 6; ranks = Math.ceil(n / files); }
  const file = i % files, rank = Math.floor(i / files);
  return [((ranks - 1) / 2 - rank) * sz, (file - (files - 1) / 2) * sx, 0, rank];
}

export function createArmy(world, track, { seed = 11, sides = palettes } = {}) {
  const { scene, terrainH } = world;
  const units = track.frames[0].units.map(u => ({ id: u.id, side: u.side, kind: u.kind }));
  const T = track.frames.length;
  // per-unit series
  for (const u of units) {
    u.x = new Float32Array(T); u.z = new Float32Array(T); u.f = new Float32Array(T); u.alive = new Float32Array(T); u.D = new Float32Array(T);
    u.layout = []; u.rout = new Int16Array(T).fill(-1); u.act = []; u.full = track.frames[0].units[u.id].alive;
    let d = 0, routStart = -1;
    for (let t = 0; t < T; t++) {
      const s = track.frames[t].units[u.id];
      u.x[t] = s.x; u.z[t] = s.y; u.f[t] = s.facing ?? (u.side === "blue" ? 0 : Math.PI); u.alive[t] = s.alive;
      if (t) d += Math.hypot(s.x - u.x[t - 1], s.y - u.z[t - 1]); u.D[t] = d;
      u.layout[t] = s.formation ?? "line"; u.act[t] = s.activity ?? "";
      if (s.routing && routStart < 0) routStart = t; if (!s.routing) routStart = -1; u.rout[t] = routStart;
    }
    u.mpf = MEN_PER_FIGURE[u.kind] ?? 2; u.n = Math.max(1, Math.ceil(u.full / u.mpf));
  }
  // events by unit
  const evBy = new Map(); const push = (k, e) => { if (!evBy.has(k)) evBy.set(k, []); evBy.get(k).push(e); };
  for (const e of track.events) { if (e.unit != null) push(e.unit, e); if (e.target != null && e.target !== e.unit) push(e.target, { ...e, passive: true }); }
  // figures
  const figs = [];
  for (const u of units) {
    const r = rng(seed * 97 + u.id * 13 + 1);
    u.figs = [];
    for (let i = 0; i < u.n; i++) {
      const fg = { u, i, death: Infinity, jx: (r() - .5) * .035, jz: (r() - .5) * .035, yaw: (r() - .5) * .14, sc: .94 + r() * .1, ph: r() * 6.28,
        delay: r() * 1.6, fallDir: r() < .7 ? 1 : -1, fallYaw: (r() - .5) * 1.4, scatter: [(r() - .5) * 2, (r() - .5) * 2], drop: r() < .5, rs: r() };
      u.figs.push(fg); figs.push(fg);
    }
    // casualty allocation: when the recorded figure count drops, front ranks most likely
    const alive = u.figs.slice();
    let shown = u.n;
    for (let t = 1; t < T; t++) {
      const target = Math.min(u.n, Math.ceil(u.alive[t] / u.mpf));
      while (shown > target && alive.length > 1) {
        const w = alive.map(f => { const s = slotFor(u.kind, u.layout[t], f.i, u.n); return 1 + 2.2 * Math.max(0, 2 - (s[3] ?? 1)); });
        let pick = r() * w.reduce((a, b) => a + b, 0), k = 0; while (pick > w[k]) pick -= w[k++];
        const f = alive.splice(Math.min(k, alive.length - 1), 1)[0]; f.death = t - 1 + r() * .95; shown--;
      }
    }
  }
  // geometry + instanced meshes per (kind, side)
  const groups = new Map();
  const matFor = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, metalness: .04 });
  const horseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .02 });
  for (const u of units) {
    const key = u.kind + ":" + u.side; if (!groups.has(key)) groups.set(key, { kind: u.kind, side: u.side, count: 0 }); groups.get(key).count += u.n;
  }
  const horseColors = ["#5a3a24", "#3e2a1c", "#6e4a2c", "#2a211c", "#7a6656", "#4a3626", "#8a6a4a"].map(C);
  for (const g of groups.values()) {
    const p = sides[g.side];
    const parts = mounted(g.kind) ? cavalryParts(g.kind, p) : infantryParts(g.kind === "light" ? "line" : g.kind, p);
    g.meshes = {};
    const counts = mounted(g.kind) ? { horse: 1, legF: 2, legH: 2, rider: 1, armR: 1, armL: 1 } : { torso: 1, thigh: 2, shin: 2, arm: 2, weapon: 1 };
    for (const [name, mult] of Object.entries(counts)) {
      const mesh = new THREE.InstancedMesh(parts[name], name === "horse" || name.startsWith("leg") ? horseMat : matFor, g.count * mult);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (name === "horse" || name.startsWith("leg")) { const r = rng(7 + g.count); for (let i = 0; i < g.count * mult; i++) mesh.setColorAt(i, horseColors[Math.floor((mult === 2 ? Math.floor(i / 2) : i) * 2654435761 % 7 + 7) % 7]); }
      scene.add(mesh); g.meshes[name] = mesh;
    }
  }
  // standards (one per regiment)
  const windU = world.windU;
  const flagGeo = new THREE.PlaneGeometry(.34, .27, 12, 6); flagGeo.translate(.17, 0, 0);
  const flags = units.map(u => {
    const tex = flagTexture(sides[u.side], u.id);
    const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: .85 });
    mat.onBeforeCompile = sh => { sh.uniforms.wind = windU; sh.vertexShader = "uniform float wind;\n" + sh.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
       float k = position.x / .34; transformed.z += sin(wind * 4.2 - position.x * 26. + ${(u.id * 1.7).toFixed(2)}) * .035 * k + sin(wind * 7.1 - position.x * 41.) * .012 * k;
       transformed.y -= k * k * .03;`); };
    const cloth = new THREE.Mesh(flagGeo, mat); cloth.castShadow = true;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .7, 5), new THREE.MeshStandardMaterial({ color: "#4a3420" })); pole.position.y = .35;
    const fin = new THREE.Mesh(new THREE.ConeGeometry(.012, .04, 5), new THREE.MeshStandardMaterial({ color: "#c9a24c", metalness: .6, roughness: .4 })); fin.position.y = .72;
    cloth.position.set(0, .56, 0);
    const g = new THREE.Group(); g.add(pole, cloth, fin); g.traverse(o => { o.castShadow = true; }); scene.add(g);
    return g;
  });

  // ---------------------------------------------------------------- sampling
  const at = (arr, t) => { const a = clamp(Math.floor(t), 0, T - 1), b = Math.min(T - 1, a + 1), f = clamp(t - a, 0, 1); return arr[a] + (arr[b] - arr[a]) * f; };
  function unitState(u, t) {
    const a = clamp(Math.floor(t), 0, T - 1), b = Math.min(T - 1, a + 1), f = clamp(t - a, 0, 1);
    return { x: mix(u.x[a], u.x[b], f), z: mix(u.z[a], u.z[b], f), f: lerpAngle(u.f[a], u.f[b], f), D: mix(u.D[a], u.D[b], f), alive: mix(u.alive[a], u.alive[b], f), ti: a };
  }
  // formation blend: from previous layout to the current over 8 ticks
  function layoutAt(u, t) {
    const ti = clamp(Math.floor(t), 0, T - 1); const cur = u.layout[ti]; let k = ti;
    while (k > 0 && u.layout[k - 1] === cur && ti - k < 9) k--;
    if (k === 0 || u.layout[k - 1] === cur) return [cur, cur, 1];
    return [u.layout[k - 1], cur, smooth(0, 8, t - k)];
  }
  const army = { units, figs, groups, tickCount: T, gaitScale: 1, hidden: false };
  // figure world transform at tick t: returns {x, z, yaw, routing, rank}
  const tmpS = { x: 0, z: 0, yaw: 0, rank: 0, rout: -1 };
  function figurePos(fg, t, out = tmpS) {
    const u = fg.u, st = unitState(u, t), [la, lb, bl] = layoutAt(u, t);
    const sa = slotFor(u.kind, la, fg.i, u.n), sb = slotFor(u.kind, lb, fg.i, u.n);
    let fwd = mix(sa[0], sb[0], bl) + fg.jx, lat = mix(sa[1], sb[1], bl) + fg.jz, yawOff = mix(sa[2], sb[2], bl);
    const ti = clamp(Math.floor(t), 0, T - 1), r0 = u.rout[ti];
    let yaw = st.f;
    if (r0 >= 0) { const age = (t - r0) * .2; const sp = 1 + Math.min(2.2, age * .35); fwd *= sp; lat *= sp;
      fwd += fg.scatter[0] * Math.min(1.2, age * .18); lat += fg.scatter[1] * Math.min(1.6, age * .25); yaw += fg.scatter[1] * .25; yawOff = 0; }
    const c = Math.cos(st.f), s = Math.sin(st.f);
    out.x = st.x + fwd * c - lat * s; out.z = st.z + fwd * s + lat * c; out.yaw = yaw + yawOff + fg.yaw * (r0 >= 0 ? 3 : 1); out.rank = sb[3] ?? 0; out.rout = r0; out.st = st;
    return out;
  }
  army.figurePos = figurePos;
  army.center = (id, t) => { const u = units[id]; const s = unitState(u, t); return new THREE.Vector3(s.x, terrainH(s.x, s.z), s.z); };
  army.centroid = (side, t) => { const v = new THREE.Vector3(); let n = 0; for (const u of units) if (u.side === side && u.rout[clamp(Math.floor(t), 0, T - 1)] < 0) { v.add(army.center(u.id, t)); n++; } return n ? v.divideScalar(n) : army.center(side === "blue" ? 0 : 4, t); };
  army.eventsFor = id => evBy.get(id) ?? [];
  // camera clearance: smoothly push a camera position out of any living figure (continuous in figure motion, so no pops)
  army.clearance = (pos, t, pad = .25) => {
    const out = pos.clone(); const tmp = {};
    for (let pass = 0; pass < 2; pass++) for (const fg of figs) {
      if (t >= fg.death) continue; const cav = mounted(fg.u.kind); const R = (cav ? .55 : .28) + pad, H = cav ? .7 : .5;
      if (Math.abs(out.x - fg.u.x[clamp(Math.floor(t), 0, T - 1)]) > 6 || Math.abs(out.z - fg.u.z[clamp(Math.floor(t), 0, T - 1)]) > 6) continue;
      const fp = figurePos(fg, t, tmp); const dx = out.x - fp.x, dz = out.z - fp.z, d = Math.hypot(dx, dz);
      if (d >= R || out.y - terrainH(fp.x, fp.z) > H + pad) continue;
      const push = (R - d) * (1 - smooth(H, H + pad, out.y - terrainH(fp.x, fp.z)));
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0; out.x += nx * push; out.z += nz * push;
    }
    return out;
  };
  // last/next event of given types for unit around tick t
  function nearEvent(u, t, types, before, after, activeOnly = true) {
    const list = evBy.get(u.id); if (!list) return null; let best = null;
    for (const e of list) { if (activeOnly && e.passive) continue; if (!types.includes(e.type)) continue; const d = t - e.tick; if (d >= -before && d <= after && (!best || Math.abs(d) < Math.abs(t - best.tick))) best = e; }
    return best;
  }
  army.nearEvent = nearEvent;
  function enemyNear(u, t, dist, cavOnly = false) {
    const a = unitState(u, t);
    for (const v of units) { if (v.side === u.side) continue; if (cavOnly && !mounted(v.kind)) continue; const ti = clamp(Math.floor(t), 0, T - 1); if (v.alive[ti] <= 0 || v.rout[ti] >= 0) continue;
      const b = unitState(v, t); if (Math.hypot(a.x - b.x, a.z - b.z) < dist) return true; }
    return false;
  }

  // ---------------------------------------------------------------- per-frame update
  const M = new THREE.Matrix4(), R = new THREE.Matrix4(), P = new THREE.Matrix4(), Q = new THREE.Matrix4(), W = new THREE.Matrix4();
  const e3 = new THREE.Euler(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), ss = new THREE.Vector3();
  const trs = (out, x, y, z, rx, ry, rz, s = 1) => { e3.set(rx, ry, rz, "YXZ"); qq.setFromEuler(e3); vv.set(x * S, y * S, z * S); ss.set(s, s, s); return out.compose(vv, qq, ss); };
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  army.update = (t, opts = {}) => {
    const tickRate = opts.tickRate ?? 5;          // replay ticks per film second (for gait cadence)
    const counters = new Map();
    for (const g of groups.values()) counters.set(g, 0);
    for (const u of units) {
      const g = groups.get(u.kind + ":" + u.side); const ti = clamp(Math.floor(t), 0, T - 1);
      const st = unitState(u, t); const v = (at(u.D, t + .5) - at(u.D, t - .5));
      const act = u.act[ti]; const routing = u.rout[ti] >= 0;
      const cav = mounted(u.kind);
      const vol = nearEvent(u, t, ["volley"], 6, 7), arr = nearEvent(u, t, ["arrows"], 6, 3);
      const melee = nearEvent(u, t, ["clash", "charge_hit", "bayonet_hit", "bayonet"], 2, 18, false);
      const pikeLevel = u.kind === "pike" && (enemyNear(u, t, 9, true) || melee || act === "charging");
      // cadence: keep visible steps plausible when the director plays the replay fast
      const strideBase = cav ? (v > .45 ? .9 : .5) : (act === "charging" || routing ? .5 : .34);
      const typical = cav ? .55 : .29; const stride = Math.max(strideBase, tickRate * typical / (cav ? 2.3 : 1.8)) * army.gaitScale;
      const moving = clamp((v - .015) / .06, 0, 1);
      // flag
      const flag = flags[u.id];
      let i0 = counters.get(g);
      let flagSet = false;
      for (const fg of u.figs) {
        const idx = i0++;
        const dead = t >= fg.death;
        const dt = dead ? fg.death : t;
        const fp = figurePos(fg, dt);
        const gy = terrainH(fp.x, fp.z);
        // root
        trsRoot(M, fp.x, gy, fp.z, -fp.yaw, fg.sc);
        if (dead) {
          const k = smooth(0, 2.2, (t - fg.death)); // fall over ~0.45 s of sim time
          const lie = M.clone(); lie.multiply(P.makeRotationY(fg.fallYaw)); lie.multiply(Q.makeRotationZ(fg.fallDir * k * 1.5));
          M.copy(lie);
        }
        if (cav) poseCavalry(g, idx, fg, M, { t, dead, moving, v, phase: fp.st.D / stride * Math.PI * 2 + fg.ph, act, routing, melee, rank: fp.rank });
        else poseInfantry(g, idx, fg, M, { t, dead, moving, phase: fp.st.D / stride * Math.PI * 2 + fg.ph, act, routing, vol, arr, melee, rank: fp.rank, pikeLevel, kind: u.kind, tickRate });
        // standard-bearer: middle file, second rank figure carries the colour
        if (!flagSet && !dead && fp.rank === (cav ? 0 : 1) && Math.abs(fg.i % Math.ceil(u.n / (cav ? 2 : u.kind === "pike" ? 4 : u.kind === "archer" ? 2 : 3)) - Math.floor(Math.ceil(u.n / (cav ? 2 : u.kind === "pike" ? 4 : u.kind === "archer" ? 2 : 3)) / 2)) <= 0) {
          flag.position.set(fp.x + Math.cos(fp.yaw) * -.02, gy + (cav ? .28 : 0.02), fp.z + Math.sin(fp.yaw) * -.02); flag.rotation.set(routing ? .5 : 0, -fp.yaw + Math.PI, routing ? .3 : 0); flagSet = true;
        }
      }
      flag.visible = flagSet && !army.hidden && u.kind !== "archer";
      counters.set(g, i0);
    }
    for (const g of groups.values()) for (const m of Object.values(g.meshes)) { m.instanceMatrix.needsUpdate = true; m.visible = !army.hidden; }
  };
  function trsRoot(out, x, y, z, yaw, s) { e3.set(0, yaw, 0); qq.setFromEuler(e3); vv.set(x, y, z); ss.set(s, s, s); out.compose(vv, qq, ss); }
  function set(mesh, i, m) { mesh.setMatrixAt(i, m); }

  function poseInfantry(g, i, fg, root, o) {
    const m = g.meshes; const t = o.t;
    let lean = 0, bob = 0, aL = [.05, -.06], aR = [.05, .06], wpn = null, legA = 0, legPhase = o.phase, wpnVisible = true;
    const breathe = Math.sin(t * .9 + fg.ph) * .015;
    const front = o.rank <= 1;
    if (o.dead) { // lying pose
      lean = 0; aL = [2.6 + fg.rs, -.5]; aR = [2.2 - fg.rs, .6]; legA = .0; wpn = [.3, -.4, .45, -1.4 - fg.rs, .3];
    } else if (o.routing) {
      legA = .85; lean = -.32; const sw = Math.sin(legPhase); aL = [sw * .9 + .2, -.25]; aR = [-sw * .9 + .2, .25]; bob = Math.abs(Math.cos(legPhase)) * .05;
      wpnVisible = !fg.drop; wpn = [.05, -.12, .28, .9, 0];
    } else if (o.kind === "archer" && o.arr && t >= o.arr.tick - 6 && t <= o.arr.tick + 3 + fg.delay) {
      const draw = smooth(o.arr.tick - 6 + fg.delay * .5, o.arr.tick - 1.5, t), loose = t > o.arr.tick + fg.delay * .4;
      lean = -.05; aL = [mix(.2, 1.55, draw), -.12]; aR = loose ? [1.2, .45] : [mix(.2, 1.5, draw), mix(.1, .9, draw)];
      wpn = [mix(.08, .55, draw), mix(-.12, .33, draw), mix(-.25, -.08, draw), mix(.3, 0, draw), 0];
    } else if (o.kind === "pike") {
      legA = o.moving * .55;
      if (o.pikeLevel) { const lv = o.rank === 0 ? -1.5 : o.rank === 1 ? -1.42 : -.34; // two ordered groups: front ranks level, rear ranks raised
        lean = o.rank < 2 ? -.18 : 0; aR = [.75, .15]; aL = [1.1, -.2]; wpn = [.32, .22, .02, lv, 0];
        if (o.melee && o.rank < 2) wpn[0] += Math.max(0, Math.sin(t * 1.9 + fg.ph)) * .25; }
      else { aR = [.12, .1]; wpn = [.05, -.12, .27, .04 + Math.sin(legPhase) * .02 * o.moving, 0]; }
    } else if (o.kind !== "archer" && o.vol && front && t >= o.vol.tick - 5 && t <= o.vol.tick + 3) {
      const up = smooth(o.vol.tick - 5 + fg.delay * .4, o.vol.tick - 2, t); const fired = t >= o.vol.tick + fg.delay * .5;
      const kick = fired ? Math.exp(-(t - o.vol.tick - fg.delay * .5) * 3) * .22 : 0;
      lean = -.06 + kick * .5; aR = [mix(.1, 1.15, up), mix(.06, .35, up)]; aL = [mix(.05, 1.45, up), mix(-.06, -.5, up)];
      wpn = [mix(.04, .5 - kick, up), mix(-.12, .43, up), mix(.27, .1, up), mix(0, -1.57, up) + kick * .6, 0];
    } else if (o.kind !== "archer" && front && (o.act === "reloading" || (o.vol && t > o.vol.tick + 3))) {
      const c = Math.sin(t * 2.4 + fg.ph * 3); aL = [.75, -.25]; aR = [1.7 + c * .5, .2]; wpn = [.24, .02, -.02, .1, 0]; lean = -.04;
    } else if (o.melee && o.kind !== "archer") {
      const c = Math.max(0, Math.sin(t * 1.6 + fg.ph * 2)); lean = -.25 - c * .15; aR = [.65 + c * .3, .15]; aL = [1.0 + c * .3, -.25];
      wpn = [.34 + c * .26, .14, .08, -1.62 + (front ? 0 : .5), 0]; legA = .25; legPhase = t * 1.6 + fg.ph * 2;
    } else if (o.act === "charging") {
      legA = .8; lean = -.3; aR = [.6, .15]; aL = [.95, -.25]; wpn = [.34, .12, .1, -1.6, 0]; bob = Math.abs(Math.cos(legPhase)) * .05;
    } else if (o.act === "pointing") { // concept footage only: a commander pointing at the map
      aR = [1.25 + Math.sin(t * .9 + fg.ph) * .06, .12]; aL = [.15, -.1]; lean = -.14; wpnVisible = false;
    } else if (o.act === "spyglass") { // concept footage only: glass raised to the eye
      aR = [2.35, .55]; aL = [2.2, -.45]; lean = -.03; wpnVisible = false;
    } else { // stand or march
      legA = o.moving * .5; const sw = Math.sin(legPhase) * o.moving;
      if (o.kind === "archer") { aL = [.1 - sw * .3, -.08]; aR = [sw * .4 + .05, .08]; wpn = [.04, -.15, -.27, .1, 0]; }
      else { aL = [-sw * .45 + .05, -.08]; aR = [.08, .08]; wpn = o.moving > .2 ? [.0, .42, .26, .12, 0] : [.04, -.12, .27, 0, 0]; }
      bob = Math.abs(Math.cos(legPhase)) * .025 * o.moving; lean = -.04 * o.moving + breathe;
    }
    // legs
    const s1 = Math.sin(legPhase) * legA, s2 = -s1;
    const hipY = .95 + bob - (o.dead ? 0 : 0);
    trs(P, 0, hipY, 0, 0, 0, 0); W.multiplyMatrices(root, P);              // hip frame (no lean)
    trs(Q, 0, 0, .1, 0, 0, s1); R.multiplyMatrices(W, Q); set(m.thigh, i * 2, R);
    trs(Q, 0, -.46, 0, 0, 0, -Math.max(0, -Math.cos(legPhase)) * legA * 1.3 - (o.act === "charging" ? .2 : 0)); R.multiply(Q); set(m.shin, i * 2, R);
    trs(Q, 0, 0, -.1, 0, 0, s2); R.multiplyMatrices(W, Q); set(m.thigh, i * 2 + 1, R);
    trs(Q, 0, -.46, 0, 0, 0, -Math.max(0, Math.cos(legPhase)) * legA * 1.3); R.multiply(Q); set(m.shin, i * 2 + 1, R);
    // torso
    trs(Q, 0, 0, 0, 0, 0, lean); const torso = W.clone().multiply(Q); set(m.torso, i, torso);
    trs(Q, 0, .47, -.21, aL[1], 0, aL[0]); R.multiplyMatrices(torso, Q); set(m.arm, i * 2, R);
    trs(Q, 0, .47, .21, aR[1], 0, aR[0]); R.multiplyMatrices(torso, Q); set(m.arm, i * 2 + 1, R);
    if (o.kind === "artillery") wpnVisible = false; // gun crews (concept footage) carry no musket
    if (wpn && wpnVisible) { trs(Q, wpn[0], wpn[1], wpn[2], wpn[4], 0, wpn[3]); R.multiplyMatrices(torso, Q); set(m.weapon, i, R); } else set(m.weapon, i, hide);
  }

  function poseCavalry(g, i, fg, root, o) {
    const m = g.meshes; const t = o.t;
    const gallop = o.routing || o.act === "charging" || o.v > .4;
    const amp = o.dead ? 0 : o.moving * (gallop ? .75 : .38);
    const ph = o.phase;
    const pitch = Math.sin(ph) * .07 * o.moving * (gallop ? 1 : .4), bob = Math.abs(Math.sin(ph)) * .07 * amp;
    let H = root;
    if (o.dead) { // horse down, rider thrown
      trs(Q, 0, -.6, 0, 0, 0, 0); H = root.clone().multiply(Q);
    }
    trs(P, 0, 1.2 + bob, 0, 0, 0, pitch + (o.melee && !o.dead ? Math.sin(t * 1.3 + fg.ph) * .08 : 0)); const body = H.clone().multiply(P); set(m.horse, i, body);
    const legs = [[.62, .17, 0, m.legF], [.62, -.17, .45, m.legF], [-.6, .17, Math.PI, m.legH], [-.6, -.17, Math.PI + .45, m.legH]];
    legs.forEach(([x, z, off, mesh], k) => { const sw = o.dead ? (k < 2 ? 1.2 : -1.0) : Math.sin(ph + off) * amp; trs(Q, x, -.05, z, 0, 0, sw); R.multiplyMatrices(body, Q); set(mesh, i * 2 + (k % 2), R); });
    // rider
    const rl = o.routing ? .25 : o.act === "charging" ? -.3 : -.05;
    trs(Q, -.08, .42, 0, 0, 0, rl + bob * .4); const rider = body.clone().multiply(Q);
    if (o.dead) { trs(Q, -.9, -1.1, .5, 0, 0, 1.45); rider.multiply(Q); }
    set(m.rider, i, rider);
    let aR = [.35, .15];
    if (o.dead) aR = [2.5, .7];
    else if (o.melee) { const c = (t * 1.4 + fg.ph) % (Math.PI * 2); aR = [2.7 - Math.max(0, Math.sin(c)) * 1.9, .25]; }
    else if (o.act === "charging") aR = [1.55, .12];
    else if (o.routing) aR = [.4 + Math.sin(ph) * .3, .3];
    trs(Q, 0, .46, .2, aR[1], 0, aR[0]); R.multiplyMatrices(rider, Q); set(m.armR, i, R);
    trs(Q, 0, .46, -.2, -.25, 0, o.dead ? 2 : .9); R.multiplyMatrices(rider, Q); set(m.armL, i, R);
  }

  // muzzle/emit points for effects: front figures of a unit at tick t
  army.firingPoints = (id, t, ranks = 2) => {
    const u = units[id]; const out = [];
    for (const fg of u.figs) { if (t >= fg.death) continue; const fp = figurePos(fg, t, {}); if ((fp.rank ?? 0) >= ranks) continue;
      const y = terrainH(fp.x, fp.z) + (mounted(u.kind) ? .45 : .34);
      out.push({ x: fp.x + Math.cos(fp.yaw) * .14, y, z: fp.z + Math.sin(fp.yaw) * .14, yaw: fp.yaw, delay: fg.delay, fig: fg }); }
    return out;
  };
  army.setHidden = h => { army.hidden = h; for (const f of flags) f.visible = !h && f.visible; for (const g of groups.values()) for (const m of Object.values(g.meshes)) m.visible = !h; };
  return army;
}
