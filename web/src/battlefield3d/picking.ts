// Ground picking for the 3D battlefield: pure math, no WebGL, so it is unit-testable.
//
// A screen point becomes a camera ray; the ray is marched against the visual heightfield and
// refined by bisection, returning the field point (x, y) under the cursor. Units are picked in
// screen space so clicking a figure's body selects its regiment even when the ground behind it
// is what the ray reaches first.
import * as THREE from "three";
import type { Point } from "../gameplay/field";
import type { HeightSampler } from "./types";

const ndc = new THREE.Vector3();

/** Builds a world-space ray from viewport-relative pixel coordinates. */
export function screenRay(camera: THREE.Camera, x: number, y: number, width: number, height: number,
  origin = new THREE.Vector3(), direction = new THREE.Vector3()) {
  ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1, 0.5);
  origin.setFromMatrixPosition(camera.matrixWorld);
  direction.copy(ndc).unproject(camera).sub(origin).normalize();
  return { origin, direction };
}

/**
 * First intersection of a ray with the heightfield (y = heightAt(x, z)). Falls back to the
 * y = 0 plane (or the closest approach) when the ray never reaches the ground within maxDistance.
 */
export function rayGround(origin: THREE.Vector3, direction: THREE.Vector3, heightAt: HeightSampler,
  maxDistance = 2000): Point {
  const above = (t: number) => origin.y + direction.y * t - heightAt(origin.x + direction.x * t, origin.z + direction.z * t);
  let previous = 0, step = 0.5;
  if (above(0) <= 0) return { x: origin.x, y: origin.z };
  for (let t = step; t <= maxDistance; t += step) {
    if (above(t) <= 0) {
      let lo = previous, hi = t;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (above(mid) > 0) lo = mid; else hi = mid;
      }
      return { x: origin.x + direction.x * hi, y: origin.z + direction.z * hi };
    }
    previous = t;
    // Grow the step with distance: precision matters most near the camera.
    step = Math.min(4, 0.5 + t * 0.01);
  }
  // Looking above the horizon: use the plane y = 0 if the ray points down, otherwise a far point.
  const t = direction.y < -1e-4 ? -origin.y / direction.y : maxDistance * .25;
  return { x: origin.x + direction.x * t, y: origin.z + direction.z * t };
}

const projected = new THREE.Vector3();
/** Projects a field point at a given height to viewport pixels; z > 1 means behind the camera. */
export function projectToScreen(camera: THREE.Camera, x: number, height: number, y: number, width: number, viewportHeight: number) {
  projected.set(x, height, y).project(camera);
  return { x: (projected.x + 1) / 2 * width, y: (1 - projected.y) / 2 * viewportHeight, depth: projected.z };
}

/**
 * The unit whose projected body is under the screen point, if any. `radius` is the regiment's
 * pick radius in field units, converted to pixels per unit using the projected size.
 */
export function pickUnitOnScreen<T extends Point & { id: number }>(units: readonly T[], camera: THREE.Camera,
  screen: { x: number; y: number }, width: number, height: number, heightAt: HeightSampler, radius = 1.3): T | undefined {
  let best: T | undefined, bestScore = Infinity;
  for (const unit of units) {
    const ground = heightAt(unit.x, unit.y);
    const body = projectToScreen(camera, unit.x, ground + 0.25, unit.y, width, height);
    if (body.depth > 1 || body.depth < -1) continue;
    const edge = projectToScreen(camera, unit.x, ground + 0.25 + radius, unit.y, width, height);
    const pixels = Math.max(10, Math.hypot(edge.x - body.x, edge.y - body.y));
    const d = Math.hypot(screen.x - body.x, screen.y - body.y);
    if (d <= pixels && d / pixels < bestScore) { best = unit; bestScore = d / pixels; }
  }
  return best;
}

/** Units whose projected centre lies inside a screen rectangle (any camera angle). */
export function unitsInScreenRect<T extends Point & { id: number }>(units: readonly T[], camera: THREE.Camera,
  a: { x: number; y: number }, b: { x: number; y: number }, width: number, height: number, heightAt: HeightSampler): T[] {
  const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
  return units.filter(unit => {
    const p = projectToScreen(camera, unit.x, heightAt(unit.x, unit.y) + 0.2, unit.y, width, height);
    return p.depth <= 1 && p.depth >= -1 && p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;
  });
}
