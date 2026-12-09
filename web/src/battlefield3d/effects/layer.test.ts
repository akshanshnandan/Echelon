import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Event, Frame, Unit } from "../../gameplay/field";
import type { UnitKind } from "../../gameplay/catalog";
import { qualityPresets, type FrameInput, type Quality } from "../types";
import { createEffectsLayer, smokeVisibility } from "./index";
import { effectAtlasPixels, churnedEarthPixels } from "./textures";

function unit(id: number, kind: UnitKind, x: number, y: number): Unit {
  return { id, side: id < 2 ? "blue" : "red", kind, x, y, facing: 0, alive: 100, killed: 0, wounded: 0, inflictedKilled: 0,
    inflictedWounded: 0, morale: 100, ammo: 10, ready: 0, routing: false, rallied: 0, routed: 0, momentum: 0, lastMove: 0, orders: [] };
}

const frame: Frame = { tick: 0, phase: "battle", objective: null, control: { blue: 0, red: 0 },
  units: [unit(0, "line", 20, 30), unit(1, "siege", 10, 30), unit(2, "line", 40, 30)] };

function layer(quality: Quality) {
  return createEffectsLayer({ setup: { size: 4, blue: ["line", "siege"], red: ["line"] }, settings: qualityPresets[quality], heightAt: () => 0 });
}

function input(tick: number, recent: Event[], camera: THREE.PerspectiveCamera, reduced = false): FrameInput {
  return { frame, tick, recent, overlay: { selected: [], reduced }, time: tick * 0.2, dt: 0.016, camera };
}

function camera(y: number, lookDown: boolean) {
  const c = new THREE.PerspectiveCamera(50, 1.6, 0.1, 500);
  c.position.set(30, y, lookDown ? 30.01 : 70);
  c.lookAt(30, 0, 30);
  c.updateMatrixWorld();
  return c;
}

const events: Event[] = [
  { id: 0, tick: 10, type: "volley", unit: 0, target: 2, point: { x: 20, y: 30 } },
  { id: 1, tick: 10, type: "cannon", unit: 1, target: 2, point: { x: 10, y: 30 } },
];

describe("effects layer", () => {
  it("renders nothing and issues no draw calls without events", () => {
    const fx = layer("high");
    fx.update(input(5, [], camera(12, false)));
    expect(fx.stats()).toMatchObject({ smoke: 0, sparks: 0, dust: 0, projectiles: 0, drawCalls: 0 });
    fx.dispose();
  });

  it("draws combat effects in at most three batched draw calls within budget", () => {
    for (const quality of ["low", "medium", "high"] as Quality[]) {
      const fx = layer(quality);
      const cam = camera(12, false);
      fx.update(input(10.3, events, cam));
      const stats = fx.stats();
      expect(stats.smoke).toBeGreaterThan(0);
      expect(stats.sparks).toBeGreaterThan(0);
      expect(stats.projectiles).toBe(1);
      expect(stats.drawCalls).toBeGreaterThanOrEqual(1);
      expect(stats.drawCalls).toBeLessThanOrEqual(3);
      expect(stats.smoke).toBeLessThanOrEqual(qualityPresets[quality].smokeBudget);
      expect(stats.sparks).toBeLessThanOrEqual(qualityPresets[quality].sparkBudget);
      const meshes = fx.object.children.filter(child => child.visible);
      expect(meshes.length).toBe(stats.drawCalls);
      fx.dispose();
    }
  });

  it("caps smoke opacity and thins it from a high overhead camera", () => {
    expect(smokeVisibility(camera(90, true))).toBeLessThan(smokeVisibility(camera(10, false)) * 0.5);
    const fx = layer("high");
    fx.update(input(14, events, camera(12, false)));
    const particles = fx.object.getObjectByName("effects-particles") as THREE.Mesh;
    const colors = (particles.geometry as THREE.InstancedBufferGeometry).getAttribute("iColor").array as Float32Array;
    const misc = (particles.geometry as THREE.InstancedBufferGeometry).getAttribute("iMisc").array as Float32Array;
    const count = (particles.geometry as THREE.InstancedBufferGeometry).instanceCount;
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) if (misc[i * 2 + 1] < 2) expect(colors[i * 4 + 3]).toBeLessThanOrEqual(0.3 + 1e-6);
    fx.dispose();
  });

  it("clears effects on a backwards replay seek", () => {
    const fx = layer("medium");
    const cam = camera(12, false);
    fx.update(input(12, events, cam));
    expect(fx.stats().smoke).toBeGreaterThan(0);
    fx.update(input(4, [], cam));
    expect(fx.stats()).toMatchObject({ smoke: 0, sparks: 0, dust: 0, projectiles: 0, drawCalls: 0 });
    fx.dispose();
  });

  it("builds soft procedural textures", () => {
    const atlas = effectAtlasPixels(32);
    expect(atlas.length).toBe(64 * 32 * 4);
    const alphaAt = (x: number, y: number) => atlas[(y * 64 + x) * 4 + 3];
    expect(alphaAt(16, 16)).toBeGreaterThan(100);
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(48, 16)).toBeGreaterThan(200);
    expect(churnedEarthPixels(16).length).toBe(16 * 16 * 4);
  });
});
