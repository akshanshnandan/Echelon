// TRAILER ONE - "THE BATTLE OF INTELLIGENCE" (26.6 s). Every battlefield frame is a genuine, digest-verified replay
// reproduced by the unchanged engine (trailers/tools/extract-replay.mjs):
//   pilot-53001.json            PPO pilot (Blue) vs handcrafted Balanced, held-out seed 53001, Crossroads -> Blue lost, Army broken t573
//   material-100k-81001.json    candidate-action policy, 100k checkpoint (Blue) vs a handcrafted general, held-out seed 81001 -> Blue won t393
// The director only chooses which tick to show, from where, and how fast. Figures are representative (one figure ~2-3 men).
// v2 edit (verifier #71): motion in frame 1, shorter pivot, more combat, qualifier on its own beat, 2.6 s end card.
// v4 (#175/#177): headline is 62/64 DISTINCT games (seeds 81001 and 81003 replay identically on fixed Crossroads, so
// the original 70/72 double-counts); #119 polish on three cameras + qualifier size. Shot timing/ticks unchanged -> audio sync kept.
import * as THREE from "three";
import { createWorld, looks, clamp, mix, smooth } from "../engine/world.js";
import { createArmy } from "../engine/army.js";
import { createFX } from "../engine/fx.js";
import { rel, applyCamera, handheld, ease, lerpV } from "../engine/camera.js";
import { drawCard, drawTag, drawFade } from "../engine/overlay.js";

export const DURATION = 26.6;
export const SYNC = { hit: 0, defeat: 2.4, pivot: 6.6, battle: 10.0, resolve: 21.4, end: 26.1 };

export async function createFilm({ canvas, width, height, data, log }) {
  const tracks = { pilot: await data("pilot-53001.json"), win: await data("material-100k-81001.json") };
  const map = tracks.win.map;
  const world = createWorld({ width, height, canvas, map, features: map.features, seed: 7 });
  const { camera, terrainH } = world;
  camera.near = .03; camera.updateProjectionMatrix();
  const armies = {}, fxs = {};
  for (const [k, tr] of Object.entries(tracks)) {
    armies[k] = createArmy(world, tr, { seed: k === "pilot" ? 21 : 11 });
    fxs[k] = createFX(world, { seed: k === "pilot" ? 3 : 9 }); fxs[k].fromTrack(armies[k], tr, terrainH);
  }
  log("fx particles", fxs.pilot.P.length, fxs.win.P.length);
  // lifted for phone screens (verifier #71.5): brighter exposure, more sky fill to separate units from the ground
  const look = { ...looks.golden, sunAzim: 18, sunElev: 10, exposure: 1.12, hemiI: 1.08,
    grade: { ...looks.golden.grade, contrast: 1.08, lift: [.045, .038, .05], vignette: .45 } };
  world.applyLook(look, 0);

  // ---- learned general's accepted orders (from the recording's command list), drawn as gold ground arcs in shot 4
  const orderGroup = new THREE.Group(); world.scene.add(orderGroup);
  const orderMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffcf73").multiplyScalar(2.2), transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const ringGeo = new THREE.RingGeometry(.55, .68, 48); ringGeo.rotateX(-Math.PI / 2);
  const orders = [];
  for (const c of tracks.win.commands) {
    if (c.side !== "blue" || c.action.type !== "order" || !c.action.point || c.tick > 112) continue;
    for (const id of c.action.ids) {
      const a = armies.win.center(id, c.tick), p = c.action.point, b = new THREE.Vector3(p.x, terrainH(p.x, p.y), p.y);
      const mid = lerpV(a, b, .5); mid.y += a.distanceTo(b) * .12 + .3;
      const curve = new THREE.QuadraticBezierCurve3(a.clone().setY(a.y + .15), mid, b.clone().setY(b.y + .12));
      const geo = new THREE.TubeGeometry(curve, 80, .045, 5, false);
      const mesh = new THREE.Mesh(geo, orderMat.clone()); mesh.frustumCulled = false; orderGroup.add(mesh);
      const ring = new THREE.Mesh(ringGeo, orderMat.clone()); ring.position.copy(b).setY(b.y + .06); orderGroup.add(ring);
      orders.push({ tick: c.tick, mesh, ring, count: geo.index.count });
    }
  }
  log("orders shown", orders.length);

  const U = k => armies[k].units;
  const fac = (k, id, t) => { const u = U(k)[id]; const i = clamp(Math.floor(t), 0, u.f.length - 1); return u.f[i]; };
  const C = (k, id, t) => armies[k].center(id, t);
  const up = (v, h) => v.clone().setY(v.y + h);

  // ---- shot list (film seconds -> replay ticks); see trailers/one/SHOTLIST.md
  const shots = [
    { name: "pilot cavalry strikes the lone line", t0: 0, t1: 2.4, track: "pilot", k0: 149, k1: 154, shadow: 9, lk: { exposure: 1.22 },
      // low off the southern end of the blue line, looking ENE along it: red cuirassiers already at the gallop in frame 1
      cam: f => { const e = ease.out(f); return { pos: new THREE.Vector3(mix(43.9, 44.4, e), mix(.4, .36, e), mix(33.6, 33.3, e)), look: new THREE.Vector3(mix(49.9, 49.4, e), .32, mix(30.7, 30.4, e)), fov: 30, shake: .014 }; } },
    { name: "pilot line breaks", t0: 2.4, t1: 4.6, track: "pilot", k0: 203, k1: 216, shadow: 10, lk: { exposure: 1.22 },
      // behind the blue line, facing the enemy: the line dissolves and runs back past the lens
      cam: f => ({ pos: new THREE.Vector3(mix(43.4, 42.7, f), mix(.5, .46, f), mix(28.2, 28.5, f)), look: new THREE.Vector3(mix(48.6, 48.0, f), .34, mix(29.9, 29.8, f)), fov: 31, shake: .01 }) },
    { name: "pilot rout, red cavalry pursues", t0: 4.6, t1: 6.6, track: "pilot", k0: 216, k1: 236, shadow: 12, lk: { exposure: 1.22 },
      // ahead of the fleeing blue line, low, looking back east at it and the red horse coming through
      cam: (f, k) => { const c0 = C("pilot", 0, k);
        return { pos: new THREE.Vector3(c0.x - mix(3.6, 3.1, f), terrainH(c0.x - 3.4, c0.z) + .5, c0.z - mix(1.7, 1.5, f)), look: new THREE.Vector3(c0.x + 1.6, terrainH(c0.x, c0.z) + .38, c0.z + .5), fov: 32, shake: .014 }; } },
    { name: "the learned general's orders", t0: 6.6, t1: 10.0, track: "win", k0: 0, k1: 106, shadow: 40, orders: true, lk: { exposure: 1.2 },
      cam: f => { const e = ease.inOut(f); return { pos: new THREE.Vector3(mix(6, 23, e), mix(8.2, 5.4, e), mix(41, 38.5, e)), look: new THREE.Vector3(mix(34, 47, e), 0, mix(31, 31, e)), fov: 32, shake: .004 }; } },
    { name: "archers loose", t0: 10.0, t1: 11.6, track: "win", k0: 106, k1: 114, shadow: 10,
      cam: (f, k) => { const c2 = C("win", 2, k), f2 = fac("win", 2, 108);
        return { pos: rel(c2, f2, mix(-2.6, -2.2, f), mix(2.6, 2.4, f), .55, terrainH), look: up(rel(c2, f2, 6, -.6, 0, terrainH), mix(.5, .95, f)), fov: 32, shake: .012 }; } },
    { name: "the volley", t0: 11.6, t1: 13.4, track: "win", k0: 134.5, k1: 141, shadow: 8,
      cam: (f, k) => { const c0 = C("win", 0, k), f0 = fac("win", 0, 137);
        return { pos: rel(c0, f0, mix(.6, .72, f), mix(-3.6, -3.3, f), .3, terrainH), look: up(rel(c0, f0, 1.1, .7, 0, terrainH), .24), fov: 30, shake: .01 }; } },
    { name: "blue cavalry charges", t0: 13.4, t1: 15.8, track: "win", k0: 155, k1: 164.5, shadow: 10,
      // riding with the blue horse from behind its flank, the red cavalry ahead of them
      cam: (f, k) => { const c3 = C("win", 3, k), f3 = fac("win", 3, 158);
        // v4 (verifier #119): swung further onto the flank so the horses read in three-quarter, not as blocky rumps
        return { pos: rel(c3, f3, mix(-1.3, -.7, f), 2.5, .55, terrainH), look: up(rel(c3, f3, 2.4, -.4, 0, terrainH), .34), fov: 34, shake: .022 }; } },
    // v4 (verifier #119): a higher sun for the overhead only, so long tree/hill shadows don't band the frame
    { name: "the enemy wing breaks (overhead)", t0: 15.8, t1: 17.4, track: "win", k0: 194, k1: 226, shadow: 18, lk: { exposure: 1.14, sunElev: 42 },
      cam: f => { const c = new THREE.Vector3(mix(56, 57.4, f), 0, 31.5); const a = mix(-.5, -.3, f);
        return { pos: new THREE.Vector3(c.x + Math.cos(a) * 4.5, 10.5, c.z + Math.sin(a) * 4.5 + 4.5), look: c, fov: 34, shake: .003 }; } },
    { name: "blue cavalry routs the red horse", t0: 17.4, t1: 19.4, track: "win", k0: 228, k1: 244, shadow: 10, lk: { exposure: 1.25 },
      // low tracking shot on the far flank of the second blue charge
      cam: (f, k) => { const c3 = C("win", 3, k), f3 = fac("win", 3, 230);
        return { pos: rel(c3, f3, mix(-1.2, .3, f), 3.6, .7, terrainH), look: up(rel(c3, f3, 2.2, -.2, 0, terrainH), .3), fov: 30, shake: .018 }; } },
    { name: "the enemy line routs", t0: 19.4, t1: 21.4, track: "win", k0: 374, k1: 393, shadow: 12,
      cam: (f, k) => { const c0 = C("win", 0, 380), f0 = fac("win", 0, 380);
        // v4 (verifier #119): off the end of the blue line instead of behind it, so the card sits over faces and muskets
        return { pos: rel(c0, f0, mix(-.7, -.3, f), mix(-3.5, -3.1, f), .5, terrainH), look: up(lerpV(rel(c0, f0, 1, 0, 0, terrainH), C("win", 4, Math.min(k, 386)), .45), .3), fov: 30, shake: .008 }; } },
    { name: "the field is held", t0: 21.4, t1: 24.0, track: "win", k0: 393, k1: 410, shadow: 22, lk: { exposure: 1.2 },
      // crane up and back over the victorious blue line
      cam: f => { const c0 = C("win", 0, 393), f0 = fac("win", 0, 393); const e = ease.inOut(f);
        return { pos: rel(c0, f0, mix(-3.0, -6.5, e), mix(-1.4, -2.6, e), mix(1.1, 4.6, e), terrainH), look: up(rel(c0, f0, mix(3, 5, e), 0, 0, terrainH), .2), fov: 34, shake: .004 }; } },
    { name: "end title", t0: 24.0, t1: 26.6, track: "win", k0: 410, k1: 424, shadow: 40, lk: { exposure: 1.15 },
      cam: f => { const e = ease.out(f); return { pos: new THREE.Vector3(mix(42, 36, e), mix(9, 15, e), mix(45, 54, e)), look: new THREE.Vector3(55.5, 0, mix(29.5, 30, e)), fov: 34, shake: .003 }; } },
  ];
  const shotAt = t => shots.find(s => t >= s.t0 && t < s.t1) ?? shots[shots.length - 1];
  const tickOf = (s, t) => mix(s.k0, s.k1, clamp((t - s.t0) / (s.t1 - s.t0), 0, 1));

  function render(t, frameIndex) {
    const s = shotAt(t), f = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1), k = tickOf(s, t);
    const tickRate = (s.k1 - s.k0) / (s.t1 - s.t0);
    for (const [name, army] of Object.entries(armies)) {
      const on = name === s.track; army.setHidden(!on); fxs[name].visible = on;
      if (on) army.update(k, { tickRate });
    }
    const cam = s.cam(f, k); const hh = handheld(t, cam.shake ?? 0, 3);
    const pos = armies[s.track].clearance(cam.pos.clone().add(new THREE.Vector3(hh.x, hh.y, hh.z)), k);
    applyCamera(camera, pos, cam.look, cam.fov, hh.roll * .2, terrainH, .05);
    // look first: focusShadows aims the sun from world.sunDir, so a per-shot sun angle must be set before it (v4 fix)
    world.applyLook(s.lk ? { ...look, ...s.lk } : look, t);
    world.focusShadows(cam.look.x, cam.look.z, s.shadow ?? 25);
    const lk = s.lk ? { ...look, ...s.lk } : look;
    fxs[s.track].update(k, camera, { sunColor: lk.sun, sunIntensity: lk.sunI, sunDir: world.sunDir, sky: lk.hemiSky, skyI: lk.hemiI, fog: lk.fog, fogDensity: lk.fogD });
    orderGroup.visible = !!s.orders;
    if (s.orders) for (const o of orders) {
      const age = k - o.tick, grow = clamp(age / 9, 0, 1), fade = 1 - smooth(55, 80, age);
      o.mesh.visible = o.ring.visible = age >= 0 && fade > 0;
      o.mesh.geometry.setDrawRange(0, Math.floor(o.count * ease.out(grow) / 3) * 3);
      o.mesh.material.opacity = .85 * fade; o.ring.material.opacity = .9 * fade * smooth(.7, 1, grow); o.ring.scale.setScalar(.6 + .4 * ease.out(grow));
    }
    world.grade.uniforms.fade.value = 1 - smooth(0, .1, t) + smooth(DURATION - .45, DURATION, t);
    world.render(t, frameIndex);
  }

  // mobile legibility (verifier #71.2): a 1920-wide frame shows at ~0.2x in an X feed, so body text is >= 40 px
  const cards = [
    { t0: .15, t1: 3.3, y: .5, band: 1, fadeIn: .3, lines: [{ text: "MY FIRST RTS AI", size: 84, weight: 700 }, { text: "LOST EVERY BATTLE.", size: 84, weight: 700 }] },
    { t0: 3.6, t1: 6.45, y: .5, band: 1, rule: 320, lines: [{ text: "0 WINS / 64 MATCHES", size: 104, weight: 700, color: "#e7c472" }] },
    { t0: 6.85, t1: 9.9, y: .2, band: 1.1, lines: [{ text: "A DIFFERENT APPROACH", size: 76, weight: 700 }, { text: "TO DECISIONS.", size: 76, weight: 700 },
      { text: "gold arcs = orders the AI general actually issued", size: 40, weight: 600, font: "Source Sans 3", spacing: .03, color: "#ffd98a", gap: 6 }] },
    { t0: 17.55, t1: 21.25, y: .3, band: 1.2, rule: 360, lines: [{ text: "62 WINS / 64", size: 116, weight: 700, color: "#e7c472" }, { text: "DISTINCT HELD-OUT GAMES", size: 56, weight: 600, gap: 8 }] },
    { t0: 21.5, t1: 23.9, y: .5, band: 1.2, lines: [{ text: "VS. FOUR HANDCRAFTED", size: 70, weight: 700 }, { text: "AI GENERALS", size: 70, weight: 700, gap: 10 },
      { text: "The action setup and evaluation also changed.", size: 52, weight: 600, font: "Source Sans 3", spacing: .02, color: "#efe2c4" }] },
    { t0: 24.1, t1: 26.5, y: .47, fadeIn: .5, fadeOut: .3, band: .8, rule: 380, lines: [{ text: "ECHELON", size: 156, weight: 700, spacing: .32 }, { text: "playechelon.org", size: 50, weight: 600, font: "Source Sans 3", spacing: .12, gap: 26, color: "#f1e2bb" }] },
  ];
  const tags = [
    { t0: .1, t1: 6.55, text: "REAL REPLAY · FIRST AI GENERAL (BLUE) · HELD-OUT SEED 53001 · DEFEAT", size: 30, spacing: .06 },
    { t0: 6.65, t1: 23.95, text: "REAL REPLAY · 100K CHECKPOINT (BLUE) vs HANDCRAFTED AI · HELD-OUT SEED 81001 · WIN", size: 30, spacing: .06 },
    { t0: .1, t1: 23.95, text: "BLUE = THE LEARNED AI GENERAL", size: 32, spacing: .08, top: true, box: true, color: "#bcd4ff" },
  ];
  function overlay(ctx, t, W, H) {
    for (const c of cards) drawCard(ctx, W, H, t, c);
    for (const g of tags) drawTag(ctx, W, H, t, g);
    // hard cut dip at the pivot into the new approach
    drawFade(ctx, W, H, 1 - smooth(0, .15, Math.abs(t - SYNC.pivot)), "#000");
  }

  // timeline for the sound designer: cuts, cards and every recorded combat event shown on screen, in film time
  function timeline() {
    const ev = [];
    const v = new THREE.Vector3();
    for (const s of shots) {
      for (const a of fxs[s.track].audio) {
        // sustained sounds (hooves) already running when the shot opens are carried in from the cut
        const tk = a.tick < s.k0 && a.end != null && a.end > s.k0 ? s.k0 : a.tick; if (tk < s.k0 || tk > s.k1) continue;
        const ft = s.t0 + (tk - s.k0) / (s.k1 - s.k0) * (s.t1 - s.t0);
        const f = (ft - s.t0) / (s.t1 - s.t0); const cam = s.cam(f, tk); applyCamera(camera, cam.pos.clone(), cam.look, cam.fov, 0, terrainH);
        camera.updateMatrixWorld(); let pan = 0, dist = 0, onScreen = false;
        if (a.x != null) { v.set(a.x, terrainH(a.x, a.z) + .3, a.z); dist = v.distanceTo(camera.position); v.project(camera); pan = clamp(v.x, -1, 1); onScreen = Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && v.z < 1; }
        const end = a.end != null ? s.t0 + (Math.min(a.end, s.k1) - s.k0) / (s.k1 - s.k0) * (s.t1 - s.t0) : undefined;
        ev.push({ t: +ft.toFixed(3), end: end && +end.toFixed(3), type: a.type, shot: s.name, track: s.track, tick: +tk.toFixed(2), pan: +pan.toFixed(2), dist: +dist.toFixed(1), onScreen, n: a.n, side: a.side });
      }
    }
    return { duration: DURATION, sync: SYNC, cuts: shots.map(s => ({ t0: s.t0, t1: s.t1, name: s.name, track: s.track, ticks: [s.k0, s.k1], ticksPerSecond: +((s.k1 - s.k0) / (s.t1 - s.t0)).toFixed(2) })),
      cards: cards.map(c => ({ t0: c.t0, t1: c.t1, text: c.lines.map(l => l.text).join(" | ") })), events: ev.sort((a, b) => a.t - b.t) };
  }
  return { renderer: world.renderer, duration: DURATION, render, overlay, timeline };
}
