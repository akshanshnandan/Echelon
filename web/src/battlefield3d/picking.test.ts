import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyPose, defaultYaw, fitDistance, generalEye, poseToPosition, presetGlide, RtsCamera } from "./camera";
import { pickUnitOnScreen, projectToScreen, rayGround, screenRay, unitsInScreenRect } from "./picking";
import type { CameraPose, HeightSampler } from "./types";

const width = 1280, height = 720;
const flat: HeightSampler = () => 0;
const hills: HeightSampler = (x, y) => 1.6 * Math.sin(x * 0.11) * Math.cos(y * 0.09) + 0.8;

function cameraAt(pose: CameraPose, heightAt: HeightSampler) {
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.3, 4000);
  applyPose(camera, pose, heightAt);
  return camera;
}

const poses: CameraPose[] = [
  { target: { x: 64, y: 40 }, distance: 90, yaw: defaultYaw, pitch: 1.45 },
  { target: { x: 64, y: 40 }, distance: 50, yaw: defaultYaw + 0.7, pitch: 0.78 },
  { target: { x: 30, y: 20 }, distance: 12, yaw: -2.1, pitch: 0.13 },
  { target: { x: 90, y: 60 }, distance: 30, yaw: 3.0, pitch: 0.4 },
];

describe("3D ground picking", () => {
  for (const heightAt of [flat, hills]) {
    for (const pose of poses) {
      it(`round-trips screen -> ground -> screen at yaw ${pose.yaw.toFixed(2)} pitch ${pose.pitch} (${heightAt === flat ? "flat" : "hills"})`, () => {
        const camera = cameraAt(pose, heightAt);
        for (const [sx, sy] of [[width / 2, height / 2], [200, 500], [1100, 650], [640, 420]]) {
          const { origin, direction } = screenRay(camera, sx, sy, width, height);
          const ground = rayGround(origin, direction, heightAt);
          const back = projectToScreen(camera, ground.x, heightAt(ground.x, ground.y), ground.y, width, height);
          expect(Math.abs(back.x - sx)).toBeLessThan(1.5);
          expect(Math.abs(back.y - sy)).toBeLessThan(1.5);
        }
      });
    }
  }

  it("the screen centre picks the camera target on flat ground", () => {
    const pose = poses[1];
    const camera = cameraAt(pose, flat);
    const { origin, direction } = screenRay(camera, width / 2, height / 2, width, height);
    const ground = rayGround(origin, direction, flat);
    // applyPose looks slightly above the ground (≤ 0.35), so the hit lands just beyond the target.
    expect(Math.hypot(ground.x - pose.target.x, ground.y - pose.target.y)).toBeLessThan(1);
  });

  it("finds the first hill along the ray rather than the ground behind it", () => {
    const ridge: HeightSampler = x => (x > 40 && x < 42 ? 5 : 0);
    const origin = new THREE.Vector3(0, 10, 0), direction = new THREE.Vector3(1, -0.15, 0).normalize();
    const hit = rayGround(origin, direction, ridge);
    expect(hit.x).toBeGreaterThan(40);
    expect(hit.x).toBeLessThan(41);
  });

  it("falls back to a far ground point when looking above the horizon", () => {
    const origin = new THREE.Vector3(0, 2, 0), direction = new THREE.Vector3(1, 0.2, 0).normalize();
    const hit = rayGround(origin, direction, flat);
    expect(Number.isFinite(hit.x) && Number.isFinite(hit.y)).toBe(true);
  });

  it("picks the regiment under the cursor at any angle and ignores units behind the camera", () => {
    const units = [{ id: 1, x: 60, y: 40 }, { id: 2, x: 70, y: 40 }, { id: 3, x: 64, y: 95 }];
    for (const pose of poses.slice(0, 2)) {
      const camera = cameraAt(pose, hills);
      for (const unit of units.slice(0, 2)) {
        const screen = projectToScreen(camera, unit.x, hills(unit.x, unit.y) + 0.25, unit.y, width, height);
        expect(pickUnitOnScreen(units, camera, screen, width, height, hills)?.id).toBe(unit.id);
      }
      expect(pickUnitOnScreen(units, camera, { x: 5, y: 5 }, width, height, hills)).toBeUndefined();
    }
    // Ground-level camera looking north from y = 32: unit 3 (y = 95) is behind it.
    const low = cameraAt({ target: { x: 64, y: 20 }, distance: 12, yaw: defaultYaw, pitch: 0.13 }, flat);
    const behind = projectToScreen(low, 64, 0.25, 95, width, height);
    expect(pickUnitOnScreen([units[2]], low, behind, width, height, flat)).toBeUndefined();
  });

  it("box-selects by projected position with a rotated camera", () => {
    const units = [{ id: 1, x: 50, y: 30 }, { id: 2, x: 52, y: 31 }, { id: 3, x: 90, y: 60 }];
    const camera = cameraAt({ target: { x: 60, y: 40 }, distance: 60, yaw: 2.4, pitch: 0.7 }, hills);
    const a = projectToScreen(camera, 50, hills(50, 30), 30, width, height);
    const b = projectToScreen(camera, 52, hills(52, 31), 31, width, height);
    const pad = 25;
    const chosen = unitsInScreenRect(units, camera, { x: Math.min(a.x, b.x) - pad, y: Math.min(a.y, b.y) - pad },
      { x: Math.max(a.x, b.x) + pad, y: Math.max(a.y, b.y) + pad }, width, height, hills);
    expect(chosen.map(u => u.id).sort()).toEqual([1, 2]);
  });
});

describe("3D RTS camera", () => {
  const bounds = { width: 190, height: 130 };
  function rig(heightAt: HeightSampler = flat) {
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.3, 4000);
    const result = new RtsCamera(camera, bounds, heightAt);
    result.preset("reset");
    result.update(0);
    return result;
  }

  it("fit distance shows all four battlefield corners", () => {
    for (const [yaw, pitch] of [[defaultYaw, 1.45], [defaultYaw, 0.78], [1, 0.5]]) {
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.3, 4000);
      const distance = fitDistance(camera, bounds, yaw, pitch, hills);
      applyPose(camera, { target: { x: 95, y: 65 }, distance, yaw, pitch }, hills);
      for (const [x, y] of [[0, 0], [190, 0], [0, 130], [190, 130]]) {
        const p = new THREE.Vector3(x, hills(x, y), y).project(camera);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(0.93);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(0.93);
      }
      // ...and is tight: 15% closer no longer fits.
      applyPose(camera, { target: { x: 95, y: 65 }, distance: distance * 0.85, yaw, pitch }, hills);
      const outside = [[0, 0], [190, 0], [0, 130], [190, 130]].some(([x, y]) => {
        const p = new THREE.Vector3(x, hills(x, y), y).project(camera);
        return Math.abs(p.x) > 0.92 || Math.abs(p.y) > 0.92 || p.z > 1;
      });
      expect(outside).toBe(true);
    }
  });

  it("default view keeps blue (west, small x) on the left of the screen", () => {
    const r = rig();
    const west = projectToScreen(r.camera, 20, 0, 65, width, height);
    const east = projectToScreen(r.camera, 170, 0, 65, width, height);
    expect(west.x).toBeLessThan(east.x);
  });

  it("panning right moves the view right: the old centre slides left on screen", () => {
    const r = rig();
    const before = { ...r.goal.target };
    r.panView(10, 0);
    r.update(0);
    const old = projectToScreen(r.camera, before.x, 0, before.y, width, height);
    expect(old.x).toBeLessThan(width / 2 - 20);
    expect(Math.abs(old.y - height / 2)).toBeLessThan(40);
  });

  it("panning forward moves the view away from the camera: the old centre slides down", () => {
    const r = rig();
    const before = { ...r.goal.target };
    r.rotate(0.9);
    r.update(0);
    r.panView(0, 10);
    r.update(0);
    const old = projectToScreen(r.camera, before.x, 0, before.y, width, height);
    expect(old.y).toBeGreaterThan(height / 2 + 20);
  });

  it("drag-pan keeps the ground under the cursor moving with the cursor", () => {
    const r = rig();
    r.setPose({ distance: 60 }, true);
    r.update(0);
    const start = { x: 640, y: 360 };
    let ray = screenRay(r.camera, start.x, start.y, width, height);
    const grabbed = rayGround(ray.origin, ray.direction, flat);
    r.panPixels(120, 0, height);
    r.setPose({}, true);
    r.update(0);
    const now = projectToScreen(r.camera, grabbed.x, 0, grabbed.y, width, height);
    expect(now.x).toBeGreaterThan(start.x + 80);
    expect(now.x).toBeLessThan(start.x + 160);
    ray = screenRay(r.camera, start.x, start.y, width, height);
    expect(ray.direction.y).toBeLessThan(0);
  });

  it("zooming keeps the anchor point fixed on screen", () => {
    const r = rig();
    const anchor = { x: 140, y: 40 };
    const before = projectToScreen(r.camera, anchor.x, 0, anchor.y, width, height);
    r.zoom(2, anchor);
    r.setPose({}, true);
    r.update(0);
    const after = projectToScreen(r.camera, anchor.x, 0, anchor.y, width, height);
    expect(Math.abs(after.x - before.x)).toBeLessThan(25);
    expect(Math.abs(after.y - before.y)).toBeLessThan(25);
  });

  it("zoom is clamped between a close cinematic distance and 1.35x the fit", () => {
    const r = rig();
    r.zoom(1e6);
    expect(r.goal.distance).toBeCloseTo(r.minDistance);
    r.zoom(1e-6);
    expect(r.goal.distance).toBeCloseTo(r.maxDistance);
  });

  it("keeps the eye inside the modelled landscape at wide, low and edge poses", () => {
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.3, 4000);
    const reach = 60;
    const r = new RtsCamera(camera, bounds, flat, reach);
    let pulledIn = 0;
    for (let yaw = 0; yaw < Math.PI * 2; yaw += 0.3) for (const pitch of [0.07, 0.3, 0.78]) for (const tx of [-12, 95, 202]) {
      r.setPose({ yaw, pitch, distance: r.maxDistance, target: { x: tx, y: 65 } }, true);
      r.update(0.016);
      const eye = r.camera.position;
      expect(eye.x).toBeGreaterThanOrEqual(-reach - 1e-6);
      expect(eye.x).toBeLessThanOrEqual(bounds.width + reach + 1e-6);
      expect(eye.z).toBeGreaterThanOrEqual(-reach - 1e-6);
      expect(eye.z).toBeLessThanOrEqual(bounds.height + reach + 1e-6);
      if (r.pose.distance < r.maxDistance - 1) pulledIn++;
    }
    expect(pulledIn).toBeGreaterThan(0);
    // An unconstrained view (centre, steep, inside reach) keeps its distance and its goal.
    r.setPose({ yaw: defaultYaw, pitch: 1.4, distance: 80, target: { x: 95, y: 65 } }, true);
    r.update(0.016);
    expect(r.pose.distance).toBeCloseTo(80);
    expect(r.goal.distance).toBeCloseTo(80);
  });

  it("never puts the eye under the terrain, even at ground level over hills", () => {
    const steep: HeightSampler = (x, y) => 6 * Math.sin(x * 0.2) * Math.sin(y * 0.2) + 6;
    const r = rig(steep);
    r.preset("ground");
    for (let yaw = 0; yaw < Math.PI * 2; yaw += 0.4) {
      r.setPose({ yaw, pitch: 0.07, distance: 9, target: { x: 40 + yaw * 10, y: 50 } }, true);
      r.update(0.016);
      const eye = r.camera.position;
      expect(eye.y).toBeGreaterThanOrEqual(steep(eye.x, eye.z) + 0.59);
    }
  });

  it("presets move towards overhead, angled and ground pitches; follow tracks a moving point", () => {
    const r = rig();
    r.preset("overhead");
    expect(r.goal.pitch).toBeGreaterThan(1.4);
    r.preset("angled");
    expect(r.goal.pitch).toBeCloseTo(0.78);
    r.preset("ground");
    expect(r.goal.pitch).toBeLessThan(0.2);
    expect(r.goal.distance).toBeLessThan(12);
    let point = { x: 30, y: 30 };
    r.follow = () => point;
    for (let i = 0; i < 60; i++) r.update(1 / 30);
    expect(Math.hypot(r.pose.target.x - 30, r.pose.target.y - 30)).toBeLessThan(0.1);
    point = { x: 50, y: 30 };
    for (let i = 0; i < 60; i++) r.update(1 / 30);
    expect(Math.hypot(r.pose.target.x - 50, r.pose.target.y - 30)).toBeLessThan(0.1);
    r.panView(1, 0);
    expect(r.follow).toBeUndefined();
  });

  it("angled and ground presets centre on a focus point (the selected regiment); overhead and fit stay centred", () => {
    const r = rig();
    const before = { ...r.goal.target };
    r.preset("ground");
    expect(r.goal.target).toEqual(before);
    r.preset("ground", { x: 12, y: 70 });
    expect(r.goal.target).toEqual({ x: 12, y: 70 });
    r.preset("angled", { x: 80, y: 20 });
    expect(r.goal.target).toEqual({ x: 80, y: 20 });
    r.preset("ground", { x: -500, y: 40 });
    expect(r.goal.target.x).toBeGreaterThan(-20);
    r.preset("overhead", { x: 12, y: 70 });
    expect(r.goal.target).toEqual({ x: r.bounds.width / 2, y: r.bounds.height / 2 });
  });

  it("General's eye looks along the regiment's facing from behind it, glides there, and still picks the ground", () => {
    for (const heightAt of [flat, hills]) {
      const r = rig(heightAt);
      const unit = { x: 70, y: 60 }, facing = -0.6;
      let pos = { ...unit };
      r.general(unit, facing, () => pos);
      expect(r.glide).toBeCloseTo(presetGlide);
      // The first frame of a glide moves gently (well under the normal ease of 9/s).
      const start = r.pose.distance;
      r.update(1 / 60);
      expect(Math.abs(r.pose.distance - start)).toBeLessThan(Math.abs(generalEye.distance - start) * 0.05);
      for (let i = 0; i < 180; i++) r.update(1 / 60);
      expect(r.glide).toBe(0);
      const eye = r.camera.position;
      // Behind the regiment: the eye is on the far side from its facing, a few units up.
      const fx = Math.cos(facing), fz = Math.sin(facing);
      expect((eye.x - unit.x) * fx + (eye.z - unit.y) * fz).toBeLessThan(-4);
      expect(eye.y - heightAt(eye.x, eye.z)).toBeGreaterThan(2);
      expect(eye.y - heightAt(eye.x, eye.z)).toBeLessThan(6);
      // The regiment is on screen, below centre; the ground pick under it round-trips.
      const screen = projectToScreen(r.camera, unit.x, heightAt(unit.x, unit.y), unit.y, width, height);
      expect(screen.x).toBeGreaterThan(width * 0.3);
      expect(screen.x).toBeLessThan(width * 0.7);
      expect(screen.y).toBeGreaterThan(height / 2);
      expect(screen.y).toBeLessThan(height);
      const { origin, direction } = screenRay(r.camera, screen.x, screen.y, width, height);
      const hit = rayGround(origin, direction, heightAt);
      expect(Math.hypot(hit.x - unit.x, hit.y - unit.y)).toBeLessThan(0.5);
      // Rides along as the regiment advances; a pan hands control back.
      pos = { x: unit.x + 10, y: unit.y };
      for (let i = 0; i < 120; i++) r.update(1 / 60);
      expect(r.pose.target.x).toBeGreaterThan(unit.x + 9);
      // The cut-away subject is the regiment itself, not the look target ahead of it.
      expect(r.subject()).toEqual(pos);
      expect(Math.hypot(r.pose.target.x - pos.x, r.pose.target.y - pos.y)).toBeGreaterThan(generalEye.ahead * 0.9);
      r.panView(1, 0);
      expect(r.follow).toBeUndefined();
      expect(r.subject()).toBeUndefined();
    }
  });

  it("General's eye turns the short way round to the regiment's facing", () => {
    const r = rig();
    r.setPose({ yaw: defaultYaw + 6 * Math.PI }, true);
    r.general({ x: 50, y: 50 }, Math.PI / 2 - 0.2);
    expect(Math.abs(r.goal.yaw - r.pose.yaw)).toBeLessThanOrEqual(Math.PI);
    const want = Math.PI / 2 - 0.2 + Math.PI;
    expect(Math.cos(r.goal.yaw - want)).toBeCloseTo(1);
  });

  it("pose position is the orbit around the target", () => {
    const p = poseToPosition({ target: { x: 10, y: 20 }, distance: 10, yaw: 0, pitch: Math.PI / 2 }, flat);
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(10);
    expect(p.z).toBeCloseTo(20);
  });
});
