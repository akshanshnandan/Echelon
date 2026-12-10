// RTS camera rig for the 3D battlefield: an orbit camera around a ground target with smoothed
// pan, zoom (dolly), rotate (yaw) and pitch, presets, regiment follow and terrain collision.
// Pure presentation: it reads the visual heightfield only to stay above the ground.
import * as THREE from "three";
import { clamp, type Point } from "../gameplay/field";
import type { CameraPose, CameraPreset, HeightSampler } from "./types";

/** Default yaw looks from the south edge (field y max) north, so blue stays left like the 2D map. */
export const defaultYaw = Math.PI / 2;
export const pitchLimits = { min: 0.07, max: 1.48 };
const presetPitch = { overhead: 1.45, angled: 0.78, ground: 0.13 } as const;
/**
 * General's eye: a mounted commander's viewpoint a few paces behind and above a regiment, looking
 * past it along its facing towards the enemy. The eye sits ~3.4 field units over the ground and
 * ~7.5 behind the regiment centre, so the ranks fill the lower third and the enemy line the middle.
 */
export const generalEye = { pitch: 0.26, distance: 13, ahead: 5 } as const;
/** Seconds a preset transition glides: it starts gently and settles into the normal ease. */
export const presetGlide = 1.4;

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export type Bounds = { width: number; height: number };

/** Camera position for an orbit pose (pure). */
export function poseToPosition(pose: CameraPose, heightAt: HeightSampler, out = new THREE.Vector3()) {
  const ground = heightAt(pose.target.x, pose.target.y);
  const flat = Math.cos(pose.pitch) * pose.distance;
  return out.set(pose.target.x + Math.cos(pose.yaw) * flat, ground + Math.sin(pose.pitch) * pose.distance,
    pose.target.y + Math.sin(pose.yaw) * flat);
}

const corner = new THREE.Vector3();
/**
 * Distance at which the whole battlefield fits the viewport at the given yaw/pitch, found by
 * bisection on projected corners (works for any aspect ratio and angle).
 */
export function fitDistance(camera: THREE.PerspectiveCamera, bounds: Bounds, yaw: number, pitch: number, heightAt: HeightSampler, margin = 0.92) {
  const target = { x: bounds.width / 2, y: bounds.height / 2 };
  const probe = camera.clone();
  let lo = 5, hi = Math.max(bounds.width, bounds.height) * 6;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    applyPose(probe, { target, distance: mid, yaw, pitch }, heightAt);
    let fits = true;
    for (const [x, y] of [[0, 0], [bounds.width, 0], [0, bounds.height], [bounds.width, bounds.height]]) {
      corner.set(x, heightAt(x, y), y).project(probe);
      if (corner.z > 1 || Math.abs(corner.x) > margin || Math.abs(corner.y) > margin) { fits = false; break; }
    }
    if (fits) hi = mid; else lo = mid;
  }
  return hi;
}

/**
 * Opening command view (M-A4): the player's own army seen from behind and above, looking towards
 * the enemy, close enough that ranks, uniforms and colours read as soldiers rather than markers.
 * `window` is the screen region (NDC) the army must fit. The battle canvas sits between the top bar
 * and the bottom HUD, so the window is most of the canvas, kept off its edges (minimap, markers). The army's near edge sits at the bottom of the window (`anchor`), so the view looks
 * over the lines towards the enemy instead of leaving an empty foreground. The distance is capped
 * at `maxDistance` (field units, about 29 px per unit at 1080 px tall) and never exceeds the
 * whole-field fit: a wide army keeps its centre in view and its wings run off the sides (the
 * roster, minimap and Fit reach them), rather than shrinking every soldier to a marker.
 */
export const armyView = {
  pitch: 0.56, window: { left: -0.88, right: 0.88, bottom: -0.76, top: 0.8 }, minDistance: 16, maxDistance: 32,
  pad: 2, lead: 14, anchor: "bottom", margin: 0.06,
} as const;
/**
 * Portrait phones (M-A5): behind the army, a battle line is far wider than a narrow screen, so only
 * the middle two regiments showed. Below `maxAspect` the opening view instead looks along the line
 * from its flank, steeper (`pitch`), so the line runs up the screen with the enemy to the right and
 * every regiment is in view (markers carry the names where figures get small).
 */
export const portraitView = { maxAspect: 0.75, pitch: 0.95, minDistance: 16 } as const;
export type ScreenWindow = { left: number; right: number; bottom: number; top: number };
/**
 * Neutral opening view (M-A5, spectators): both armies from the default side-on angle (Blue on the
 * left, Red on the right, as on the 2D map), a little lower than the whole-field reset so the
 * soldiers read, framed centred in the same HUD-free window and never further than the field fit.
 */
export const battleView = { pitch: 0.66, minDistance: 16 } as const;

const probePoint = new THREE.Vector3();
/**
 * Projected NDC extent of ground points (x/y field) for a pose, or undefined if any is behind the
 * eye. `minYIn` is the lowest point among those within `across` (NDC x range), if any.
 */
function projectedExtent(camera: THREE.PerspectiveCamera, points: readonly Point[], pose: CameraPose, heightAt: HeightSampler,
  across?: { left: number; right: number }) {
  applyPose(camera, pose, heightAt);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minYIn = Infinity;
  for (const p of points) {
    probePoint.set(p.x, heightAt(p.x, p.y) + 0.2, p.y).project(camera);
    if (probePoint.z > 1) return undefined;
    minX = Math.min(minX, probePoint.x); maxX = Math.max(maxX, probePoint.x);
    minY = Math.min(minY, probePoint.y); maxY = Math.max(maxY, probePoint.y);
    if (across && probePoint.x >= across.left && probePoint.x <= across.right) minYIn = Math.min(minYIn, probePoint.y);
  }
  return { minX, maxX, minY, maxY, minYIn };
}

/**
 * Target and distance that frame `points` inside `window` at the given yaw/pitch (pure). The
 * distance is the smallest that fits (bisection), and the target is slid along the ground so the
 * points sit centred in the window, which may be off-centre (HUD bands). With `anchor: "bottom"`
 * the box is centred across and its lowest point is placed `margin` above the window bottom. When
 * the points cannot fit by `limits.max` they overflow the window evenly across (and upwards).
 */
export function framePoints(camera: THREE.PerspectiveCamera, points: readonly Point[], yaw: number, pitch: number, heightAt: HeightSampler,
  window: ScreenWindow, limits: { min: number; max: number }, placement: { anchor?: "centre" | "bottom"; margin?: number } = {}) {
  const bottom = placement.anchor === "bottom", margin = placement.margin ?? 0;
  const probe = camera.clone();
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  let target = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const right = { x: Math.sin(yaw), y: -Math.cos(yaw) }, forward = { x: -Math.cos(yaw), y: -Math.sin(yaw) };
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 10);
  const midX = (window.left + window.right) / 2, midY = (window.bottom + window.top) / 2;
  const halfX = (window.right - window.left) / 2, halfY = (window.top - window.bottom) / 2;
  let distance = limits.max;
  for (let pass = 0; pass < 4; pass++) {
    // Smallest distance at which the points (relative to the window centre) fit its half-extents.
    let lo = limits.min, hi = limits.max;
    const fits = (d: number) => {
      const e = projectedExtent(probe, points, { target, distance: d, yaw, pitch }, heightAt);
      if (!e) return false;
      if (bottom) return e.maxX - e.minX <= 2 * halfX && e.maxY - e.minY <= 2 * halfY - margin;
      return Math.max(e.maxX - midX, midX - e.minX) <= halfX && Math.max(e.maxY - midY, midY - e.minY) <= halfY;
    };
    if (fits(lo)) hi = lo;
    else if (!fits(hi)) lo = hi;
    for (let i = 0; i < 26 && hi - lo > 0.05; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    distance = hi;
    // Slide the target so the projected box is centred in the window (each axis is monotonic).
    for (const [axis, want, key] of [[forward, bottom ? window.bottom + margin : midY, "y"], [right, midX, "x"]] as const) {
      const centre = (s: number) => {
        const e = projectedExtent(probe, points, { target: { x: target.x + axis.x * s, y: target.y + axis.y * s }, distance, yaw, pitch }, heightAt, window);
        // Bottom anchor: the lowest point actually on screen across (wings that overflow the
        // sides, perhaps deployed further back, must not hold the visible army up).
        const low = e && Number.isFinite(e.minYIn) ? e.minYIn : e?.minY ?? NaN;
        return e ? (key === "y" ? (bottom ? low : (e.minY + e.maxY) / 2) : (e.minX + e.maxX) / 2) : NaN;
      };
      // Moving the target forward/right moves the points down/left on screen.
      let a = -span, b = span;
      for (let i = 0; i < 24; i++) {
        const s = (a + b) / 2, c = centre(s);
        if (!Number.isFinite(c)) { b = s; continue; }
        if (c > want) a = s; else b = s;
      }
      const s = (a + b) / 2;
      target = { x: target.x + axis.x * s, y: target.y + axis.y * s };
    }
  }
  return { target, distance };
}

export function applyPose(camera: THREE.PerspectiveCamera, pose: CameraPose, heightAt: HeightSampler) {
  poseToPosition(pose, heightAt, camera.position);
  const ground = heightAt(pose.target.x, pose.target.y);
  // Near-vertical views keep "up" aligned with the yaw so the screen does not spin.
  camera.up.set(0, 1, 0);
  if (pose.pitch > 1.35) camera.up.set(-Math.cos(pose.yaw), 0, -Math.sin(pose.yaw)).lerp(new THREE.Vector3(0, 1, 0), (1.5707 - pose.pitch) / .22).normalize();
  camera.lookAt(pose.target.x, ground + Math.min(0.35, pose.distance * 0.04), pose.target.y);
  camera.updateMatrixWorld(true);
}

export class RtsCamera {
  readonly pose: CameraPose;
  readonly goal: CameraPose;
  follow?: () => Point | undefined;
  /** General's eye ride: the follow it installed and the regiment it rides with. */
  private riding?: { follow: () => Point | undefined; subject: () => Point | undefined };
  /**
   * The regiment General's eye is riding with, while that ride lasts (a pan, another preset or a
   * follow of something else ends it). The view looks ahead of the regiment, so the tree cut-away
   * uses this instead of the look target to keep the regiment itself clear.
   */
  subject(): Point | undefined {
    return this.riding && this.follow === this.riding.follow ? this.riding.subject() : undefined;
  }
  private fitted = 0;
  /** Remaining preset-glide time (s); user input cancels it. */
  glide = 0;

  /**
   * `reach` is how far beyond the field boundary the eye may travel horizontally (field units).
   * Beyond the modelled landscape there is no ground, so wide or low views pull in instead of
   * looking back at the edge of the world.
   */
  constructor(readonly camera: THREE.PerspectiveCamera, readonly bounds: Bounds, readonly heightAt: HeightSampler,
    readonly reach = Infinity) {
    const target = { x: bounds.width / 2, y: bounds.height / 2 };
    this.goal = { target, distance: 120, yaw: defaultYaw, pitch: presetPitch.angled };
    this.pose = { ...this.goal, target: { ...target } };
  }

  /** Battlefield-fit distance for the current goal angle (cached per aspect/angle). */
  fit() { return this.fitted || this.refit(); }
  refit() {
    this.fitted = fitDistance(this.camera, this.bounds, this.goal.yaw, this.goal.pitch, this.heightAt);
    return this.fitted;
  }
  get maxDistance() { return this.fit() * 1.35; }
  get minDistance() { return 2.2; }

  /** Applies a named view. Angled and ground views centre on `focus` (e.g. the selected regiment) when given. */
  preset(name: CameraPreset, focus?: Point) {
    const center = { x: this.bounds.width / 2, y: this.bounds.height / 2 };
    this.follow = undefined;
    this.glide = presetGlide;
    if (name === "reset" || name === "fit") {
      if (name === "reset") this.goal.yaw = this.pose.yaw + wrapAngle(defaultYaw - this.pose.yaw);
      this.goal.pitch = name === "reset" ? presetPitch.angled : this.goal.pitch;
      this.goal.target = center;
      this.goal.distance = this.refit();
      return;
    }
    this.goal.pitch = presetPitch[name];
    if (name === "overhead") { this.goal.distance = this.refit(); this.goal.target = center; }
    else if (name === "angled") this.goal.distance = Math.min(this.goal.distance, this.refit() * .6);
    else this.goal.distance = 9;
    if (focus && name !== "overhead") this.goal.target = this.clampTarget(focus);
    this.fitted = 0;
  }

  /**
   * Opening command view (`armyView`): looks along `toward` (field radians, e.g. from the player's
   * army to the enemy) from behind, framing `points` (the army's footprints) within the HUD-free
   * window. `immediate` snaps there (initial view) instead of gliding.
   */
  frameArmy(points: readonly Point[], toward: number, immediate = false) {
    if (points.length === 0) { this.preset("reset"); return; }
    this.follow = undefined;
    if (this.camera.aspect < portraitView.maxAspect) {
      // Portrait: from the flank, the line running up the screen and the enemy (`toward`) to the right.
      this.frameCentred(points, toward + Math.PI / 2, portraitView.pitch, portraitView.minDistance, immediate);
      return;
    }
    const yaw = this.pose.yaw + wrapAngle(toward + Math.PI - this.pose.yaw);
    this.goal.yaw = yaw;
    this.goal.pitch = armyView.pitch;
    const fit = this.refit();
    // Narrower than 16:9 (portrait phones) the cap grows with the square root of the lost width,
    // so the middle of the line stays on screen rather than the gap between two regiments.
    const narrow = Math.max(1, (16 / 9) / Math.max(0.1, this.camera.aspect));
    const max = Math.min(fit, armyView.maxDistance * Math.sqrt(narrow));
    const framed = framePoints(this.camera, points, yaw, armyView.pitch, this.heightAt, armyView.window,
      { min: Math.min(armyView.minDistance, max), max }, armyView);
    this.goal.target = this.clampTarget(framed.target);
    this.goal.distance = framed.distance;
    this.fitted = 0;
    this.glide = immediate ? 0 : presetGlide;
    if (immediate) Object.assign(this.pose, this.goal, { target: { ...this.goal.target } });
  }

  /**
   * Neutral opening view (`battleView`): every point (both armies' footprints) from the default
   * side-on yaw, framed centred in the HUD-free window, no further than the whole-field fit.
   */
  frameBattle(points: readonly Point[], immediate = false) {
    if (points.length === 0) { this.preset("reset"); return; }
    this.follow = undefined;
    // Portrait phones stack the armies instead: Blue (west) at the bottom, Red at the top.
    const portrait = this.camera.aspect < portraitView.maxAspect;
    this.frameCentred(points, portrait ? Math.PI : defaultYaw, portrait ? portraitView.pitch : battleView.pitch, battleView.minDistance, immediate);
  }

  /**
   * Frames `points` centred in the HUD-free window (`armyView.window`) at the given yaw (turning the
   * short way) and pitch, as close as fits but never closer than `minDistance` or further than
   * `maxDistance` (default: the whole-field fit).
   */
  frameCentred(points: readonly Point[], yaw: number, pitch: number, minDistance: number, immediate = false, maxDistance?: number) {
    this.follow = undefined;
    const turned = this.pose.yaw + wrapAngle(yaw - this.pose.yaw);
    this.goal.yaw = turned;
    this.goal.pitch = pitch;
    const fit = this.refit(), max = Math.min(fit, maxDistance ?? fit);
    const framed = framePoints(this.camera, points, turned, pitch, this.heightAt, armyView.window,
      { min: Math.min(minDistance, max), max }, { anchor: "centre" });
    this.goal.target = this.clampTarget(framed.target);
    this.goal.distance = framed.distance;
    this.fitted = 0;
    this.glide = immediate ? 0 : presetGlide;
    if (immediate) Object.assign(this.pose, this.goal, { target: { ...this.goal.target } });
  }

  /**
   * Angled preset framed on what matters (M-A5): `points` (your army and the action, or a regiment)
   * centred in the HUD-free window at the angled pitch, keeping the current heading.
   */
  angledOn(points: readonly Point[], maxDistance?: number) {
    this.frameCentred(points, this.goal.yaw, presetPitch.angled, 12, false, maxDistance);
  }

  /**
   * Ground preset at a regiment (M-A5): just behind it, near the ground, looking along `toward`
   * (field radians, e.g. at the nearest enemy), so the regiment is in front of the camera.
   */
  groundAt(focus: Point, toward: number) {
    this.follow = undefined;
    this.glide = presetGlide;
    this.goal.yaw = this.pose.yaw + wrapAngle(toward + Math.PI - this.pose.yaw);
    this.goal.pitch = presetPitch.ground;
    this.goal.distance = 9;
    this.goal.target = this.clampTarget({ x: focus.x + Math.cos(toward) * 3, y: focus.y + Math.sin(toward) * 3 });
    this.fitted = 0;
  }

  /**
   * General's eye on a regiment at `focus` facing `facing` (field radians): the camera turns the
   * short way round to look along the facing from behind the ranks. Pass `follow` to ride along.
   */
  general(focus: Point, facing: number, follow?: () => Point | undefined) {
    const ahead = (p: Point) => this.clampTarget({ x: p.x + Math.cos(facing) * generalEye.ahead, y: p.y + Math.sin(facing) * generalEye.ahead });
    this.goal.yaw = this.pose.yaw + wrapAngle(facing + Math.PI - this.pose.yaw);
    this.goal.pitch = generalEye.pitch;
    this.goal.distance = generalEye.distance;
    this.goal.target = ahead(focus);
    this.follow = follow ? () => { const p = follow(); return p ? ahead(p) : undefined; } : undefined;
    this.riding = follow && this.follow ? { follow: this.follow, subject: follow } : undefined;
    this.glide = presetGlide;
    this.fitted = 0;
  }

  setPose(pose: Partial<CameraPose>, immediate = false) {
    Object.assign(this.goal, pose, pose.target ? { target: { ...pose.target } } : {});
    this.fitted = 0;
    if (immediate) Object.assign(this.pose, this.goal, { target: { ...this.goal.target } });
  }

  /** Pan by a ground-plane offset expressed in screen axes (right, up) in field units. */
  panView(right: number, forward: number) {
    this.follow = undefined;
    this.glide = 0;
    const sx = Math.sin(this.goal.yaw), sz = -Math.cos(this.goal.yaw); // screen right on the ground
    const fx = -Math.cos(this.goal.yaw), fz = -Math.sin(this.goal.yaw); // screen up (away from camera)
    this.goal.target = this.clampTarget({ x: this.goal.target.x + sx * right + fx * forward, y: this.goal.target.y + sz * right + fz * forward });
  }

  /** Drag-pan by pixels: the ground under the cursor stays under the cursor (approximately). */
  panPixels(dx: number, dy: number, viewportHeight: number) {
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const perPixel = 2 * this.pose.distance * Math.tan(fov / 2) / Math.max(1, viewportHeight);
    this.panView(-dx * perPixel, dy * perPixel / Math.max(.35, Math.sin(this.pose.pitch)));
  }

  /** Zooms by a multiplier (>1 = closer), keeping the anchor point fixed on screen. */
  zoom(multiplier: number, anchor?: Point) {
    this.glide = 0;
    const before = this.goal.distance;
    const after = clamp(before / multiplier, this.minDistance, this.maxDistance);
    if (anchor) {
      const k = 1 - after / before;
      this.goal.target = this.clampTarget({ x: this.goal.target.x + (anchor.x - this.goal.target.x) * k,
        y: this.goal.target.y + (anchor.y - this.goal.target.y) * k });
      this.follow = undefined;
    }
    this.goal.distance = after;
  }

  rotate(delta: number) { this.goal.yaw += delta; this.fitted = 0; this.glide = 0; }
  tilt(delta: number) { this.goal.pitch = clamp(this.goal.pitch + delta, pitchLimits.min, pitchLimits.max); this.fitted = 0; this.glide = 0; }

  /** Largest distance at which the eye of (target, yaw, pitch) stays within `reach` of the field. */
  reachDistance(pose: CameraPose) {
    if (!Number.isFinite(this.reach)) return Infinity;
    const flatPerUnit = Math.cos(pose.pitch);
    if (flatPerUnit < 1e-6) return Infinity;
    let flat = Infinity;
    const along = (from: number, dir: number, lo: number, hi: number) => {
      if (dir > 1e-6) flat = Math.min(flat, (hi - from) / dir);
      else if (dir < -1e-6) flat = Math.min(flat, (lo - from) / dir);
    };
    along(pose.target.x, Math.cos(pose.yaw), -this.reach, this.bounds.width + this.reach);
    along(pose.target.y, Math.sin(pose.yaw), -this.reach, this.bounds.height + this.reach);
    return Math.max(this.minDistance, flat / flatPerUnit);
  }

  clampTarget(point: Point): Point {
    const pad = 12;
    return { x: clamp(point.x, -pad, this.bounds.width + pad), y: clamp(point.y, -pad, this.bounds.height + pad) };
  }

  /** Smoothly approaches the goal and positions the three.js camera. Returns true while moving. */
  update(dt: number) {
    const followed = this.follow?.();
    if (followed) this.goal.target = this.clampTarget(followed);
    else if (this.follow) this.follow = undefined;
    // Preset glides ramp the ease rate up from gentle to normal so a view change starts softly.
    let rate = 9;
    if (this.glide > 0) {
      const u = 1 - this.glide / presetGlide;
      rate = 2 + 7 * u * u * (3 - 2 * u);
      this.glide = Math.max(0, this.glide - Math.max(0, dt));
    }
    const ease = dt <= 0 ? 1 : 1 - Math.exp(-dt * rate);
    const p = this.pose, g = this.goal;
    const before = p.target.x + p.target.y + p.distance + p.yaw + p.pitch;
    p.target.x += (g.target.x - p.target.x) * ease;
    p.target.y += (g.target.y - p.target.y) * ease;
    p.distance += (g.distance - p.distance) * ease;
    p.yaw += (g.yaw - p.yaw) * ease;
    p.pitch += (g.pitch - p.pitch) * ease;
    // Landscape extent: the eye never leaves the modelled ground (pull in rather than look back at the edge).
    const reachable = this.reachDistance(p);
    if (p.distance > reachable) { p.distance = reachable; g.distance = Math.min(g.distance, reachable); }
    // Terrain collision: keep the eye above the ground under it with a margin; lift pitch if needed.
    // Steep ground the pitch cannot clear (rare) pulls the eye in towards the target instead.
    for (let i = 0; i < 80; i++) {
      const eye = poseToPosition(p, this.heightAt);
      const floor = this.heightAt(eye.x, eye.z) + 0.6;
      if (eye.y >= floor) break;
      if (p.pitch < pitchLimits.max) {
        p.pitch = Math.min(pitchLimits.max, p.pitch + 0.03);
        g.pitch = Math.max(g.pitch, p.pitch);
      } else {
        p.distance = Math.max(this.minDistance, p.distance * 0.9);
        g.distance = Math.min(g.distance, p.distance);
        if (p.distance <= this.minDistance) break;
      }
    }
    applyPose(this.camera, p, this.heightAt);
    return Math.abs(before - (p.target.x + p.target.y + p.distance + p.yaw + p.pitch)) > 1e-4;
  }
}
