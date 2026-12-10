// Opening command view (M-A4): the 3D camera opens on the player's own army, from behind, framed
// clear of the HUD bands, close enough to read soldiers instead of markers.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Side, Unit } from "../gameplay/field";
import { applyPose, armyView, framePoints, RtsCamera } from "./camera";
import type { HeightSampler } from "./types";
import { openingPlan } from "./view3d";

const flat: HeightSampler = () => 0;
const hills: HeightSampler = (x, y) => 1.6 * Math.sin(x * 0.11) * Math.cos(y * 0.09) + 0.8;
const bounds = { width: 128, height: 83 };

const unit = (id: number, side: Side, x: number, y: number, alive = true) =>
  ({ id, side, kind: "line", x, y, facing: side === "blue" ? 0 : Math.PI, alive } as unknown as Unit);
/** An 8v8 deployment like crossroads: Blue in two lines on the west, Red on the east. */
function deployment(): Unit[] {
  const units: Unit[] = [];
  for (let i = 0; i < 8; i++) units.push(unit(i, "blue", 26 + (i % 2) * 7, 18 + Math.floor(i / 2) * 14));
  for (let i = 0; i < 8; i++) units.push(unit(8 + i, "red", 102 - (i % 2) * 7, 18 + Math.floor(i / 2) * 14));
  return units;
}

function project(camera: THREE.PerspectiveCamera, x: number, y: number, heightAt: HeightSampler) {
  return new THREE.Vector3(x, heightAt(x, y) + 0.2, y).project(camera);
}

describe("opening view plan", () => {
  it("frames every living regiment of the player's side, padded, and looks towards the enemy", () => {
    const units = deployment();
    units[3] = { ...units[3], alive: 0 } as unknown as Unit;
    const blue = openingPlan(units, "blue")!;
    expect(Math.abs(blue.toward)).toBeLessThan(0.05); // east, towards Red
    expect(blue.points).toHaveLength(7 * 4 + 1);
    for (const u of units.filter(u => u.side === "blue" && u.alive)) {
      const around = blue.points.filter(p => Math.abs(p.x - u.x) < 5 && Math.abs(p.y - u.y) < 5);
      expect(around.length).toBeGreaterThanOrEqual(4);
    }
    const red = openingPlan(units, "red")!;
    expect(Math.abs(Math.abs(red.toward) - Math.PI)).toBeLessThan(0.05); // west, towards Blue
    expect(openingPlan(units.filter(u => u.side === "red"), "blue")).toBeUndefined();
  });
});

describe("framePoints", () => {
  for (const heightAt of [flat, hills]) {
    it(`fits the points inside an off-centre window, tightly and centred (${heightAt === flat ? "flat" : "hills"})`, () => {
      const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.3, 4000);
      const points = openingPlan(deployment(), "blue")!.points;
      const yaw = Math.PI, pitch = armyView.pitch, w = armyView.window;
      const { target, distance } = framePoints(camera, points, yaw, pitch, heightAt, w, { min: 5, max: 400 });
      const extent = (d: number) => {
        applyPose(camera, { target, distance: d, yaw, pitch }, heightAt);
        const ps = points.map(p => project(camera, p.x, p.y, heightAt));
        return { minX: Math.min(...ps.map(p => p.x)), maxX: Math.max(...ps.map(p => p.x)), minY: Math.min(...ps.map(p => p.y)), maxY: Math.max(...ps.map(p => p.y)) };
      };
      const e = extent(distance);
      expect(e.minX).toBeGreaterThanOrEqual(w.left - 0.01);
      expect(e.maxX).toBeLessThanOrEqual(w.right + 0.01);
      expect(e.minY).toBeGreaterThanOrEqual(w.bottom - 0.01);
      expect(e.maxY).toBeLessThanOrEqual(w.top + 0.01);
      // Centred in the window on both axes, and tight on at least one: 10% closer no longer fits.
      expect(Math.abs((e.minY + e.maxY) / 2 - (w.bottom + w.top) / 2)).toBeLessThan(0.04);
      expect(Math.abs((e.minX + e.maxX) / 2 - (w.left + w.right) / 2)).toBeLessThan(0.04);
      const near = extent(distance * 0.9);
      expect(near.minX < w.left || near.maxX > w.right || near.minY < w.bottom || near.maxY > w.top).toBe(true);
    });
  }
});

describe("RtsCamera.frameArmy", () => {
  for (const [label, aspect] of [["16:9 desktop", 16 / 9], ["390x844 portrait", 390 / 844]] as const) {
    for (const side of ["blue", "red"] as const) {
      it(`opens behind the ${side} army, its centre on screen inside the canvas, at reading distance (${label})`, () => {
        const camera = new THREE.PerspectiveCamera(42, aspect, 0.3, 4000);
        const rig = new RtsCamera(camera, bounds, hills);
        const units = deployment();
        const plan = openingPlan(units, side)!;
        rig.frameArmy(plan.points, plan.toward, true);
        rig.update(0);
        const own = units.filter(u => u.side === side), enemy = units.filter(u => u.side !== side);
        const shown = own.map(u => project(camera, u.x, u.y, hills));
        // Every regiment is inside the canvas (which sits between the top bar and the bottom HUD),
        // off its bottom and top edges, whether or not the wings run off the sides.
        for (const p of shown) {
          expect(p.y).toBeGreaterThan(-0.82);
          expect(p.y).toBeLessThan(0.85);
        }
        // The army is centred across the screen, and its middle regiments are on screen.
        const cy = own.reduce((s, u) => s + u.y, 0) / own.length;
        const centre = project(camera, own.reduce((s, u) => s + u.x, 0) / own.length, cy, hills);
        expect(Math.abs(centre.x)).toBeLessThan(0.1);
        const middle = own.filter(u => Math.abs(u.y - cy) < 8).map(u => project(camera, u.x, u.y, hills));
        expect(middle.length).toBeGreaterThan(0);
        for (const p of middle) expect(Math.abs(p.x)).toBeLessThanOrEqual(0.95);
        // The near edge of the army is anchored low in the window: no empty foreground.
        expect(Math.min(...shown.map(p => p.y))).toBeLessThan(armyView.window.bottom + 0.35);
        // Looking from behind the army towards the enemy: the enemy is further up the screen.
        const mean = (list: Unit[]) => list.reduce((s, u) => s + project(camera, u.x, u.y, hills).y, 0) / list.length;
        expect(mean(enemy)).toBeGreaterThan(mean(own));
        expect(rig.pose.pitch).toBeCloseTo(armyView.pitch, 5);
        expect(rig.pose.distance).toBeLessThanOrEqual(Math.min(rig.fit(), armyView.maxDistance * Math.sqrt(Math.max(1, 16 / 9 / aspect))) + 1e-6);
        expect(rig.pose.distance).toBeLessThan(rig.fit() * 0.75);
      });
    }
  }

  it("fits a compact army whole, closer than the distance cap", () => {
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.3, 4000);
    const rig = new RtsCamera(camera, bounds, flat);
    const units = [unit(0, "blue", 30, 36), unit(1, "blue", 30, 42), unit(2, "blue", 36, 39), unit(3, "red", 100, 40)];
    const plan = openingPlan(units, "blue")!;
    rig.frameArmy(plan.points, plan.toward, true);
    rig.update(0);
    expect(rig.pose.distance).toBeLessThan(armyView.maxDistance);
    for (const u of units.slice(0, 3)) {
      const p = project(camera, u.x, u.y, flat);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(0.86);
      expect(p.y).toBeGreaterThan(armyView.window.bottom);
      expect(p.y).toBeLessThan(armyView.window.top);
    }
  });

  it("glides there when not immediate, and falls back to the field view with no army", () => {
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.3, 4000);
    const rig = new RtsCamera(camera, bounds, flat);
    rig.preset("reset"); rig.update(0);
    const plan = openingPlan(deployment(), "blue")!;
    rig.frameArmy(plan.points, plan.toward);
    expect(rig.glide).toBeGreaterThan(0);
    expect(rig.goal.distance).toBeLessThan(rig.pose.distance);
    rig.frameArmy([], 0);
    expect(rig.goal.distance).toBeCloseTo(rig.fit(), 5);
  });
});
