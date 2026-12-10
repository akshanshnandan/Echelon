// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createCutawayUniforms, cutawayDefaults, cutawayDiscards, cutawayFragment, cutawayFragmentHead, cutawayWeight, ditherThreshold, setCutaway, sightTarget } from "./cutaway";

// Camera 14 units from a target on flat ground at y = 0, pitch ~.32 rad (the live 8v8 case).
const target = { x: 0, y: 0, z: 0 };
const pitch = .32, distance = 14;
const camera = { x: 0, y: Math.sin(pitch) * distance, z: Math.cos(pitch) * distance };

describe("tree cut-away predicate", () => {
  it("fully cuts tree fragments around the focus, including crowns and trunks", () => {
    for (const p of [{ x: 0, y: .1, z: 0 }, { x: 2, y: 1.5, z: -1 }, { x: -2.5, y: .6, z: 1 }, { x: 0, y: 1.8, z: -2.9 }])
      expect(cutawayWeight(p, camera, target)).toBeCloseTo(1, 5);
  });

  it("leaves trees well to the side of the sight line alone, with a smooth 1-unit edge", () => {
    const r = cutawayDefaults.radius + cutawayDefaults.widen;
    expect(cutawayWeight({ x: r + 1, y: 1, z: 0 }, camera, target)).toBe(0);
    expect(cutawayWeight({ x: -6.5, y: 1, z: 6 }, camera, target)).toBe(0);
    const edge = cutawayWeight({ x: r, y: 1, z: 0 }, camera, target);
    expect(edge).toBeGreaterThan(.3);
    expect(edge).toBeLessThan(.7);
    // Monotone fall-off across the edge.
    let previous = 1;
    for (let x = r - .6; x <= r + .6; x += .1) {
      const w = cutawayWeight({ x, y: 1, z: 0 }, camera, target);
      expect(w).toBeLessThanOrEqual(previous + 1e-9);
      previous = w;
    }
  });

  it("only cuts what rises into the sight line further from the focus", () => {
    // 9 units back toward the camera the sight line is ~2.8 above ground: a 2-unit tree there
    // does not hide the focus and stays; something poking into the line is cut.
    const t = 9 / Math.hypot(camera.x, camera.z);
    const lineY = camera.y * t, z = camera.z * t;
    expect(cutawayWeight({ x: 0, y: 1.2, z }, camera, target)).toBe(0);
    expect(cutawayWeight({ x: 1, y: lineY + .2, z }, camera, target)).toBeCloseTo(1, 5);
  });

  it("widens towards the focus so a whole regiment frontage stays clear, but stays narrow by the camera", () => {
    // 6 units either side of the focus (a 12-unit frontage seen from General's eye) is cut...
    expect(cutawayWeight({ x: 6, y: 1, z: 0 }, camera, target)).toBeCloseTo(1, 5);
    expect(cutawayWeight({ x: -6, y: 2, z: .5 }, camera, target)).toBeCloseTo(1, 5);
    // ...while the same offset next to the camera, high in the sight line, is left standing.
    expect(cutawayWeight({ x: 6, y: camera.y, z: camera.z * .95 }, camera, target)).toBe(0);
    // The GLSL mirrors the widening, read from a uniform so a custom widen reaches the shader too.
    expect(cutawayFragment).toContain("uCutParams.x + uCutWiden * (1. - cutT)");
    expect(cutawayFragmentHead).toContain("uniform float uCutWiden;");
    expect(createCutawayUniforms().uCutWiden.value).toBe(cutawayDefaults.widen);
    const custom = createCutawayUniforms({ widen: 1, radius: 2 });
    expect(custom.uCutWiden.value).toBe(1);
    expect(custom.uCutParams.value.x).toBe(2);
    // A narrower custom capsule leaves the frontage edge standing in the reference as well.
    expect(cutawayWeight({ x: 6, y: 1, z: 0 }, camera, target, { widen: 1, radius: 2 })).toBe(0);
  });

  it("cuts anything within ~4 units of the camera", () => {
    expect(cutawayWeight({ x: camera.x + 2, y: camera.y - 1.5, z: camera.z }, camera, target)).toBeCloseTo(1, 5);
    expect(cutawayWeight({ x: camera.x + 6, y: 0, z: camera.z + 2 }, camera, target)).toBe(0);
  });

  it("switches off as the camera pulls back past ~45 units", () => {
    const far = { x: 0, y: Math.sin(pitch) * 60, z: Math.cos(pitch) * 60 };
    expect(cutawayWeight({ x: 0, y: .5, z: 0 }, far, target)).toBe(0);
    const mid = { x: 0, y: Math.sin(pitch) * 43, z: Math.cos(pitch) * 43 };
    const w = cutawayWeight({ x: 0, y: .5, z: 0 }, mid, target);
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(1);
    const uniforms = createCutawayUniforms();
    setCutaway(uniforms, far, target);
    expect(uniforms.uCutParams.value.w).toBe(0);
    setCutaway(uniforms, camera, target);
    expect(uniforms.uCutParams.value.w).toBe(1);
    expect(uniforms.uCutTarget.value.toArray()).toEqual([0, 0, 0]);
  });

  it("dithers: weight w discards about a fraction w of a 4x4 tile, all at 1, none at 0", () => {
    const discarded = (w: number) => {
      let n = 0;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (cutawayDiscards(w, x, y)) n++;
      return n;
    };
    expect(discarded(0)).toBe(0);
    expect(discarded(1)).toBe(16);
    expect(discarded(.5)).toBe(8);
    expect(ditherThreshold(4, 4)).toBe(ditherThreshold(0, 0));
  });

  it("finds where the view ray meets the ground", () => {
    const ground = (x: number, z: number) => .3 * Math.sin(x * .2) + .1 * z * 0;
    const direction = { x: 0, y: -Math.sin(pitch), z: -Math.cos(pitch) };
    const hit = sightTarget({ x: 0, y: camera.y + .1, z: camera.z }, direction, ground);
    expect(Math.abs(hit.y - ground(hit.x, hit.z))).toBeLessThan(1e-9);
    expect(hit.z).toBeGreaterThan(-1);
    expect(hit.z).toBeLessThan(1);
    // Looking at the sky falls back to a point ahead on the ground.
    const sky = sightTarget({ x: 0, y: 5, z: 0 }, { x: 0, y: .3, z: -1 }, ground);
    expect(sky.z).toBeCloseTo(-30, 5);
  });
});
