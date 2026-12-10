// Event-driven battlefield effects for trailer footage: black-powder smoke banks, muzzle flashes, arrow flights,
// dust from cavalry and running troops, contact dust. Particles are spawned only from recorded (or labelled scripted)
// events and from recorded unit movement; every particle is an analytic function of time, so any frame can be rendered
// in any order with identical results.
import * as THREE from "three";
import { rng, clamp, mix, smooth } from "./world.js";

// value-noise fbm for wispy smoke edges (deterministic)
function makeNoise(seed) {
  const r = rng(seed), N = 256, perm = new Uint8Array(N * 2), val = new Float32Array(N);
  for (let i = 0; i < N; i++) { perm[i] = i; val[i] = r(); }
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < N; i++) perm[N + i] = perm[i];
  const h = (x, y) => val[perm[(x & 255) + perm[y & 255]]];
  const n2 = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return mix(mix(h(xi, yi), h(xi + 1, yi), u), mix(h(xi, yi + 1), h(xi + 1, yi + 1), u), v); };
  return (x, y) => { let s = 0, a = .5, f = 1; for (let o = 0; o < 5; o++) { s += a * n2(x * f, y * f); f *= 2.03; a *= .5; } return s / .97; };
}

// detailed, eroded smoke puffs: many small soft blobs + fbm erosion so edges break up into wisps instead of reading as ovals
function smokeAtlas() {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); const r = rng(77);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * 256 + 128, oy = Math.floor(v / 2) * 256 + 128;
    // a few lobes per cell give an irregular silhouette
    const lobes = []; for (let l = 0; l < 4; l++) { const a = r() * Math.PI * 2, d = 18 + r() * 34; lobes.push([ox + Math.cos(a) * d, oy + Math.sin(a) * d * .8, 26 + r() * 22]); }
    lobes.push([ox, oy, 46]);
    for (let i = 0; i < 260; i++) {
      const L = lobes[Math.floor(r() * lobes.length)]; const a = r() * Math.PI * 2, d = Math.pow(r(), .8) * L[2];
      const x = L[0] + Math.cos(a) * d, y = L[1] + Math.sin(a) * d, rad = 6 + r() * 20;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad); const al = .035 + r() * .06;
      grd.addColorStop(0, `rgba(255,255,255,${al})`); grd.addColorStop(.5, `rgba(255,255,255,${al * .55})`); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  const nz = makeNoise(91);
  const img = g.getImageData(0, 0, 512, 512), d = img.data;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const lx = (x % 256) / 256 - .5, ly = (y % 256) / 256 - .5; const rr = Math.hypot(lx, ly) * 2.05; const f = clamp(1 - rr, 0, 1);
    const n = nz(x / 34, y / 34), n2 = nz(x / 11 + 40, y / 11 + 17);
    const erode = smooth(.28, .72, n * .8 + n2 * .2 + (1 - rr) * .35);
    d[(y * 512 + x) * 4 + 3] *= Math.min(1, f * 2.4) * erode * (.75 + .5 * n2);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}

function puffAtlas() {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); const r = rng(42);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * 256 + 128, oy = Math.floor(v / 2) * 256 + 128;
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), .7) * 62, rad = 22 + r() * 46;
      const x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d * .9;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad); const al = .05 + r() * .08;
      grd.addColorStop(0, `rgba(255,255,255,${al})`); grd.addColorStop(.6, `rgba(255,255,255,${al * .5})`); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  // fade cell borders so no square edges can show
  const img = g.getImageData(0, 0, 512, 512), d = img.data;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const lx = (x % 256) / 256 - .5, ly = (y % 256) / 256 - .5; const f = clamp(1 - Math.hypot(lx, ly) * 2.05, 0, 1); d[(y * 512 + x) * 4 + 3] *= Math.min(1, f * 2.2); }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}

function particleMesh(max, tex, additive) {
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1); geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const iData = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const iCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("iPos", iPos); geo.setAttribute("iData", iData); geo.setAttribute("iCol", iCol); geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, fogColor: { value: new THREE.Color() }, fogDensity: { value: .004 }, additive: { value: additive ? 1 : 0 } },
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute vec3 iPos; attribute vec4 iData; attribute vec3 iCol; uniform float fogDensity;
      varying vec2 vUv; varying float vA; varying vec3 vC; varying float vFog;
      void main(){ vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float c = cos(iData.z), s = sin(iData.z); vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iData.x;
        vec3 wp = iPos + right * p.x + up * p.y; vec4 mv = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mv;
        float v = floor(fract(iData.w) * 4. + .01); vUv = uv * .5 + vec2(mod(v, 2.), floor(v / 2.)) * .5; vA = floor(iData.w) / 1000.; vC = iCol;
        float d = length(mv.xyz); vFog = 1. - exp(-fogDensity * fogDensity * d * d); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 fogColor; uniform float additive; varying vec2 vUv; varying float vA; varying vec3 vC; varying float vFog;
      void main(){ float a = texture2D(map, vUv).a * vA; if (a < .002) discard;
        vec3 col = additive > .5 ? vC * (1. - vFog) : mix(vC, fogColor, vFog); gl_FragColor = vec4(col, additive > .5 ? a : a); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = additive ? 11 : 10;
  return { mesh, geo, iPos, iData, iCol, mat, max };
}

export function createFX(world, { maxSmoke = 15000, maxFlash = 1500, maxStreak = 1200, seed = 5 } = {}) {
  const tex = puffAtlas(), stex = smokeAtlas();
  const smoke = particleMesh(maxSmoke, stex, false), flash = particleMesh(maxFlash, tex, true);
  world.scene.add(smoke.mesh, flash.mesh);
  const streakMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: "#2a241c" }), maxStreak);
  streakMesh.frustumCulled = false; streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); world.scene.add(streakMesh);
  const r = rng(seed);
  const P = []; // particles {k:'smoke'|'dust'|'flash'|'fire', t0, life, x,y,z, vx,vy,vz, s0,s1, a0, c, rot, var, drag}
  const A = []; // arrows {t0, dur, x0,y0,z0, x1,y1,z1, apex}
  const audio = [];
  const wind = { x: .32, z: .12 };       // drift per second (field units)
  const fx = { P, A, audio, wind, tickSeconds: .2 };

  fx.smokePuff = (t0, x, y, z, o = {}) => P.push({ k: "smoke", t0, life: o.life ?? 55 + r() * 25, x, y, z, vx: o.vx ?? 0, vy: o.vy ?? .05, vz: o.vz ?? 0,
    s0: o.s0 ?? .12, s1: o.s1 ?? (.9 + r() * .6), a0: o.a0 ?? .55, c: o.c ?? "#dcd6ca", rot: r() * 6.28, spin: (r() - .5) * .3, var: Math.floor(r() * 4), drag: o.drag ?? 1.6, rise: o.rise ?? .06 });
  fx.dust = (t0, x, y, z, o = {}) => P.push({ k: "dust", t0, life: o.life ?? 22 + r() * 14, x, y, z, vx: o.vx ?? (r() - .5) * .3, vy: .1, vz: o.vz ?? (r() - .5) * .3,
    s0: o.s0 ?? .1, s1: o.s1 ?? (.5 + r() * .5), a0: o.a0 ?? .3, c: o.c ?? "#a08a66", rot: r() * 6.28, spin: (r() - .5) * .4, var: Math.floor(r() * 4), drag: 2, rise: .03 });
  fx.flash = (t0, x, y, z, o = {}) => P.push({ k: "flash", t0, life: o.life ?? .9, x, y, z, vx: 0, vy: 0, vz: 0, s0: o.s ?? .22, s1: (o.s ?? .22) * 1.4, a0: 1,
    c: o.c ?? "#ffb04a", rot: r() * 6.28, spin: 0, var: Math.floor(r() * 4), drag: 0, rise: 0, hdr: o.hdr ?? 9 });
  fx.fire = (t0, x, y, z, o = {}) => P.push({ k: "fire", t0, life: o.life ?? 1e9, x, y, z, vx: 0, vy: 0, vz: 0, s0: o.s ?? .3, s1: o.s ?? .3, a0: 1, c: o.c ?? "#ff8a2a",
    rot: r() * 6.28, spin: 0, var: Math.floor(r() * 4), drag: 0, rise: 0, hdr: o.hdr ?? 4, flicker: r() * 10 });
  fx.arrow = (t0, x0, y0, z0, x1, y1, z1, dur) => A.push({ t0, dur, x0, y0, z0, x1, y1, z1, apex: Math.hypot(x1 - x0, z1 - z0) * .22 });

  // spawn effects for a recorded track (army supplies figure positions at the event tick)
  fx.fromTrack = (army, track, terrainH) => {
    const U = army.units;
    for (const e of track.events) {
      const u = e.unit != null ? U[e.unit] : null;
      if (e.type === "volley" && u) {
        const pts = army.firingPoints(e.unit, e.tick, 2);
        for (const p of pts) {
          const tf = e.tick + p.delay * .5; const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
          fx.flash(tf, p.x + c * .12, p.y, p.z + s * .12, { s: .14 + r() * .08, hdr: 5.5 });
          for (let k = 0; k < 5; k++) fx.smokePuff(tf + k * .12, p.x + c * (.1 + k * .05), p.y + (r() - .5) * .05, p.z + s * (.1 + k * .05),
            { vx: c * (.8 + r() * 1.3), vz: s * (.8 + r() * 1.3) + (r() - .5) * .5, vy: .03 + r() * .06, s0: .07, s1: .55 + r() * .85, a0: k === 0 ? .34 : .16, life: 70 + r() * 50, rise: .018, c: "#cfc8bb" });
        }
        if (pts.length) { const m = pts[Math.floor(pts.length / 2)]; audio.push({ tick: e.tick, type: "volley", x: m.x, z: m.z, n: pts.length, unit: e.unit, side: u.side }); }
      } else if (e.type === "arrows" && u) {
        const pts = army.firingPoints(e.unit, e.tick, 9);
        const tgt = e.point ?? army.center(e.target, e.tick);
        const tx = tgt.x, tz = tgt.y ?? tgt.z;
        for (const p of pts) for (let k = 0; k < 2; k++) {
          const t0 = e.tick + p.delay * .4 + k * .3, x1 = tx + (r() - .5) * 2.2, z1 = tz + (r() - .5) * 1.6; const d = Math.hypot(x1 - p.x, z1 - p.z);
          const dur = d / 13 / .2; fx.arrow(t0, p.x, p.y + .12, p.z, x1, terrainH(x1, z1) + .05, z1, dur);
          if (r() < .4) fx.dust(t0 + dur, x1, terrainH(x1, z1) + .03, z1, { s1: .18, a0: .25, life: 10 });
        }
        if (pts.length) { audio.push({ tick: e.tick, type: "arrows_release", x: pts[0].x, z: pts[0].z, n: pts.length, unit: e.unit, side: u.side });
          audio.push({ tick: e.tick + Math.hypot(tx - pts[0].x, tz - pts[0].z) / 13 / .2, type: "arrows_impact", x: tx, z: tz, unit: e.target }); }
      } else if (e.type === "cannon" && u) {
        const pts = army.firingPoints(e.unit, e.tick, 1); const p = pts[0]; if (!p) continue;
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        fx.flash(e.tick, p.x + c * .3, p.y, p.z + s * .3, { s: .9, hdr: 14 });
        for (let k = 0; k < 14; k++) fx.smokePuff(e.tick + k * .1, p.x + c * .3, p.y, p.z + s * .3, { vx: c * (2 + r() * 2), vz: s * (2 + r() * 2), s1: 1.4 + r(), a0: .6, life: 90 });
        audio.push({ tick: e.tick, type: "cannon", x: p.x, z: p.z, unit: e.unit, side: u.side });
      } else if (["charge_hit", "clash", "bayonet_hit"].includes(e.type) && u) {
        const a = army.center(e.unit, e.tick), b = e.target != null ? army.center(e.target, e.tick) : a; const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        for (let k = 0; k < 18; k++) fx.dust(e.tick + r() * 3, mx + (r() - .5) * 2.2, terrainH(mx, mz) + .05, mz + (r() - .5) * 1.4, { s1: .7 + r() * .6, a0: .3, life: 30 });
        audio.push({ tick: e.tick, type: e.type, x: mx, z: mz, unit: e.unit, target: e.target, side: u.side });
      } else if (["charge", "route", "wavering", "charge_prepare", "bayonet"].includes(e.type) && u) {
        const a = army.center(e.unit, e.tick); audio.push({ tick: e.tick, type: e.type, x: a.x, z: a.z, unit: e.unit, side: u.side });
      } else if (e.type === "result") audio.push({ tick: e.tick, type: "result", winner: e.winner });
    }
    // movement dust: cavalry at speed and running infantry
    for (const u of U) {
      const cav = u.kind === "heavy" || u.kind === "light";
      let galloping = -1;
      for (let t = 1; t < army.tickCount; t++) {
        const v = u.D[t] - u.D[t - 1]; const fast = cav ? v > .22 : v > .34;
        if (fast) {
          const alive = u.figs.filter(f => f.death > t); const n = cav ? 4 : 1;
          for (let k = 0; k < n && alive.length; k++) { const fg = alive[Math.floor(r() * alive.length)]; const p = army.figurePos(fg, t, {});
            fx.dust(t + r(), p.x - Math.cos(p.yaw) * .2, terrainH(p.x, p.z) + .05, p.z - Math.sin(p.yaw) * .2, { s1: cav ? .8 + r() * .6 : .4, a0: cav ? .28 : .14, life: cav ? 34 : 20 }); }
        }
        if (cav && fast && galloping < 0) galloping = t;
        if (cav && (!fast || t === army.tickCount - 1) && galloping >= 0) { if (t - galloping > 3) { const c = army.center(u.id, galloping); audio.push({ tick: galloping, end: t, type: "hooves", x: c.x, z: c.z, unit: u.id, side: u.side }); } galloping = -1; }
      }
    }
    P.sort((a, b) => a.t0 - b.t0); audio.sort((a, b) => a.tick - b.tick);
  };

  // ---------------------------------------------------------------- per-frame
  const tmpCol = new THREE.Color(), sunC = new THREE.Color(), skyC = new THREE.Color(), camDir = new THREE.Vector3(), v3 = new THREE.Vector3();
  const order = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), dirV = new THREE.Vector3();
  fx.visible = true;
  fx.update = (t, camera, { sunColor, sunIntensity = 3, sunDir, sky = "#9aa9c0", skyI = .8, fog, fogDensity, smokeTint = 1, flashScale = 1 } = {}) => {
    const ts = fx.tickSeconds;
    sunC.set(sunColor ?? "#ffb069"); skyC.set(sky);
    camera.getWorldDirection(camDir);
    const back = sunDir ? clamp(-camDir.dot(sunDir) * -1, 0, 1) : 0; // camera looking toward the sun -> backlit glow
    smoke.mat.uniforms.fogColor.value.set(fog ?? "#d4a27c"); smoke.mat.uniforms.fogDensity.value = fogDensity ?? .004; flash.mat.uniforms.fogDensity.value = fogDensity ?? .004;
    order.length = 0;
    let nf = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i]; if (p.t0 > t) break;
      const ageT = t - p.t0; if (ageT > p.life) continue;
      const a = ageT * ts; // seconds
      let x, y, z, s, al;
      if (p.k === "flash" || p.k === "fire") {
        if (nf >= flash.max) continue;
        const k = p.k === "fire" ? .75 + .25 * Math.sin(t * 2.7 + p.flicker) * Math.sin(t * 4.1 + p.flicker * 2) : 1 - ageT / p.life;
        x = p.x; y = p.y; z = p.z; s = mix(p.s0, p.s1, ageT / Math.max(p.life, 1)); al = k;
        flash.iPos.setXYZ(nf, x, y, z); flash.iData.setXYZW(nf, s * (p.k === "fire" ? (.85 + .3 * k) : 1), p.rot + t * .2, 0, Math.floor(clamp(al, 0, 1) * 999) + p.var / 4 + .01);
        tmpCol.set(p.c).multiplyScalar(p.hdr * flashScale); flash.iCol.setXYZ(nf, tmpCol.r, tmpCol.g, tmpCol.b); nf++;
        continue;
      }
      const dr = p.drag, e = (1 - Math.exp(-a * dr)) / dr;
      x = p.x + p.vx * e + wind.x * a * (p.k === "smoke" ? 1 : .5); z = p.z + p.vz * e + wind.z * a * (p.k === "smoke" ? 1 : .5); y = p.y + p.vy * e + p.rise * a;
      s = p.s0 + (p.s1 - p.s0) * (1 - Math.exp(-a * .55));
      al = p.a0 * smooth(0, .12, a) * (1 - smooth(p.life * ts * .3, p.life * ts, a));
      if (al < .004) continue;
      order.push(i, x, y + s * .2, z, s, al);
    }
    // sort smoke back-to-front
    const n = Math.min(order.length / 6, smoke.max); const idx = new Array(order.length / 6);
    const cp = camera.position;
    for (let k = 0; k < idx.length; k++) { const o = k * 6; idx[k] = [k, (order[o + 1] - cp.x) ** 2 + (order[o + 2] - cp.y) ** 2 + (order[o + 3] - cp.z) ** 2]; }
    idx.sort((a, b) => b[1] - a[1]);
    const start = Math.max(0, idx.length - n);
    let ns = 0;
    for (let k = start; k < idx.length; k++) {
      const o = idx[k][0] * 6, p = P[order[o]];
      smoke.iPos.setXYZ(ns, order[o + 1], order[o + 2], order[o + 3]);
      smoke.iData.setXYZW(ns, order[o + 4], p.rot + (t - p.t0) * ts * p.spin, 0, Math.floor(clamp(order[o + 5], 0, .999) * 1000) + p.var / 4 + .01);
      // lighting: ambient sky + sun, with forward-scatter glow when backlit
      tmpCol.set(p.c);
      const lit = .2 * skyI + .12 * sunIntensity * (.5 + back * .8) * smokeTint;
      const r_ = tmpCol.r * (skyC.r * .3 * skyI + sunC.r * lit), g_ = tmpCol.g * (skyC.g * .3 * skyI + sunC.g * lit), b_ = tmpCol.b * (skyC.b * .3 * skyI + sunC.b * lit);
      smoke.iCol.setXYZ(ns, r_, g_, b_); ns++;
    }
    smoke.geo.instanceCount = ns; flash.geo.instanceCount = nf;
    for (const at of [smoke.iPos, smoke.iData, smoke.iCol, flash.iPos, flash.iData, flash.iCol]) at.needsUpdate = true;
    // arrows
    let na = 0;
    for (const ar of A) {
      if (ar.t0 > t || t > ar.t0 + ar.dur || na >= maxStreak) continue;
      const f = (t - ar.t0) / ar.dur, f2 = Math.min(1, f + .03);
      const pos = (q) => V.set(mix(ar.x0, ar.x1, q), mix(ar.y0, ar.y1, q) + ar.apex * 4 * q * (1 - q), mix(ar.z0, ar.z1, q));
      const a = pos(f).clone(), b = pos(f2);
      dirV.subVectors(b, a).normalize(); Q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dirV); SC.set(.34, .018, .018);
      M.compose(a, Q, SC); streakMesh.setMatrixAt(na++, M);
    }
    streakMesh.count = na; streakMesh.instanceMatrix.needsUpdate = true;
    smoke.mesh.visible = flash.mesh.visible = streakMesh.visible = fx.visible;
  };
  fx.clear = () => { P.length = 0; A.length = 0; audio.length = 0; };
  return fx;
}
