// TRAILER TWO - "THE WAR NEVER SLEEPS" (53 s). A CONCEPT / FUTURE VISION film, labelled on screen in every frame.
// Every scene here is invented and scripted for illustration: a fictional campaign map, a fictional siege, a scripted
// field battle, a camp and a night defence. Nothing is gameplay footage, replay data or a simulation result, and no
// feature shown is claimed to exist. See trailers/two/SHOTLIST.md and trailers/PROVENANCE.md.
import * as THREE from "three";
import { createWorld, looks, blendLook, clamp, mix, smooth, rng } from "../engine/world.js";
import { createArmy, palettes } from "../engine/army.js";
import { createFX } from "../engine/fx.js";
import { rel, applyCamera, handheld, ease, lerpV } from "../engine/camera.js";
import { drawCard, drawTag, drawFade } from "../engine/overlay.js";
import { campaignMapCanvas, createReliefMap, createTokens, createFortress, createCannon, createCamp } from "../engine/scenes.js";

export const DURATION = 53.0;
const K = 5; // concept clock: 5 ticks per film second (the engine's 0.2 s tick), so smoke, dust and gait run in real time
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------------------------------- the set
const MAP = { width: 200, height: 140 };
const FEATURES = [
  { kind: "road", x: 100, y: 40, rx: 100, ry: .55 },
  { kind: "woods", x: 30, y: 26, rx: 9, ry: 6 }, { kind: "woods", x: 142, y: 116, rx: 10, ry: 7 }, { kind: "woods", x: 36, y: 126, rx: 12, ry: 6 },
  { kind: "woods", x: 188, y: 96, rx: 7, ry: 9 }, { kind: "woods", x: 104, y: 12, rx: 12, ry: 5 }, { kind: "woods", x: 58, y: 60, rx: 6, ry: 4 },
];
const HILL = { x: 68, z: 112, h: 2.4, r2: 60 };
const FORT = { x: 160, z: 40, R: 13 };
const CAMP = { x: 122, z: 66 };
const PARK = [-300, -300];

const sides = {
  ...palettes,
  green: { coat: "#2c5a3c", facing: "#e0c870", trousers: "#e4e0d4", plume: "#1d3a26", saddle: "#244a30", flag: "#2f6b45", lace: "#e9e4d6" },
  purple: { coat: "#4b2e66", facing: "#d9c07a", trousers: "#e4e0d4", plume: "#e8e2d0", saddle: "#3a2350", flag: "#5a3478", lace: "#e9e4d6" },
  staff: { coat: "#1a2340", facing: "#c9a24c", trousers: "#e8e3d4", plume: "#f2efe6", saddle: "#1a2340", flag: "#1f3a8a", lace: "#d8b35a" },
};

export async function createFilm({ canvas, width, height, log }) {
  const world = createWorld({ width, height, canvas, map: MAP, features: FEATURES, seed: 11, grassCount: 230000,
    villages: [[-40, -30], [250, 160], [-50, 150], [240, -40], [120, 200], [40, -70]],
    terrainMod: (x, z, h) => h + HILL.h * Math.exp(-((x - HILL.x) ** 2 + (z - HILL.z) ** 2) / HILL.r2),
    grassAreas: [{ x0: 56, z0: 58, x1: 110, z1: 120 }, { x0: 122, z0: 24, x1: 150, z1: 58 }, { x0: 110, z0: 56, x1: 130, z1: 76 }],
    grassHoles: [{ x0: CAMP.x - 2.1, z0: CAMP.z + 3.22, x1: CAMP.x + .05, z1: CAMP.z + 4.78 }], hillFort: false });
  const { camera, terrainH, scene } = world;
  camera.near = .03; camera.updateProjectionMatrix();
  const R = rng(2024);

  // concept set pieces
  const fort = createFortress(world, { x: FORT.x, z: FORT.z, R: FORT.R });
  const camp = createCamp(world, { x: CAMP.x, z: CAMP.z });
  const relief = createReliefMap(world, { canvas: campaignMapCanvas({ width: 4096 }) });
  const tableMap = new THREE.MeshStandardMaterial({ map: relief.tex, roughness: .9 }); camp.mapTop.material = tableMap;
  const routes = [
    { nation: 0, path: [[.30, .36], [.36, .40], [.43, .45]], t0: .4, t1: 4.6 },
    { nation: 0, kind: "cav", path: [[.27, .43], [.33, .50], [.40, .52]], t0: .9, t1: 4.8 },
    { nation: 3, path: [[.75, .56], [.66, .50], [.58, .44], [.50, .45]], t0: .2, t1: 4.9 },
    { nation: 3, kind: "cav", path: [[.70, .63], [.62, .62], [.55, .58]], t0: .7, t1: 4.7 },
    { nation: 1, path: [[.20, .70], [.27, .64], [.34, .60]], t0: .3, t1: 4.4 },
    { nation: 4, path: [[.50, .80], [.45, .74], [.41, .70]], t0: .6, t1: 4.8 },
    { nation: 2, path: [[.62, .22], [.55, .24], [.49, .25]], t0: .5, t1: 4.5 },
    // dawn moves (sit at their start points earlier)
    { nation: 1, path: [[.34, .60], [.39, .53], [.43, .48]], t0: 44.8, t1: 47.6 },
    { nation: 2, path: [[.49, .25], [.50, .19], [.52, .13]], t0: 45.0, t1: 47.8 },
  ];
  const tokens = createTokens(relief, routes);

  // ------------------------------------------------------------------------------------------ scripted units
  // keys: [t (film s), x, z, facing|null (null = face along the path), { act, form, rout }]; extras carry forward
  const defs = [], events = [];
  const unit = (kind, side, alive, keys, tag) => { defs.push({ kind, side, alive, keys, tag }); return defs.length - 1; };
  const teleport = (keys, t, x, z, f, ex) => [...keys, [t, keys[keys.length - 1][1], keys[keys.length - 1][2], keys[keys.length - 1][3]], [t + .01, x, z, f, ex]];

  // field battle: Aurel (blue) holds x=84 facing east; Valdren (red) at x=97 facing west
  const blueFront = [], redFront = [], lineZ = i => 75.5 + i * 3.4;
  for (let i = 0; i < 8; i++) {
    const lb = 12 + (i * 7) % 10;
    blueFront.push(unit("line", "blue", t => 120 - lb * smooth(11, 31, t), [[0, 84, lineZ(i), 0]], "blue front"));
  }
  for (let i = 0; i < 8; i++) {
    const lr = 20 + (i * 5) % 12;
    if (i === 7) redFront.push(unit("line", "red", t => 120 - lr * smooth(11, 31, t) - 34 * smooth(18.1, 21, t),
      [[0, 97, lineZ(i), Math.PI], [20.6, 97.2, lineZ(i) + .1, Math.PI], [21.2, 98, lineZ(i) + .5, .2, { rout: true }], [27, 107, lineZ(i) + 4, .3]], "red front (routs)"));
    else redFront.push(unit("line", "red", t => 120 - lr * smooth(11, 31, t), [[0, 97, lineZ(i), Math.PI]], "red front"));
  }
  for (let i = 0; i < 4; i++) {
    unit(i === 1 || i === 2 ? "guard" : "line", "blue", 120, [[0, 79.5, 78.9 + i * 6.8, 0]], "blue second line");
    unit("line", "red", 120, [[0, 101.5, 78.9 + i * 6.8, Math.PI]], "red second line");
  }
  for (let i = 0; i < 2; i++) unit("heavy", "red", 60, [[0, 104.5, 69.5 + i * 2.9, Math.PI]], "red cavalry");
  // blue cuirassiers: charge the south flank of the red line
  const cavPath = [[0, 79, 110], [12, 79, 110], [14.2, 83, 109.5], [15.0, 85.6, 108.8, null, { act: "charging" }], [18.2, 97.0, 103.6, null, { act: "" }], [19.4, 98.2, 102.9], [22, 99.0, 102.4], [27, 105, 104.5]];
  const cav = [[-1.15, -2.55], [0, 0], [1.15, 2.55]].map(([ox, oz]) => unit("heavy", "blue", 60, cavPath.map(k => [k[0], k[1] + ox, k[2] + oz, k[3] ?? null, k[4]]), "blue cavalry"));
  // blue field battery (guns are scene objects; crews are figures)
  const batt = [64, 66.3, 68.6, 70.9].map(z => ({ x: 81.2, z, yaw: .45 }));
  for (const g of batt) unit("artillery", "blue", 12, [[0, g.x - .62, g.z + .42, g.yaw]], "battery crew");
  // siege battery before the (Valdren-held) fortress, removed once the city falls
  const siege = [37, 39.6, 42.2, 44.8].map(z => ({ x: 128.5, z, yaw: Math.atan2(41 - z, 147 - 128.5) }));
  for (const g of siege) unit("artillery", "blue", 12, teleport([[0, g.x - .7, g.z + .45, g.yaw]], 24, ...PARK, 0), "siege crew");
  // the general on the hill, an aide and the colour
  const GEN = { x: 68.6, z: 111.4, f: -.83 };
  const general = unit("line", "staff", 2, [[0, GEN.x, GEN.z, GEN.f, { act: "spyglass" }]], "general");
  unit("heavy", "staff", 3, [[0, GEN.x - 1.25, GEN.z + 1.0, GEN.f]], "aide");
  unit("line", "blue", 4, [[0, GEN.x - .9, GEN.z - .9, GEN.f]], "colour party");
  // war council around the map table in the command tent (allied commanders)
  const TB = { x: CAMP.x - 1 + .1, z: CAMP.z + 4 };
  const council = [
    unit("line", "blue", 2, teleport([[0, TB.x + .45, TB.z + .03, Math.PI, { act: "pointing" }]], 16, ...PARK, 0), "council: Aurel"),
    unit("line", "green", 2, teleport([[0, TB.x + .05, TB.z - .4, Math.PI / 2]], 16, ...PARK, 0), "council: Hesperia"),
    unit("line", "purple", 2, teleport([[0, TB.x + .08, TB.z + .43, -Math.PI / 2, { act: "pointing" }]], 16, ...PARK, 0), "council: Morvaine"),
    unit("guard", "blue", 2, teleport([[0, TB.x + .52, TB.z - .3, 2.5]], 16, ...PARK, 0), "council: Aurel guard"),
  ];
  // the AI general who takes the delegated orders at night
  const aiGeneral = unit("line", "staff", 2, [[0, ...PARK, 0], [24, ...PARK, 0], [24.01, TB.x + .45, TB.z + .02, Math.PI, { act: "pointing" }]], "AI general");
  // soldiers around the camp fires
  camp.fires.slice(0, 6).forEach((p, j) => { for (const s of [-1, 1]) { const a = j * 1.3 + s * .75; const x = p.x + Math.cos(a) * .42, z = p.z + Math.sin(a) * .42; unit("line", "blue", 2, [[0, x, z, Math.atan2(p.z - z, p.x - x)]], "camp"); } });
  // night: Valdren columns storm the captured fortress from the west; Aurel defenders on the covered way
  const atkZ = [31, 34.5, 38, 41.5, 45, 48.5];
  const attackers = atkZ.map((z, i) => {
    const d = (i % 2) * .5;
    return unit("line", "red", t => 72 - 18 * smooth(34.8, 38.6, t) - (i === 2 || i === 3 ? 8 * smooth(35, 37, t) : 0),
      [[0, ...PARK, 0], [24, ...PARK, 0], [24.01, 126 - d, z, 0, { form: "column" }], [33, 131.5 - d, z, 0], [35.2, 134 - d, z, 0], [37.6, 137.6 - d, z + (40 - z) * .08, 0, { act: "charging" }],
        [38.3, 137.8 - d, z + (40 - z) * .09, 0, { act: "" }], [38.8, 137.3 - d, z + (40 - z) * .09, Math.PI, { rout: true }], [42, 130 - d, z, Math.PI]], "night attackers");
  });
  const defenders = [36, 39.6, 43.2].map(z => unit("line", "blue", t => 100 - 10 * smooth(35, 39, t), teleport([[0, ...PARK, 0]], 24, 141.4, z, Math.PI), "fort defenders"));

  // ---- events (volleys, the charge, the rout)
  const blueTimes = i => { if (i === 4) return [11.2, 14.8, 18.45, 22.3, 26.0, 29.6]; const out = []; for (let t = 10.6 + (i * 1.37) % 3.4; t < 30.5; t += 3.4 + (i * .61) % .8) out.push(t); return out; };
  const redTimes = i => { if (i === 4) return [12.6, 16.1, 19.3, 23.0, 26.8]; const out = []; for (let t = 12.3 + (i * 1.11) % 3.4; t < 30.5; t += 3.3 + (i * .53) % .9) if (!(i === 7 && t > 20.4)) out.push(t); return out; };
  blueFront.forEach((id, i) => blueTimes(i).forEach(t => events.push({ type: "volley", tick: t * K, unit: id })));
  redFront.forEach((id, i) => redTimes(i).forEach(t => events.push({ type: "volley", tick: t * K, unit: id })));
  events.push({ type: "charge", tick: 15 * K, unit: cav[1] });
  events.push({ type: "charge_hit", tick: 18.15 * K, unit: cav[0], target: redFront[7] }, { type: "charge_hit", tick: 18.5 * K, unit: cav[1], target: redFront[7] });
  events.push({ type: "route", tick: 20.8 * K, unit: redFront[7] });
  [[35.0, 0], [35.5, 1], [36.0, 2], [37.2, 0], [37.7, 1], [38.2, 2], [39.4, 1]].forEach(([t, k]) => events.push({ type: "volley", tick: t * K, unit: defenders[k] }));
  attackers.forEach(id => events.push({ type: "route", tick: 38.8 * K, unit: id }));

  // ---- bake the concept track (same shape as an engine recording, but scripted and labelled concept)
  const T = Math.ceil(DURATION * K) + 2;
  for (const d of defs) { let ex = { act: "", form: "line", rout: false }; d.ks = d.keys.map(k => { ex = { ...ex, ...(k[4] ?? {}) }; return { t: k[0], x: k[1], z: k[2], f: k[3], ex }; });
    d.ks.forEach((k, i) => { if (k.f == null) { const a = d.ks[Math.min(i + 1, d.ks.length - 1)], b = i + 1 < d.ks.length ? k : d.ks[i - 1]; k.f = Math.atan2(a.z - b.z, a.x - b.x); } }); }
  const lerpA = (a, b, f) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * f; };
  const frames = [];
  for (let k = 0; k < T; k++) {
    const tt = k / K;
    frames.push({ tick: k, units: defs.map((d, id) => {
      const ks = d.ks; let i = 0; while (i < ks.length - 1 && ks[i + 1].t <= tt) i++;
      const a = ks[i], b = ks[Math.min(i + 1, ks.length - 1)]; const f = b.t > a.t ? clamp((tt - a.t) / (b.t - a.t), 0, 1) : 0;
      const alive = Math.max(0, Math.round(typeof d.alive === "function" ? d.alive(tt) : d.alive));
      return { id, side: d.side, kind: d.kind, x: mix(a.x, b.x, f), y: mix(a.z, b.z, f), facing: lerpA(a.f, b.f, f), alive, activity: a.ex.act, routing: a.ex.rout, formation: a.ex.form };
    }) });
  }
  const track = { concept: true, frames, events: events.sort((a, b) => a.tick - b.tick) };
  const army = createArmy(world, track, { seed: 17, sides });
  const fx = createFX(world, { seed: 13, maxSmoke: 26000, maxFlash: 2500 });
  fx.fromTrack(army, track, terrainH);
  log("units", defs.length, "figures", army.figs.length, "particles", fx.P.length);

  // ------------------------------------------------------------------------------------------ guns + manual fx
  const sfx = []; // manual sound events {t, type, x, z, ...}
  const mkGun = g => { const c = createCannon(scene, { x: g.x, y: g.y ?? terrainH(g.x, g.z), z: g.z, yaw: g.yaw }); c.group.updateMatrixWorld(true); return c; };
  const siegeGuns = siege.map(mkGun), fieldGuns = batt.map(mkGun);
  const bastion = [2, 3, 4].map(i => mkGun(fort.guns[i]));
  const fire = (gun, t, { scale = 1, label = "cannon" } = {}) => {
    const m = gun.muzzleWorld(), c = Math.cos(gun.yaw), s = Math.sin(gun.yaw), k0 = t * K;
    fx.flash(k0, m.x + c * .08, m.y, m.z + s * .08, { s: .62 * scale, hdr: 14, life: 1.1 });
    fx.flash(k0, m.x + c * .3, m.y, m.z + s * .3, { s: .38 * scale, hdr: 10, life: .7, c: "#ffd27a" });
    for (let k = 0; k < 22; k++) { const sp = 1.6 + R() * 3.2; fx.smokePuff(k0 + k * .08, m.x + c * .15, m.y + (R() - .5) * .06, m.z + s * .15,
      { vx: c * sp + (R() - .5) * .5, vz: s * sp + (R() - .5) * .5, vy: .05 + R() * .12, s0: .14, s1: (1.1 + R() * 1.3) * scale, a0: k < 6 ? .5 : .28, life: 110 + R() * 60, rise: .03, c: "#d4cdbf", drag: 1.3 }); }
    for (let k = 0; k < 8; k++) fx.dust(k0 + R() * 1.5, m.x - c * .4 + (R() - .5) * .5, terrainH(m.x, m.z) + .05, m.z - s * .4 + (R() - .5) * .5, { s1: .6 + R() * .5, a0: .25, life: 30 });
    sfx.push({ t, type: label, x: m.x, z: m.z });
  };
  const blast = (t, p, { size = 1, stone = false } = {}) => {
    const k0 = t * K;
    fx.flash(k0, p.x, p.y + .15, p.z, { s: .55 * size, hdr: 12, life: 1.4, c: "#ff9a3a" });
    for (let k = 0; k < 24; k++) { const a = R() * 6.28, sp = .6 + R() * 1.8;
      fx.smokePuff(k0 + R() * 1.2, p.x + (R() - .5) * .3, p.y + .1, p.z + (R() - .5) * .3, { vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: .5 + R() * 1.2, s0: .2, s1: (.9 + R() * 1.2) * size, a0: .42, life: 70 + R() * 50, c: stone ? "#9a9080" : "#6e6458", drag: 1.8, rise: .05 }); }
    for (let k = 0; k < 10; k++) fx.dust(k0 + R(), p.x + (R() - .5) * 1.2, terrainH(p.x, p.z) + .05, p.z + (R() - .5) * 1.2, { s1: .8 + R() * .6, a0: .35, life: 36, c: "#7a6a52" });
    sfx.push({ t, type: "impact", x: p.x, z: p.z, size });
  };
  // siege: the battery pounds the west bastion; balls land ~0.55 s later
  const siegeShots = [[5.45, 3], [6.05, 1], [6.7, 2], [7.35, 3], [8.1, 0]];
  const siegeFire = siege.map(() => []);
  siegeShots.forEach(([t, g]) => { fire(siegeGuns[g], t); siegeFire[g].push(t); blast(t + .55, fort.wallPoint(Math.PI + (R() - .5) * .5, .4 + R() * .9), { stone: true, size: 1.1 }); });
  // field battery: farthest gun first, the nearest last
  const fieldShots = [[20.3, 3], [20.75, 2], [21.2, 1], [21.62, 0], [24.6, 3], [25.3, 1], [27.6, 2], [28.4, 0]];
  const fieldFire = batt.map(() => []);
  fieldShots.forEach(([t, g]) => { fire(fieldGuns[g], t, { scale: 1.1 }); fieldFire[g].push(t); const tgt = army.center(redFront[1 + (g % 3)], t * K); blast(t + .9, V(tgt.x + 1.5 + R() * 2, tgt.y, tgt.z + (R() - .5) * 3), { size: .9 }); });
  // night: the bastion guns fire over the defenders into the columns
  const nightShots = [[35.15, 1], [35.95, 0], [36.65, 2], [37.5, 1], [38.35, 0], [39.25, 2]];
  const bastionFire = bastion.map(() => []);
  nightShots.forEach(([t, g]) => { fire(bastion[g], t, { scale: 1.1 }); bastionFire[g].push(t); const tgt = army.center(attackers[[1, 2, 3, 4, 2, 3][Math.floor(R() * 6)]], (t + .45) * K); blast(t + .45, V(tgt.x + (R() - .5) * 2, tgt.y, tgt.z + (R() - .5) * 2), { size: 1.2 }); });
  // the wall's musketry at night: parapet flashes on the west face
  const westTorches = fort.torches.filter(p => p.x < FORT.x - 4);
  for (let t = 34.6; t < 39.8; t += .11 + R() * .12) { const p = westTorches[Math.floor(R() * westTorches.length)]; const k0 = t * K;
    fx.flash(k0, p.x - .3, p.y - .1, p.z + (R() - .5) * .8, { s: .12, hdr: 6, life: .7 }); fx.smokePuff(k0, p.x - .35, p.y - .1, p.z, { vx: -.6, vz: 0, vy: .05, s0: .08, s1: .6 + R() * .5, a0: .2, life: 70, rise: .02, c: "#cfc8bb" });
    if (R() < .3) sfx.push({ t, type: "musket", x: p.x, z: p.z }); }
  // the burning city (daytime siege): flames and smoke columns from the old town
  const fires = [...fort.fireSpots, V(FORT.x - 4, fort.y0 + 1, FORT.z + 3), V(FORT.x + 3, fort.y0 + 1.1, FORT.z - 5)];
  for (const p of fires) {
    for (let j = 0; j < 3; j++) fx.fire(-200, p.x + (R() - .5) * .5, p.y + R() * .2, p.z + (R() - .5) * .5, { s: .45 + R() * .3, hdr: 5, life: 200 + 15 * K, c: j ? "#ff7a22" : "#ffb04a" });
    for (let k = -150; k < 15 * K; k += .4) fx.smokePuff(k, p.x + (R() - .5) * .6, p.y + .3, p.z + (R() - .5) * .6, { vx: (R() - .5) * .3, vz: (R() - .5) * .3, vy: .45 + R() * .3, s0: .4, s1: 1.7 + R() * 1.7, a0: .17, life: 120 + R() * 40, c: "#625a52", drag: .6, rise: .26 });
  }
  // torches on the walls and fires in the camp (night)
  for (const p of fort.torches) fx.fire(30 * K, p.x, p.y, p.z, { s: .09, hdr: 6, life: 11.8 * K, c: "#ff9440" });
  for (const p of camp.fires) { fx.fire(24 * K, p.x, p.y + .08, p.z, { s: .22, hdr: 5, c: "#ff8a2a" }); fx.fire(24 * K, p.x + .03, p.y + .14, p.z, { s: .14, hdr: 6, c: "#ffc060" }); }
  fx.P.sort((a, b) => a.t0 - b.t0);

  // moving torch glows carried by the night columns
  const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,240,200,1)"); gr.addColorStop(.25, "rgba(255,170,80,.8)"); gr.addColorStop(1, "rgba(255,120,40,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const torchBearers = attackers.flatMap(id => { const f = army.units[id].figs; return [f[0], f[Math.floor(f.length / 2)], f[f.length - 1]]; });
  const torchSprites = torchBearers.map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color("#ffb060").multiplyScalar(1.4), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.visible = false; scene.add(s); return s; });
  const lights = Array.from({ length: 6 }, () => { const l = new THREE.PointLight("#ff9a4a", 0, 7, 1.6); scene.add(l); return l; });

  // ------------------------------------------------------------------------------------------ looks over time
  const L = (base, o) => ({ ...base, ...o, grade: { ...base.grade, ...(o?.grade ?? {}) } });
  const golden = L(looks.golden, { sunAzim: 18, sunElev: 8 });
  const dusk = L(looks.dusk, { sunAzim: 16, sunElev: 1.2 });
  const night = L(looks.night, { sunAzim: 32, sunElev: 26, hemiI: .55, exposure: 1.2 });
  const dawn = L(looks.dawn, { sunAzim: 200, sunElev: 5 });
  const mapGold = L(looks.golden, { sunAzim: 205, sunElev: 11, sunI: 3.0, fogD: .002 });
  const mapDawn = L(looks.dawn, { sunAzim: 150, sunElev: 13, fogD: .002 });

  // ------------------------------------------------------------------------------------------ shots
  const C = (id, t) => army.center(id, t * K);
  const up = (v, h) => v.clone().setY(v.y + h);
  const mw = (u, v, lift) => relief.toWorld(u, v, lift);
  const TBW = camp.tablePos;
  const shots = [
    { name: "campaign map: the theatre of war", t0: 0, t1: 5.0, map: true, look: () => mapGold, shadow: [relief.origin.x, relief.origin.z, 30],
      cam: f => { const e = ease.inOut(f); return { pos: lerpV(mw(.17, .82, 3.4), mw(.30, .62, 1.9), e), look: lerpV(mw(.30, .62, .2), mw(.43, .47, .3), e), fov: 34, shake: .004, dof: .0016 }; } },
    { name: "siege battery fires on the fortress", t0: 5.0, t1: 8.6, look: () => L(golden, { sunAzim: 8, sunElev: 6 }), shadow: [134, 41, 16],
      cam: f => ({ pos: lerpV(V(126.2, .5, 46.9), V(126.8, .46, 46.5), f), look: lerpV(V(140, 1.3, 41.5), V(140, 1.15, 41.2), f), fov: 30, shake: .008 }) },
    { name: "aerial: the city burns", t0: 8.6, t1: 11.2, look: () => L(golden, { sunAzim: 8, sunElev: 7, exposure: 1.3 }), shadow: [FORT.x, FORT.z, 26],
      cam: f => { const a = mix(3.35, 3.85, f); return { pos: V(FORT.x + Math.cos(a) * 30, mix(15, 18, f), FORT.z + Math.sin(a) * 30), look: V(FORT.x + 2, 1.5, FORT.z), fov: 34, shake: .004 }; } },
    { name: "war council in the command tent", t0: 11.2, t1: 15.0, look: () => L(golden, { sunAzim: 192, sunElev: 6 }), shadow: [TBW.x, TBW.z, 4],
      cam: f => { const e = ease.out(f); return { pos: V(TBW.x - mix(.95, .7, e), TBW.y + mix(.17, .13, e), TBW.z + mix(.12, .06, e)), look: V(TBW.x + .35, TBW.y + .07, TBW.z), fov: 38, shake: .002 }; } },
    { name: "low with the charging cuirassiers", t0: 15.0, t1: 17.8, look: () => golden, shadow: [92, 104, 10],
      cam: (f, t) => { const c = C(cav[2], t), fc = -.43; return { pos: rel(c, fc, mix(1.7, .7, f), 2.4, .28, terrainH), look: up(rel(c, fc, mix(-.1, .3, f), .25, 0, terrainH), .32), fov: 34, shake: .02 }; } },
    { name: "through the line as it fires", t0: 17.8, t1: 20.0, look: () => golden, shadow: [86, lineZ(4), 10],
      cam: (f, t) => { const c = V(84, terrainH(84, lineZ(4)), lineZ(4)); return { pos: rel(c, 0, mix(-2.3, -2.0, f), mix(1.9, 1.6, f), .78, terrainH), look: up(rel(c, 0, 6, -2.2, 0, terrainH), .3), fov: 30, shake: .01 }; } },
    { name: "the battery fires down the line", t0: 20.0, t1: 22.2, look: () => golden, shadow: [81, 67.5, 8],
      cam: f => ({ pos: lerpV(V(79.6, .44, 61.1), V(80.2, .42, 61.0), f), look: V(81.9, .36, 70.5), fov: 32, shake: .012 }) },
    { name: "aerial reveal of the whole battle", t0: 22.2, t1: 26.0, look: () => L(golden, { exposure: 1.15 }), shadow: [90, 87, 34],
      cam: f => { const e = ease.inOut(f); return { pos: lerpV(V(78.5, 1.3, 62.5), V(65, 9.5, 59), e), look: lerpV(V(84, .6, 70), V(92, 0, 88), e), fov: 36, shake: .004 }; } },
    { name: "the general on the hill as night falls", t0: 26.0, t1: 30.0, shadow: [GEN.x, GEN.z, 6],
      look: t => { const a = smooth(26.3, 28.0, t), b = smooth(28.0, 29.8, t); return b > 0 ? blendLook(dusk, night, b) : blendLook(golden, dusk, a); },
      cam: f => { const g = V(GEN.x, terrainH(GEN.x, GEN.z), GEN.z); return { pos: rel(g, GEN.f, mix(-1.25, -.95, f), .42, .3, terrainH), look: up(rel(g, GEN.f, 6, -.75, 0, terrainH), .3), fov: 34, shake: .004 }; } },
    { name: "moonlit camp", t0: 30.0, t1: 32.3, look: () => night, shadow: [119, 67, 8], night: "camp",
      cam: f => ({ pos: lerpV(V(113.4, .62, 66.6), V(115.0, .52, 67.4), f), look: V(121, .3, 69.2), fov: 34, shake: .004 }) },
    { name: "the AI general takes the orders", t0: 32.3, t1: 34.5, look: () => night, shadow: [TBW.x, TBW.z, 4], night: "tent",
      cam: f => { const e = ease.out(f); return { pos: V(TBW.x - mix(.9, .74, e), TBW.y + mix(.15, .13, e), TBW.z + mix(.2, .13, e)), look: V(TBW.x + .4, TBW.y + .1, TBW.z), fov: 36, shake: .002 }; } },
    { name: "night assault on the walls", t0: 34.5, t1: 37.3, look: () => night, shadow: [138, 40, 10], night: "fort",
      cam: f => ({ pos: lerpV(V(131.8, .46, 43.3), V(133.5, .42, 42.7), f), look: lerpV(V(146, 1.6, 39.2), V(146, 1.45, 39.4), f), fov: 31, shake: .012 }) },
    { name: "the line holds", t0: 37.3, t1: 40.0, look: () => L(night, { exposure: 2.2, hemiI: 1.15 }), shadow: [140, 40, 12], night: "fort",
      cam: f => ({ pos: lerpV(V(149.6, 4.3, 45.8), V(149.1, 4.9, 43.8), f), look: lerpV(V(139.5, .2, 39), V(138.5, 0, 38.4), f), fov: 33, shake: .005 }) },
    { name: "dawn over the fortress", t0: 40.0, t1: 44.5, look: () => dawn, shadow: [146, 42, 22],
      cam: f => { const e = ease.inOut(f); return { pos: lerpV(V(136.4, .5, 45.4), V(132.5, 8.5, 52.5), e), look: lerpV(V(146, .8, 41.5), V(158, 1.5, 40), e), fov: 34, shake: .004 }; } },
    { name: "campaign map: the war goes on", t0: 44.5, t1: 53.0, map: true, look: () => mapDawn, shadow: [relief.origin.x, relief.origin.z, 30],
      cam: f => { const a = ease.out(clamp(f / .4, 0, 1)), b = smooth(.4, 1, f);
        const p1 = lerpV(mw(.44, .52, 1.9), mw(.46, .68, 24), a), l1 = lerpV(mw(.44, .46, .2), mw(.47, .51, 0), a);
        return { pos: lerpV(p1, mw(.48, .72, 31), b), look: lerpV(l1, mw(.49, .52, 0), b), fov: 34, shake: .003, dof: (1 - a) * .0014 }; } },
  ];
  const shotAt = t => shots.find(s => t >= s.t0 && t < s.t1) ?? shots[shots.length - 1];

  // ------------------------------------------------------------------------------------------ render
  let flagState = "";
  const flicker = (t, s) => .75 + .25 * Math.sin(t * 13.1 + s) * Math.sin(t * 7.7 + s * 2.3);
  function render(t, frameIndex) {
    const s = shotAt(t), f = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1), k = t * K;
    const lk = s.look(t);
    const want = t >= 24 ? "#1f3a8a" : "#9c1b17"; if (want !== flagState) { for (const fl of fort.flags) fl.recolor(want); flagState = want; }
    relief.group.visible = !!s.map; tokens.update(t); tokens.setVisible(!!s.map);
    if (s.map) tokens.items.forEach(it => { const { t0, t1 } = it.rt; const d = clamp((t - t0 + .4) / (t1 - t0), 0, 1); it.arrow.visible = d > 0; it.head.visible = d > .02; });
    army.setHidden(!!s.map); fx.visible = !s.map;
    if (!s.map) army.update(k, { tickRate: K });
    for (let g = 0; g < 4; g++) { siegeGuns[g].update(t, siegeFire[g]); siegeGuns[g].group.visible = t < 20 && !s.map; fieldGuns[g].update(t, fieldFire[g]); fieldGuns[g].group.visible = !s.map; }
    bastion.forEach((b, g) => b.update(t, bastionFire[g]));
    const cam = s.cam(f, t); const hh = handheld(t, cam.shake ?? 0, 7);
    const pos = s.map ? cam.pos.clone().add(V(hh.x, hh.y, hh.z)) : army.clearance(cam.pos.clone().add(V(hh.x, hh.y, hh.z)), k);
    applyCamera(camera, pos, cam.look, cam.fov, hh.roll * .2, s.map ? null : terrainH, .05);
    world.applyLook(lk, t);
    world.focusShadows(s.shadow[0], s.shadow[1], s.shadow[2]);
    // depth of field for the miniature map
    world.bokeh.enabled = !!cam.dof;
    if (cam.dof) { world.bokeh.uniforms.focus.value = camera.position.distanceTo(cam.look); world.bokeh.uniforms.aperture.value = cam.dof; world.bokeh.uniforms.maxblur.value = .009; }
    // practical lights
    relief.lamp.intensity = s.map ? 2.2 : 0;
    const nightT = smooth(28.5, 30, t) * (1 - smooth(39.8, 40.6, t));
    camp.lampLight.intensity = s.name.startsWith("war council") ? 1.4 : s.night === "tent" ? 1.5 : nightT * 1.6;
    camp.wallsMat.emissiveIntensity = nightT * .22; camp.canvasMat.emissiveIntensity = nightT * .05;
    for (const l of lights) l.intensity = 0;
    if (s.night === "camp" || s.night === "tent") {
      const near = camp.fires.map(p => [p, p.distanceToSquared(camera.position)]).sort((a, b) => a[1] - b[1]).slice(0, 5);
      near.forEach(([p, d], i) => { lights[i].position.set(p.x, p.y + .25, p.z); lights[i].color.set("#ff8a3a"); lights[i].distance = 6; lights[i].intensity = 2.4 * flicker(t, i * 3.1); });
    } else if (s.night === "fort") {
      const near = westTorches.map(p => [p, p.distanceToSquared(camera.position)]).sort((a, b) => a[1] - b[1]).slice(0, 3);
      near.forEach(([p], i) => { lights[i].position.set(p.x - .2, p.y + .1, p.z); lights[i].color.set("#ff9a4a"); lights[i].distance = 7; lights[i].intensity = 2.2 * flicker(t, i * 2.3); });
      // gun flashes light the walls and the ground
      let best = null; for (const [ts, g] of nightShots) { const a = t - ts; if (a >= 0 && a < .5 && (!best || a < best[0])) best = [a, g]; }
      if (best) { const m = bastion[best[1]].muzzleWorld(); lights[3].position.copy(m).add(V(-.6, .3, 0)); lights[3].color.set("#ffb060"); lights[3].distance = 18; lights[3].intensity = 35 * Math.exp(-best[0] * 9); }
      let bv = null; for (const e of track.events) { if (e.type !== "volley" || !defenders.includes(e.unit)) continue; const a = t - e.tick / K; if (a >= 0 && a < .35) bv = [a, e.unit]; }
      if (bv) { const c = C(bv[1], t); lights[4].position.set(c.x - .4, c.y + .5, c.z); lights[4].color.set("#ffc070"); lights[4].distance = 9; lights[4].intensity = 8 * Math.exp(-bv[0] * 10); }
    }
    // torches carried by the columns
    const torchOn = t > 30 && t < 41.5 && !s.map;
    torchBearers.forEach((fg, i) => { const sp = torchSprites[i]; sp.visible = torchOn && k < fg.death; if (!sp.visible) return; const p = army.figurePos(fg, k, {});
      sp.position.set(p.x - Math.sin(p.yaw) * .09 + Math.cos(p.yaw) * .04, terrainH(p.x, p.z) + .5 + Math.sin(t * 9 + i) * .006, p.z + Math.cos(p.yaw) * .09 + Math.sin(p.yaw) * .04); sp.scale.setScalar(.15 * flicker(t, i)); });
    fx.update(k, camera, { sunColor: lk.sun, sunIntensity: lk.sunI, sunDir: world.sunDir, sky: lk.hemiSky, skyI: lk.hemiI, fog: lk.fog, fogDensity: lk.fogD, smokeTint: s.night ? .6 : 1 });
    world.grade.uniforms.fade.value = 1 - smooth(0, .45, t) + smooth(52.3, 53, t);
    world.render(t, frameIndex);
  }

  // ------------------------------------------------------------------------------------------ typography
  const big = (text, size = 76) => ({ text, size, weight: 700 });
  const cards = [
    { t0: .6, t1: 4.75, y: .5, band: 1, lines: [big("WHAT IF THE WAR"), big("NEVER STOPPED?")] },
    { t0: 5.4, t1: 8.45, y: .5, band: .9, lines: [big("NATIONS RISE.", 96)] },
    { t0: 8.85, t1: 11.05, y: .5, band: .9, lines: [big("EMPIRES FALL.", 96)] },
    { t0: 11.6, t1: 14.8, y: .5, band: 1, lines: [big("COMMAND ALONGSIDE", 72), big("YOUR FRIENDS.", 72)] },
    { t0: 22.7, t1: 25.85, y: .5, band: 1, lines: [big("FIGHT FOR", 72), big("EVERY PROVINCE.", 72)] },
    { t0: 26.6, t1: 29.75, y: .5, band: 1, lines: [big("WHEN YOU LOG OFF\u2026", 80)] },
    { t0: 35.0, t1: 39.75, y: .5, band: 1, lines: [big("YOUR AI GENERALS", 74), big("HOLD THE LINE.", 74)] },
    { t0: 45.0, t1: 47.5, y: .5, band: 1, lines: [big("A WORLD THAT"), big("NEVER STOPS.")] },
    { t0: 48.2, t1: 52.7, y: .46, fadeIn: .9, band: .7, rule: 420, lines: [
      { text: "ECHELON", size: 140, weight: 700, spacing: .3 },
      { text: "THE WAR NEVER SLEEPS", size: 54, weight: 600, spacing: .2, color: "#e7c472", gap: 10 },
      { text: "A FUTURE VISION", size: 44, weight: 600, font: "Source Sans 3", spacing: .26, color: "#efe2c4", gap: 22 },
      { text: "playechelon.org", size: 50, weight: 600, font: "Source Sans 3", spacing: .12, color: "#f2e6c8", gap: 6 },
      { text: "Follow the Development", size: 40, weight: 500, font: "Source Sans 3", spacing: .1, color: "#d9c9a2" }] },
  ];
  // mobile legibility (same rule as Trailer One, verifier #71.2): the concept label and all body text >= 32-40 px at 1080p
  const tags = [{ t0: .15, t1: 52.85, text: "CONCEPT \u00b7 FUTURE VISION \u2014 NOT GAMEPLAY", size: 32, spacing: .08, top: true, align: "right", box: true }];
  const panels = [
    { t0: 32.55, t1: 34.45, x: .05, y: .64, w: .5, title: "DELEGATED ORDERS", lines: ["TO: AI GENERAL \u00b7 II CORPS", "HOLD THE FORTRESS OF LORACH UNTIL DAWN", "STANCE: DEFENSIVE \u00b7 RESERVES AT THE BREACH"] },
    { t0: 40.7, t1: 44.35, x: .45, y: .6, w: .51, title: "DISPATCH \u00b7 DAWN", lines: ["Lorach held through the night \u2014 AI General, II Corps", "Hesperian allies cross the river at Saint-Ives", "Ostmark sues for peace at Halvik"], foot: "CONCEPT EVENTS \u00b7 ILLUSTRATIVE" },
  ];
  function drawPanel(ctx, W, H, t, p) {
    if (t < p.t0 || t > p.t1) return; const sc = H / 1080; const a = smooth(p.t0, p.t0 + .35, t) * (1 - smooth(p.t1 - .3, p.t1, t));
    const LH = 52, x = p.x * W, w = p.w * W, h = (96 + p.lines.length * LH + (p.foot ? 52 : 10)) * sc, y = p.y * H - h / 2 + (1 - smooth(p.t0, p.t0 + .5, t)) * 12 * sc;
    ctx.save(); ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, "rgba(26,20,14,.8)"); g.addColorStop(1, "rgba(14,10,8,.85)"); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "rgba(214,178,98,.9)"; ctx.lineWidth = 2 * sc; ctx.strokeRect(x + 6 * sc, y + 6 * sc, w - 12 * sc, h - 12 * sc);
    ctx.fillStyle = "#e7c472"; ctx.font = `700 ${40 * sc}px "Cinzel"`; ctx.letterSpacing = `${5 * sc}px`; ctx.fillText(p.title, x + 30 * sc, y + 62 * sc);
    ctx.font = `600 ${36 * sc}px "Source Sans 3"`; ctx.letterSpacing = `${1 * sc}px`;
    p.lines.forEach((ln, i) => { const la = smooth(p.t0 + .25 + i * .35, p.t0 + .55 + i * .35, t); ctx.globalAlpha = a * la; ctx.fillStyle = "#f2e8cf"; ctx.fillText(ln, x + 30 * sc, y + (116 + i * LH) * sc); });
    if (p.foot) { ctx.globalAlpha = a * .85; ctx.fillStyle = "#d8c592"; ctx.font = `600 ${30 * sc}px "Source Sans 3"`; ctx.letterSpacing = `${3 * sc}px`; ctx.fillText(p.foot, x + 30 * sc, y + h - 26 * sc); }
    ctx.restore();
  }
  function overlay(ctx, t, W, H) {
    drawFade(ctx, W, H, .58 * smooth(47.6, 48.8, t), "#07090c");
    for (const c of cards) drawCard(ctx, W, H, t, c);
    for (const p of panels) drawPanel(ctx, W, H, t, p);
    for (const g of tags) drawTag(ctx, W, H, t, g);
  }

  // ------------------------------------------------------------------------------------------ sound timeline
  function timeline() {
    const ev = []; const v = new THREE.Vector3();
    const place = (t, x, z, y) => { const s = shotAt(t); const f = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1); const cam = s.cam(f, t);
      applyCamera(camera, cam.pos.clone(), cam.look, cam.fov, 0, s.map ? null : terrainH); camera.updateMatrixWorld();
      if (x == null || s.map) return { shot: s.name, pan: 0, dist: 99, onScreen: false };
      v.set(x, y ?? terrainH(x, z) + .3, z); const dist = v.distanceTo(camera.position); v.project(camera);
      return { shot: s.name, pan: +clamp(v.x, -1, 1).toFixed(2), dist: +dist.toFixed(1), onScreen: Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && v.z < 1 }; };
    for (const a of fx.audio) { const t = a.tick / K; if (t < 0 || t > DURATION) continue; const end = a.end != null ? +(a.end / K).toFixed(3) : undefined;
      ev.push({ t: +t.toFixed(3), end, type: a.type, ...place(t, a.x, a.z), n: a.n, side: a.side }); }
    for (const a of sfx) ev.push({ t: +a.t.toFixed(3), type: a.type, size: a.size, ...place(a.t, a.x, a.z) });
    return { duration: DURATION, concept: true, cuts: shots.map(s => ({ t0: s.t0, t1: s.t1, name: s.name })),
      cards: cards.map(c => ({ t0: c.t0, t1: c.t1, text: c.lines.map(l => l.text).join(" | ") })), events: ev.sort((a, b) => a.t - b.t) };
  }
  return { renderer: world.renderer, duration: DURATION, render, overlay, timeline };
}
