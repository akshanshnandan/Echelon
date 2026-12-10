// Camera helpers for trailer cinematography: unit-relative placement, eased keyframes, Catmull-Rom paths and
// deterministic handheld motion (seeded, a pure function of film time).
import * as THREE from "three";
import { clamp, mix } from "./world.js";

export const ease = {
  linear: t => t,
  inOut: t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2,
  out: t => 1 - (1 - t) ** 3,
  in: t => t ** 3,
  sine: t => .5 - Math.cos(Math.PI * t) / 2,
};

// position relative to a ground point with a facing angle (field angle; forward=(cos f, sin f) in x/z)
export function rel(center, facing, forward, lateral, height, terrainH) {
  const c = Math.cos(facing), s = Math.sin(facing);
  const x = center.x + forward * c - lateral * s, z = center.z + forward * s + lateral * c;
  return new THREE.Vector3(x, (terrainH ? terrainH(x, z) : center.y) + height, z);
}

export function orbit(target, dist, azimuth, elevation) {
  return new THREE.Vector3(target.x + Math.cos(azimuth) * Math.cos(elevation) * dist, target.y + Math.sin(elevation) * dist, target.z + Math.sin(azimuth) * Math.cos(elevation) * dist);
}

export function path(points, t) { const curve = new THREE.CatmullRomCurve3(points, false, "centripetal"); return curve.getPoint(clamp(t, 0, 1)); }

const hs = (t, a, b, c) => Math.sin(t * a + b) * .55 + Math.sin(t * a * 2.37 + c) * .3 + Math.sin(t * a * 5.1 + b * 2) * .15;
export function handheld(t, amp = 1, seed = 0) {
  return { x: hs(t, 1.3, seed, 1.7) * amp, y: hs(t, 1.1, seed + 2, 3.1) * amp * .7, z: hs(t, .9, seed + 5, .3) * amp, roll: hs(t, .7, seed + 9, 2) * amp * .35 };
}

export function applyCamera(camera, pos, look, fov = 35, roll = 0, terrainH = null, minClear = .06) {
  if (terrainH) { const g = terrainH(pos.x, pos.z) + minClear; if (pos.y < g) pos.y = g; }
  camera.position.copy(pos); camera.up.set(Math.sin(roll), Math.cos(roll), 0); camera.lookAt(look);
  if (roll) camera.rotateZ(roll);
  camera.up.set(0, 1, 0);
  camera.fov = fov; camera.updateProjectionMatrix();
}

export const lerpV = (a, b, f) => new THREE.Vector3(mix(a.x, b.x, f), mix(a.y, b.y, f), mix(a.z, b.z, f));
