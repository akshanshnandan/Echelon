// Concept-scene builders for the FUTURE VISION trailer ("The War Never Sleeps"). Everything here is invented set
// dressing for a clearly labelled concept film: a fictional campaign map, a star fortress with its old town, field guns,
// a camp with tents and fires. Nothing reads or represents simulation results. Deterministic (seeded) throughout.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng, clamp, mix, smooth, fbm } from "./world.js";

const S = 0.42 / 1.75; // metres -> field units (matches army.js)

// ----------------------------------------------------------------------------------------------- campaign map
// Five fictional nations. u,v are map coordinates in [0,1] (u east, v south).
export const NATIONS = [
  { name: "KINGDOM OF AUREL", short: "AUREL", cap: [.30, .36], ink: "#2c4f8f", wash: "rgba(54,92,160," },
  { name: "HESPERIAN LEAGUE", short: "HESPERIA", cap: [.20, .70], ink: "#2f6b45", wash: "rgba(60,128,82," },
  { name: "OSTMARK", short: "OSTMARK", cap: [.62, .22], ink: "#6b5a2a", wash: "rgba(176,150,70," },
  { name: "VALDREN EMPIRE", short: "VALDREN", cap: [.75, .56], ink: "#8f2a22", wash: "rgba(170,48,38," },
  { name: "DUCHY OF MORVAINE", short: "MORVAINE", cap: [.50, .80], ink: "#5a3478", wash: "rgba(112,66,150," },
];
export const MAP_CITIES = [
  { n: "Valmont", p: [.30, .36], cap: 1 }, { n: "Ardeche", p: [.20, .70], cap: 1 }, { n: "Kesselburg", p: [.62, .22], cap: 1 },
  { n: "Strova", p: [.75, .56], cap: 1 }, { n: "Merovin", p: [.50, .80], cap: 1 },
  { n: "Lorach", p: [.44, .45], fort: 1 }, { n: "Saint-Ives", p: [.36, .58], fort: 1 }, { n: "Brannock", p: [.58, .40], fort: 1 },
  { n: "Durenz", p: [.66, .70], fort: 1 }, { n: "Halvik", p: [.48, .24], fort: 1 }, { n: "Corvenne", p: [.28, .50] },
  { n: "Tessaro", p: [.84, .38] }, { n: "Ober", p: [.40, .70] }, { n: "Marisand", p: [.16, .45] }, { n: "Pellau", p: [.86, .74] },
];
export const RIVERS = [
  [[.57, .08], [.55, .2], [.5, .3], [.47, .4], [.45, .5], [.42, .6], [.36, .68], [.28, .78], [.2, .86], [.12, .93]],
  [[.88, .2], [.8, .3], [.71, .38], [.63, .45], [.55, .52], [.47, .55]],
  [[.66, .95], [.6, .86], [.56, .76], [.52, .66], [.46, .6]],
];
const MOUNTAINS = [[[.62, .06], [.7, .14], [.8, .12], [.9, .16]], [[.38, .14], [.42, .2]], [[.9, .5], [.92, .62], [.88, .72]], [[.08, .22], [.12, .3]]];

function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; const t = clamp(((px - ax) * dx + (py - ay) * dy) / (L || 1), 0, 1); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
function polyDist(px, py, pts) { let d = 1e9; for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(px, py, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1])); return d; }
const ASPECT = 1.5;

// height field in [~-0.05, 1] for the relief map (sea < 0)
export function mapHeight(u, v) {
  const land = mapLand(u, v);
  if (land < 0) return land * .4;
  let m = 0; for (const r of MOUNTAINS) { const d = polyDist(u, v, r); m = Math.max(m, Math.exp(-(d * d) / .0016) * (.6 + .5 * fbm(u * 22, v * 22, 3))); }
  const hills = Math.pow(fbm(u * 6 + 3, v * 6 + 1, 4), 2) * .35;
  let h = .04 + hills + m * .9;
  for (const r of RIVERS) { const d = polyDist(u, v, r); h -= Math.exp(-(d * d) / .00004) * .06; }
  return h * smooth(0, .03, land);
}
// signed land mask: west/south-west sea with a ragged coast
export function mapLand(u, v) {
  const coast = .1 + .06 * Math.sin(v * 7.5) + (fbm(u * 5, v * 5, 4) - .5) * .18 + Math.max(0, v - .82) * .9;
  return (u - coast) * 1.0 + (Math.min(0, .97 - v) * 2) + Math.min(0, u - .02);
}
function nationAt(u, v) {
  const w = (fbm(u * 9 + 7, v * 9 + 3, 4) - .5) * .09, w2 = (fbm(u * 9 + 1, v * 9 + 11, 4) - .5) * .09;
  let best = 0, bd = 1e9; NATIONS.forEach((n, i) => { const d = Math.hypot((u + w - n.cap[0]) * ASPECT, v + w2 - n.cap[1]); if (d < bd) { bd = d; best = i; } });
  return best;
}

export function campaignMapCanvas({ width = 4096, seed = 4 } = {}) {
  const W = width, H = Math.round(width / ASPECT); const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); const r = rng(seed);
  // ---- base parchment, nations wash, sea, relief shading (pixel pass at 1/4 resolution, then upscaled)
  const w4 = W / 4, h4 = Math.round(H / 4); const lo = document.createElement("canvas"); lo.width = w4; lo.height = h4; const lg = lo.getContext("2d");
  const img = lg.createImageData(w4, h4), d = img.data; const nat = new Uint8Array(w4 * h4), landA = new Float32Array(w4 * h4);
  const hts = new Float32Array(w4 * h4);
  for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) { const u = x / w4, v = y / h4; hts[y * w4 + x] = mapHeight(u, v); landA[y * w4 + x] = mapLand(u, v); }
  for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) {
    const i = y * w4 + x, u = x / w4, v = y / h4;
    const stain = fbm(u * 8, v * 8, 5), fib = fbm(u * 120, v * 40, 2);
    let R = 222 - stain * 40 - fib * 10, G = 201 - stain * 44 - fib * 10, B = 156 - stain * 50 - fib * 8;
    const edge = Math.min(u, 1 - u, v * ASPECT, (1 - v) * ASPECT); const burn = 1 - smooth(0, .07, edge); R -= burn * 70; G -= burn * 80; B -= burn * 80;
    const land = landA[i];
    if (land < 0) { // sea: cool ink wash darkening toward the open sea
      const k = smooth(0, -.12, land); R = mix(R, 150, .35 + k * .25); G = mix(G, 168, .35 + k * .25); B = mix(B, 168, .35 + k * .25);
    } else {
      const n = nationAt(u, v); nat[i] = n + 1; const m = NATIONS[n].wash.match(/\d+/g).map(Number);
      const a = .2 * smooth(0, .015, land); R = mix(R, m[0], a); G = mix(G, m[1], a); B = mix(B, m[2], a);
      // hill shading from the height field (light from the north-west)
      const hx = hts[i] - hts[Math.max(0, i - 1)], hy = hts[i] - hts[Math.max(0, i - w4)]; const sh = clamp(-(hx + hy) * 14, -.5, .5);
      R += sh * 50; G += sh * 46; B += sh * 38;
    }
    d[i * 4] = R; d[i * 4 + 1] = G; d[i * 4 + 2] = B; d[i * 4 + 3] = 255;
  }
  lg.putImageData(img, 0, 0); g.imageSmoothingQuality = "high"; g.drawImage(lo, 0, 0, W, H);
  const P = (u, v) => [u * W, v * H];
  // ---- coastline ink + sea hatching
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = "rgba(60,62,66,.5)"; g.lineWidth = 1.6;
  for (let k = 1; k <= 4; k++) { // offset contour lines along the coast
    g.globalAlpha = .55 / k; g.beginPath();
    for (let y = 0; y < h4; y += 1) for (let x = 1; x < w4; x++) { const a = landA[y * w4 + x - 1] + k * .012, b = landA[y * w4 + x] + k * .012; if ((a < 0) !== (b < 0)) { g.moveTo(x * 4 - 2, y * 4); g.arc(x * 4 - 2, y * 4, .9, 0, 6.3); } }
    g.stroke();
  }
  g.globalAlpha = 1; g.fillStyle = "rgba(48,44,40,.85)";
  for (let y = 0; y < h4; y++) for (let x = 1; x < w4; x++) { const a = landA[y * w4 + x - 1], b = landA[y * w4 + x]; if ((a < 0) !== (b < 0)) g.fillRect(x * 4 - 2, y * 4 - 2, 3.2, 4.4); }
  // ---- mountains: hatched peaks
  for (let i = 0; i < 2600; i++) { const u = r(), v = r(); const h = mapHeight(u, v); if (h < .42 || r() > h) continue;
    const [x, y] = P(u, v); const s = 10 + h * 22; g.strokeStyle = "rgba(70,52,34,.75)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x - s, y + s * .4); g.lineTo(x, y - s * .7); g.lineTo(x + s, y + s * .4); g.stroke();
    g.strokeStyle = "rgba(70,52,34,.35)"; g.lineWidth = 1.2; for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x + k * s * .18, y - s * .7 + k * s * .3); g.lineTo(x + k * s * .2 + s * .12, y + s * .4); g.stroke(); } }
  // ---- forests: little tree glyphs in clusters
  for (let i = 0; i < 9000; i++) { const u = r(), v = r(); if (mapLand(u, v) < .02 || mapHeight(u, v) > .4) continue; if (fbm(u * 10 + 40, v * 10, 3) < .56) continue;
    const [x, y] = P(u, v); const s = 6 + r() * 4; g.fillStyle = "rgba(58,74,40,.6)"; g.beginPath(); g.arc(x, y, s, 0, 6.3); g.fill();
    g.strokeStyle = "rgba(40,48,28,.7)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y + s); g.lineTo(x, y + s * 1.7); g.stroke(); }
  // ---- rivers
  for (const rv of RIVERS) {
    for (const [lw, col] of [[11, "rgba(70,96,120,.25)"], [5.5, "rgba(52,84,120,.85)"]]) {
      g.strokeStyle = col; g.beginPath();
      for (let i = 0; i < rv.length - 1; i++) { const [a, b] = [rv[i], rv[i + 1]]; for (let k = 0; k <= 12; k++) { const f = k / 12; const u = mix(a[0], b[0], f) + Math.sin((i + f) * 5.1) * .006, v = mix(a[1], b[1], f) + Math.cos((i + f) * 4.3) * .006; const [x, y] = P(u, v); (i || k) ? g.lineTo(x, y) : g.moveTo(x, y); } }
      g.lineWidth = lw; g.stroke();
    }
  }
  // ---- borders: dashed ink where nations meet
  g.fillStyle = "rgba(60,28,20,.8)";
  for (let y = 1; y < h4 - 1; y++) for (let x = 1; x < w4 - 1; x++) { const i = y * w4 + x; const a = nat[i]; if (!a) continue; if ((nat[i + 1] && nat[i + 1] !== a) || (nat[i + w4] && nat[i + w4] !== a)) { if (((x + y) >> 2) % 3 === 2) continue; g.fillRect(x * 4 - 2.5, y * 4 - 2.5, 5, 5); } }
  // ---- roads between cities
  g.setLineDash([10, 9]); g.strokeStyle = "rgba(96,64,36,.75)"; g.lineWidth = 3;
  const roads = [[0, 5], [5, 2], [5, 7], [7, 3], [0, 10], [10, 6], [6, 1], [6, 12], [12, 4], [4, 8], [8, 3], [2, 9], [9, 0], [3, 11], [1, 13], [13, 0], [8, 14], [7, 9]];
  for (const [a, b] of roads) { const A = MAP_CITIES[a].p, B = MAP_CITIES[b].p; g.beginPath(); for (let k = 0; k <= 24; k++) { const f = k / 24; const u = mix(A[0], B[0], f) + Math.sin(f * Math.PI) * .012 * Math.sin(a + b), v = mix(A[1], B[1], f) + Math.sin(f * Math.PI * 2) * .006; const [x, y] = P(u, v); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  g.setLineDash([]);
  // ---- cities and fortresses
  const star = (x, y, R, n = 5) => { g.beginPath(); for (let k = 0; k < n * 2; k++) { const a = -Math.PI / 2 + k * Math.PI / n, rr = k % 2 ? R * .55 : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); };
  for (const ct of MAP_CITIES) {
    const [x, y] = P(...ct.p);
    if (ct.fort) { star(x, y, 22, 5); g.fillStyle = "rgba(66,44,30,.9)"; g.fill(); g.strokeStyle = "rgba(240,226,190,.8)"; g.lineWidth = 2; g.stroke(); }
    else { g.beginPath(); g.arc(x, y, ct.cap ? 15 : 9, 0, 6.3); g.fillStyle = ct.cap ? "rgba(120,30,24,.95)" : "rgba(60,40,28,.9)"; g.fill(); if (ct.cap) { g.lineWidth = 3; g.strokeStyle = "rgba(60,40,28,.95)"; g.beginPath(); g.arc(x, y, 23, 0, 6.3); g.stroke(); } }
    g.font = `${ct.cap ? 600 : 500} ${ct.cap ? 44 : 34}px "Cinzel"`; g.fillStyle = "rgba(48,30,20,.92)"; g.letterSpacing = "2px"; g.fillText(ct.n, x + 26, y - 14);
  }
  // ---- nation names, spaced capitals across their territory
  for (const n of NATIONS) { const [x, y] = P(n.cap[0], n.cap[1] + .085); g.font = `600 64px "Cinzel"`; g.letterSpacing = "18px"; g.fillStyle = n.ink; g.globalAlpha = .62; const w = g.measureText(n.name).width; g.fillText(n.name, x - w / 2, y); g.globalAlpha = 1; }
  g.letterSpacing = "0px";
  // ---- graticule, frame, compass rose, cartouche
  g.strokeStyle = "rgba(90,66,40,.16)"; g.lineWidth = 1.5; for (let k = 1; k < 12; k++) { g.beginPath(); g.moveTo(k / 12 * W, 0); g.lineTo(k / 12 * W, H); g.stroke(); } for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(0, k / 8 * H); g.lineTo(W, k / 8 * H); g.stroke(); }
  g.strokeStyle = "rgba(60,40,24,.85)"; g.lineWidth = 10; g.strokeRect(60, 60, W - 120, H - 120); g.lineWidth = 3; g.strokeRect(86, 86, W - 172, H - 172);
  const cx = W * .9, cy = H * .86; g.save(); g.translate(cx, cy); g.fillStyle = "rgba(70,46,28,.85)"; star(0, 0, 120, 4); g.fill(); g.rotate(Math.PI / 4); g.fillStyle = "rgba(150,40,30,.7)"; star(0, 0, 80, 4); g.fill(); g.restore();
  g.font = `600 46px "Cinzel"`; g.fillStyle = "rgba(60,40,24,.9)"; g.fillText("N", cx - 16, cy - 132);
  g.save(); g.translate(W * .13, H * .1); g.fillStyle = "rgba(236,222,186,.72)"; g.strokeStyle = "rgba(70,46,28,.9)"; g.lineWidth = 4; g.fillRect(-20, -70, 760, 150); g.strokeRect(-20, -70, 760, 150);
  g.font = `700 70px "Cinzel"`; g.letterSpacing = "14px"; g.fillStyle = "rgba(60,30,20,.95)"; g.fillText("THEATRE OF WAR", 10, 10); g.font = `500 30px "Cinzel"`; g.letterSpacing = "8px"; g.fillText("CONCEPT CAMPAIGN MAP", 120, 58); g.restore();
  g.letterSpacing = "0px";
  return c;
}

// ----------------------------------------------------------------------------------------------- relief map table
// A big parchment relief map on a dark wooden table inside a dim tent: used for the campaign shots.
export function createReliefMap(world, { origin = new THREE.Vector3(-520, 0, 60), width = 48, canvas }) {
  const depth = width / ASPECT; const group = new THREE.Group(); group.position.copy(origin); world.scene.add(group);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(width, depth, 420, 280); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position; const amp = 1.5;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / width + .5, v = p.getZ(i) / depth + .5; p.setY(i, Math.max(-.03, mapHeight(u, v)) * amp); }
  geo.computeVertexNormals();
  const map = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: .92, metalness: 0 })); map.receiveShadow = true; map.castShadow = true; group.add(map);
  // table frame + top
  const wood = new THREE.MeshStandardMaterial({ color: "#3b2516", roughness: .6 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(width + 5, .6, depth + 5), wood); top.position.y = -.35; top.receiveShadow = true; group.add(top);
  for (const [sx, sz, w, d] of [[0, -(depth / 2 + 1.2), width + 4, .9], [0, depth / 2 + 1.2, width + 4, .9], [-(width / 2 + 1.2), 0, .9, depth + 4], [width / 2 + 1.2, 0, .9, depth + 4]]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, .7, d), wood); rail.position.set(sx, .05, sz); rail.castShadow = rail.receiveShadow = true; group.add(rail);
  }
  // dim tent enclosure (does not cast shadows, so the low sun still rakes across the map through the "open flap")
  const tent = new THREE.Mesh(new THREE.BoxGeometry(width * 3, 110, depth * 3), new THREE.MeshStandardMaterial({ color: "#2a1f16", roughness: 1, side: THREE.BackSide }));
  tent.position.y = 50; tent.castShadow = false; tent.receiveShadow = false; group.add(tent);
  const lamp = new THREE.PointLight("#ffb46a", 0, 60, 1.6); lamp.position.set(-width * .25, 9, -depth * .1); group.add(lamp);
  const toWorld = (u, v, lift = 0) => new THREE.Vector3(origin.x + (u - .5) * width, origin.y + Math.max(-.03, mapHeight(u, v)) * amp + lift, origin.z + (v - .5) * depth);
  return { group, map, tex, lamp, width, depth, amp, toWorld, origin };
}

// wargame tokens: wooden regiment blocks with a pennant, sliding along routes; ink arrows that draw themselves
export function createTokens(relief, routes, { seed = 3 } = {}) {
  const r = rng(seed); const items = [];
  const woodMat = new THREE.MeshStandardMaterial({ color: "#6b4a2c", roughness: .7 });
  for (const rt of routes) {
    const nation = NATIONS[rt.nation]; const g = new THREE.Group();
    const baseCol = new THREE.Color(nation.ink).lerp(new THREE.Color("#3a2a1a"), .25);
    const block = new THREE.Mesh(new THREE.BoxGeometry(.9, .32, .55), new THREE.MeshStandardMaterial({ color: baseCol, roughness: .55, metalness: .1 })); block.position.y = .16;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(.94, .06, .59), new THREE.MeshStandardMaterial({ color: "#c8a456", roughness: .4, metalness: .6 })); trim.position.y = .33;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, 1.0, 6), woodMat); pole.position.set(-.3, .8, 0);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(.42, .26), new THREE.MeshStandardMaterial({ color: nation.ink, side: THREE.DoubleSide, roughness: .8 })); flag.position.set(-.08, 1.15, 0);
    g.add(block, trim, pole, flag); if (rt.kind === "cav") { const knob = new THREE.Mesh(new THREE.SphereGeometry(.12, 10, 8), trim.material); knob.position.set(.25, .45, 0); g.add(knob); }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); g.scale.setScalar(rt.scale ?? 1.25); relief.group.parent.add(g);
    // ink arrow along the route
    const pts = rt.path.map(([u, v]) => relief.toWorld(u, v, .08));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal"); const tube = new THREE.TubeGeometry(curve, 160, .07, 6, false);
    const arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(rt.arrow ?? nation.ink).multiplyScalar(rt.glow ?? 1), transparent: true, opacity: .9, depthWrite: false, fog: false });
    const arrow = new THREE.Mesh(tube, arrowMat); arrow.renderOrder = 5; relief.group.parent.add(arrow);
    const head = new THREE.Mesh(new THREE.ConeGeometry(.22, .5, 10), arrowMat); head.renderOrder = 5; relief.group.parent.add(head);
    items.push({ rt, g, curve, arrow, head, count: tube.index.count, bob: r() * 6 });
  }
  const tmp = new THREE.Vector3(), tan = new THREE.Vector3();
  return {
    items,
    update(t) {
      for (const it of items) {
        const { t0, t1 } = it.rt; const f = clamp((t - t0) / (t1 - t0), 0, 1); const e = f * f * (3 - 2 * f);
        it.curve.getPointAt(Math.min(e, .999), tmp); it.curve.getTangentAt(Math.min(e, .999), tan);
        it.g.position.copy(tmp).setY(tmp.y - .06); it.g.rotation.y = -Math.atan2(tan.z, tan.x);
        const draw = clamp((t - t0 + .4) / (t1 - t0), 0, 1);
        it.arrow.geometry.setDrawRange(0, Math.floor(it.count * draw / 3) * 3); it.arrow.visible = draw > 0;
        it.curve.getPointAt(Math.max(.001, Math.min(draw, .999)), tmp); it.curve.getTangentAt(Math.max(.001, Math.min(draw, .999)), tan);
        it.head.position.copy(tmp); it.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan); it.head.visible = draw > .02;
      }
    },
    setVisible(v) { for (const it of items) it.g.visible = it.arrow.visible = it.head.visible = v; },
  };
}

// ----------------------------------------------------------------------------------------------- stone texture
function stoneTexture(seed = 5, tint = [172, 160, 138]) {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); const r = rng(seed);
  g.fillStyle = `rgb(${tint.join(",")})`; g.fillRect(0, 0, 512, 512);
  const rowH = 32;
  for (let y = 0; y < 512; y += rowH) { let x = -((y / rowH) % 2) * 40; while (x < 512) { const w = 60 + r() * 50; const k = (r() - .5) * 34; g.fillStyle = `rgb(${tint[0] + k},${tint[1] + k},${tint[2] + k * .8})`; g.fillRect(x + 2, y + 2, w - 4, rowH - 4); x += w; } }
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${r() < .5 ? "40,36,30" : "230,224,210"},${r() * .12})`; g.fillRect(r() * 512, r() * 512, 2 + r() * 3, 2 + r() * 3); }
  for (let i = 0; i < 40; i++) { const x = r() * 512, y = r() * 512, rad = 20 + r() * 60; const grd = g.createRadialGradient(x, y, 0, x, y, rad); grd.addColorStop(0, "rgba(50,56,36,.22)"); grd.addColorStop(1, "rgba(50,56,36,0)"); g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

// flag with wind-driven vertex wave (shared shader hook)
export function makeFlag(world, color, { w = .9, h = .6, pole = 3.2, device = true } = {}) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 170; const g = c.getContext("2d");
  const set = col => { g.fillStyle = col; g.fillRect(0, 0, 256, 170); g.strokeStyle = "#d8b35a"; g.lineWidth = 8; g.strokeRect(6, 6, 244, 158);
    if (device) { g.fillStyle = "#e1bf68"; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 14 : 34; g.lineTo(128 + Math.cos(a) * rr, 85 + Math.sin(a) * rr); } g.closePath(); g.fill(); } };
  set(color);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(w, h, 14, 6); geo.translate(w / 2, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: .85 });
  const ph = Math.random === undefined ? 0 : (color.charCodeAt(2) % 7);
  mat.onBeforeCompile = sh => { sh.uniforms.wind = world.windU; sh.vertexShader = "uniform float wind;\n" + sh.vertexShader.replace("#include <begin_vertex>",
    `#include <begin_vertex>
     float k = position.x / ${w.toFixed(3)}; transformed.z += sin(wind * 3.6 - position.x * ${(26 / w * .34).toFixed(2)} + ${ph.toFixed(1)}) * ${(.1 * w).toFixed(3)} * k + sin(wind * 6.3 - position.x * ${(41 / w * .34).toFixed(2)}) * ${(.03 * w).toFixed(3)} * k;
     transformed.y -= k * k * ${(.06 * h).toFixed(3)};`); };
  const cloth = new THREE.Mesh(geo, mat); cloth.position.y = pole - h / 2 - .05; cloth.castShadow = true;
  const poleM = new THREE.Mesh(new THREE.CylinderGeometry(.03, .04, pole, 6), new THREE.MeshStandardMaterial({ color: "#3a2a1a" })); poleM.position.y = pole / 2;
  const grp = new THREE.Group(); grp.add(poleM, cloth);
  return { group: grp, recolor: col => { set(col); tex.needsUpdate = true; } };
}

// ----------------------------------------------------------------------------------------------- fortress + old town
export function createFortress(world, { x = 160, z = 40, R = 13, bastions = 6, wallH = 1.5, seed = 9 } = {}) {
  const { scene, terrainH } = world; const r = rng(seed); const group = new THREE.Group(); scene.add(group);
  const y0 = terrainH(x, z) - .1;
  const outline = (scale) => { const pts = []; for (let i = 0; i < bastions; i++) { const a = i / bastions * Math.PI * 2;
    for (const [da, rr] of [[-.24, .72], [-.15, .84], [0, 1.0], [.15, .84], [.24, .72]]) pts.push(new THREE.Vector2(Math.cos(a + da) * rr * R * scale, Math.sin(a + da) * rr * R * scale)); } return pts; };
  const outer = outline(1), inner = outline(.9);
  const shape = new THREE.Shape(outer); shape.holes.push(new THREE.Path(inner.slice().reverse()));
  const stoneTex = stoneTexture(seed); stoneTex.repeat.set(.18, .18);
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: .95, color: "#d8cfbd" });
  const wallGeo = new THREE.ExtrudeGeometry(shape, { depth: wallH, bevelEnabled: true, bevelSize: .18, bevelThickness: .12, bevelSegments: 1, curveSegments: 1 });
  wallGeo.rotateX(-Math.PI / 2); // shape XY -> XZ (z = -y), extrude up
  const wall = new THREE.Mesh(wallGeo, stone); wall.position.set(x, y0, z); wall.scale.z = -1; wall.castShadow = wall.receiveShadow = true; group.add(wall);
  // parapet lip
  const lipShape = new THREE.Shape(outline(1.01)); lipShape.holes.push(new THREE.Path(outline(.965).reverse()));
  const lipGeo = new THREE.ExtrudeGeometry(lipShape, { depth: .28, bevelEnabled: false }); lipGeo.rotateX(-Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, stone); lip.position.set(x, y0 + wallH + .1, z); lip.scale.z = -1; lip.castShadow = true; group.add(lip);
  // ditch / glacis ring (darker trampled ground)
  const ditch = new THREE.Mesh(new THREE.RingGeometry(R * .98, R * 1.45, 72, 1), new THREE.MeshStandardMaterial({ color: "#4a4630", roughness: 1, transparent: true, opacity: .75, depthWrite: false }));
  ditch.rotation.x = -Math.PI / 2; ditch.position.set(x, y0 + .14, z); ditch.receiveShadow = true; group.add(ditch);
  // old town inside: merged houses with vertex colours
  const houses = []; const roofs = [];
  const wallCols = ["#d9cbb0", "#cdbb98", "#e2d6bd", "#bfae8e", "#d4c3a2"], roofCols = ["#8a3b26", "#7a3322", "#94452c", "#6e3a2a", "#5d5a58"];
  const C = c => new THREE.Color(c);
  const paint = (geo, col) => { const g = geo.index ? geo.toNonIndexed() : geo; const n = g.attributes.position.count, a = new Float32Array(n * 3); const cc = C(col); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); g.deleteAttribute("uv"); return g; };
  const fireSpots = [];
  for (let i = 0; i < 420; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R * .74; const hx = Math.cos(a) * d, hz = Math.sin(a) * d;
    if (Math.hypot(hx, hz) < 2.6) continue;
    const w = .5 + r() * .5, dd = .6 + r() * .6, h = .5 + r() * .55; const rot = Math.round(a / (Math.PI / 2)) * Math.PI / 2 + (r() - .5) * .3;
    const b = new THREE.BoxGeometry(w, h, dd); b.translate(0, h / 2, 0); b.rotateY(rot); b.translate(hx, 0, hz); houses.push(paint(b, wallCols[Math.floor(r() * 5)]));
    const rf = new THREE.CylinderGeometry(.01, w * .72, h * .55, 4, 1); rf.rotateY(Math.PI / 4); rf.scale(1, 1, dd / w); rf.translate(0, h + h * .27, 0); rf.rotateY(rot); rf.translate(hx, 0, hz); roofs.push(paint(rf, roofCols[Math.floor(r() * 5)]));
    if (fireSpots.length < 7 && r() < .05 && d > 3) fireSpots.push(new THREE.Vector3(x + hx, y0 + h + .4, z + hz));
  }
  const townMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 });
  const town = new THREE.Mesh(mergeGeometries([...houses, ...roofs]), townMat); town.geometry.computeVertexNormals(); town.position.set(x, y0, z); town.castShadow = town.receiveShadow = true; group.add(town);
  // cathedral with dome + bell tower, citadel keep
  const cath = new THREE.Group(); cath.position.set(x, y0, z);
  const nave = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 1.4), stone); nave.position.y = .8; cath.add(nave);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(.85, .9, .9, 16), stone); drum.position.set(.4, 2.0, 0); cath.add(drum);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.88, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#5d6f6a", roughness: .5, metalness: .4 })); dome.position.set(.4, 2.45, 0); cath.add(dome);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(.9, 4.2, .9), stone); tower.position.set(-1.6, 2.1, 0); cath.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(.66, 1.8, 4), new THREE.MeshStandardMaterial({ color: "#4b4f55", roughness: .6 })); spire.position.set(-1.6, 5.1, 0); spire.rotation.y = Math.PI / 4; cath.add(spire);
  cath.traverse(o => { o.castShadow = o.receiveShadow = true; }); group.add(cath);
  const keep = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 2.2), stone); keep.position.set(x + R * .45, y0 + 1.7, z - R * .2); keep.castShadow = keep.receiveShadow = true; group.add(keep);
  // flags on the bastion tips + keep
  const flags = [], torches = [], guns = [];
  for (let i = 0; i < bastions; i++) {
    const a = i / bastions * Math.PI * 2; const tx = x + Math.cos(a) * R * .9, tz = z - Math.sin(a) * R * .9;
    const f = makeFlag(world, "#9c1b17", { w: .9, h: .58, pole: 2.6 }); f.group.position.set(tx, y0 + wallH, tz); f.group.rotation.y = Math.PI * .1; group.add(f.group); flags.push(f);
    guns.push({ x: x + Math.cos(a) * R * .97, z: z - Math.sin(a) * R * .97, y: y0 + wallH + .25, yaw: -a });
  }
  const kf = makeFlag(world, "#9c1b17", { w: 1.3, h: .85, pole: 2.6 }); kf.group.position.set(x + R * .45, y0 + 3.4, z - R * .2); group.add(kf.group); flags.push(kf);
  // torch posts along the parapet (for night)
  for (let i = 0; i < outer.length; i++) { const p = outer[i], q = outer[(i + 1) % outer.length]; const L = p.distanceTo(q); const n = Math.max(1, Math.round(L / 2.4));
    for (let k = 0; k < n; k++) { const f = (k + .5) / n; torches.push(new THREE.Vector3(x + mix(p.x, q.x, f) * .985, y0 + wallH + .55, z - mix(p.y, q.y, f) * .985)); } }
  const wallPoint = (ang, h = .7) => new THREE.Vector3(x + Math.cos(ang) * R * .86, y0 + h, z - Math.sin(ang) * R * .86);
  return { group, flags, torches, guns, fireSpots, wallPoint, center: new THREE.Vector3(x, y0, z), R, wallH, y0, stone };
}

// ----------------------------------------------------------------------------------------------- field gun
export function createCannon(scene, { x, y, z, yaw = 0, scale = 1 }) {
  const bronze = new THREE.MeshStandardMaterial({ color: "#8a6a32", roughness: .38, metalness: .75 });
  const wood = new THREE.MeshStandardMaterial({ color: "#4a5a3a", roughness: .8 }); // olive-painted carriage
  const iron = new THREE.MeshStandardMaterial({ color: "#2a2a2a", roughness: .6, metalness: .5 });
  const g = new THREE.Group(), recoil = new THREE.Group(); g.add(recoil);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.11, .17, 2.2, 14), bronze); barrel.rotation.z = -Math.PI / 2 + .06; barrel.position.set(.45, 1.05, 0);
  const muzzle = new THREE.Mesh(new THREE.TorusGeometry(.12, .035, 6, 14), bronze); muzzle.rotation.y = Math.PI / 2; muzzle.position.set(1.55, 1.12, 0);
  const cas = new THREE.Mesh(new THREE.SphereGeometry(.17, 10, 8), bronze); cas.position.set(-.67, .99, 0);
  const cheekL = new THREE.Mesh(new THREE.BoxGeometry(1.5, .32, .09), wood); cheekL.position.set(-.1, .85, .22);
  const cheekR = cheekL.clone(); cheekR.position.z = -.22;
  const trail = new THREE.Mesh(new THREE.BoxGeometry(2.3, .16, .26), wood); trail.position.set(-1.35, .42, 0); trail.rotation.z = .3;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .9, 8), iron); axle.rotation.x = Math.PI / 2; axle.position.set(0, .7, 0);
  recoil.add(barrel, muzzle, cas, cheekL, cheekR, trail, axle);
  for (const s of [1, -1]) { const wh = new THREE.Group(); const rim = new THREE.Mesh(new THREE.TorusGeometry(.66, .05, 6, 28), wood); wh.add(rim);
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(.69, .025, 4, 28), iron); wh.add(tyre);
    for (let k = 0; k < 12; k++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(.018, .022, 1.3, 5), wood); sp.rotation.z = k / 12 * Math.PI; wh.add(sp); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .16, 10), iron); hub.rotation.x = Math.PI / 2; wh.add(hub);
    wh.position.set(0, .7, s * .48); recoil.add(wh); recoil.userData["wheel" + s] = wh; }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.scale.setScalar(S * scale); g.position.set(x, y, z); g.rotation.y = -yaw; scene.add(g);
  const muzzleWorld = () => { const v = new THREE.Vector3(1.75, 1.12, 0); recoil.localToWorld(v); return v; };
  return {
    group: g, muzzleWorld, yaw,
    // shots: film-time list; recoil jumps back on fire and is run forward by the crew over ~2.5 s
    update(t, shots) { let off = 0; for (const s of shots) { const a = t - s; if (a >= 0 && a < 3) off = Math.max(off, a < .08 ? a / .08 : Math.exp(-(a - .08) * 7) * .6 + .4 * (1 - smooth(.6, 3, a))); }
      recoil.position.x = -off * .55; const wrot = -recoil.position.x / .69; recoil.userData.wheel1.rotation.z = wrot; recoil.userData["wheel-1"].rotation.z = wrot; },
  };
}

// ----------------------------------------------------------------------------------------------- camp
export function createCamp(world, { x = 122, z = 66, rows = 5, cols = 9, seed = 12 } = {}) {
  const { scene, terrainH } = world; const r = rng(seed); const group = new THREE.Group(); scene.add(group);
  const canvasMat = new THREE.MeshStandardMaterial({ color: "#d8cfb8", roughness: .95, side: THREE.DoubleSide, emissive: new THREE.Color("#ff9a48"), emissiveIntensity: 0 });
  const tentGeo = new THREE.CylinderGeometry(.01, .62, .62, 3, 1, true); tentGeo.rotateZ(Math.PI / 2); tentGeo.rotateY(Math.PI / 2); // triangular prism lying along x
  const tentGeo2 = (() => { const shape = new THREE.Shape([new THREE.Vector2(-.36, 0), new THREE.Vector2(0, .44), new THREE.Vector2(.36, 0)]); const g = new THREE.ExtrudeGeometry(shape, { depth: .8, bevelEnabled: false }); g.translate(0, 0, -.4); return g; })();
  const spots = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const tx = x - 6 + j * 1.5 + (r() - .5) * .2, tz = z - 4 + i * 2.2 + (r() - .5) * .2; if (Math.hypot(tx - x, tz - (z + 4)) < 2.2) continue; spots.push([tx, tz, (r() - .5) * .1]); }
  const tents = new THREE.InstancedMesh(tentGeo2, canvasMat, spots.length); const m = new THREE.Object3D();
  spots.forEach(([tx, tz, rot], i) => { m.position.set(tx, terrainH(tx, tz) - .02, tz); m.rotation.set(0, rot, 0); m.scale.setScalar(1); m.updateMatrix(); tents.setMatrixAt(i, m.matrix); });
  tents.castShadow = tents.receiveShadow = true; group.add(tents);
  // command tent (marquee) with an open front facing -x
  const cx = x - 1, cz = z + 4, cy = terrainH(cx, cz);
  const marq = new THREE.Group(); marq.position.set(cx, cy, cz);
  const wallsMat = new THREE.MeshStandardMaterial({ color: "#e4dcc6", roughness: .95, side: THREE.DoubleSide, emissive: new THREE.Color("#ffae5a"), emissiveIntensity: 0 });
  const W = 2.0, D = 1.5, Hh = .62;
  for (const [px, pz, w, rot] of [[0, -D / 2, W, 0], [0, D / 2, W, 0], [W / 2, 0, D, Math.PI / 2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, Hh), wallsMat); p.position.set(px, Hh / 2, pz); p.rotation.y = rot; marq.add(p); }
  for (const s of [1, -1]) { const flap = new THREE.Mesh(new THREE.PlaneGeometry(.45, Hh), wallsMat); flap.position.set(-W / 2 - .1, Hh / 2, s * (D / 2 - .1)); flap.rotation.y = s * .9; marq.add(flap); }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(W, D) / 2 * 1.05, .55, 4, 1, true), wallsMat); roof.rotation.y = Math.PI / 4; roof.scale.set(W / Math.hypot(W, D) * 1.41, 1, D / Math.hypot(W, D) * 1.41); roof.position.y = Hh + .27; marq.add(roof);
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(.62, .03, .42), new THREE.MeshStandardMaterial({ color: "#4a2e1a", roughness: .5 })); tableTop.position.set(.1, .2, 0); marq.add(tableTop);
  for (const [lx, lz] of [[-.18, -.17], [.38, -.17], [-.18, .17], [.38, .17]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .2, 5), tableTop.material); leg.position.set(lx, .1, lz); marq.add(leg); }
  const mapTop = new THREE.Mesh(new THREE.PlaneGeometry(.58, .39), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: .9 })); mapTop.rotation.x = -Math.PI / 2; mapTop.position.set(.1, .217, 0); marq.add(mapTop);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), wallsMat); ceiling.rotation.x = Math.PI / 2; ceiling.position.y = Hh - .004; marq.add(ceiling);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(.007, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc070") })); lantern.position.set(.1, .5, 0); marq.add(lantern);
  const lampLight = new THREE.PointLight("#ffb060", 0, 4, 1.4); lampLight.position.copy(lantern.position); marq.add(lampLight);
  marq.traverse(o => { if (o.isMesh && o !== lantern) { o.castShadow = true; o.receiveShadow = true; } }); group.add(marq);
  // campfires between the rows
  const fires = []; for (let i = 0; i < 7; i++) { const fx = x - 5 + (i % 4) * 3.3 + (r() - .5) * .6, fz = z - 3 + Math.floor(i / 4) * 4.4 + 1.1 + (r() - .5) * .4; fires.push(new THREE.Vector3(fx, terrainH(fx, fz), fz)); }
  const logMat = new THREE.MeshStandardMaterial({ color: "#2a1c12", roughness: 1 });
  for (const f of fires) for (let k = 0; k < 4; k++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .22, 5), logMat); lg.rotation.set(Math.PI / 2 - .35, k * Math.PI / 2, 0); lg.position.set(f.x, f.y + .04, f.z); lg.castShadow = true; group.add(lg); }
  return { group, tents, canvasMat, wallsMat, marquee: marq, mapTop, lampLight, fires, tablePos: new THREE.Vector3(cx + .1, cy + .217, cz), commandPos: new THREE.Vector3(cx, cy, cz) };
}
