// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { archetypes } from "../../gameplay/battlefield-generator";
import { insidePatch } from "../../gameplay/terrain-art";
import type { BattlefieldSetup } from "../types";
import { buildRelief } from "./heightfield";
import { boundaryFence, fenceOffset, fieldDistance, inMeadow, meadowContour, meadowMax, meadowMin, meadowWidth, roadExits, trackHalf, trackOutline, trackSamples } from "./meadow";
import { mulberry, periodicFbm, periodicNoise } from "./noise";
import { planSurround, surroundMargin } from "./placement";
import { planTerrain } from "./plan";

const setup = (over: Partial<BattlefieldSetup> = {}): BattlefieldSetup => ({ size: 25, map: "crossroads", blue: [], red: [], ...over });
const all: BattlefieldSetup[] = [setup(), setup({ map: "orchard", size: 8 }), setup({ size: 4 }),
  ...archetypes.map((archetype, i) => setup({ size: ([4, 8, 15, 25] as const)[i % 4], generated: { seed: 11 + i * 3, archetype } }))];

vi.setConfig({ testTimeout: 60_000 });

describe("pasture margin", () => {
  it("has a bounded, continuous, irregular width", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const widths: number[] = [];
      let previous: number | undefined;
      for (let x = 0; x <= plan.width; x += .5) {
        const w = meadowWidth(plan, x, -3);
        expect(w).toBeGreaterThanOrEqual(meadowMin);
        expect(w).toBeLessThanOrEqual(meadowMax);
        if (previous !== undefined) expect(Math.abs(w - previous)).toBeLessThan(1.2);
        previous = w;
        widths.push(w);
      }
      expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(1.5);
      // Depends only on the nearest boundary point: constant along the outward normal.
      expect(meadowWidth(plan, 20, -2)).toBe(meadowWidth(plan, 20, -15));
    }
  });

  it("contour encloses the field at the margin width, outside the boundary", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const contour = meadowContour(plan);
      expect(contour.length).toBeGreaterThan(40);
      for (const p of contour) {
        const d = fieldDistance(plan, p.x, p.y);
        expect(d).toBeGreaterThanOrEqual(meadowMin - 1e-6);
        expect(d).toBeLessThanOrEqual(meadowMax + 1e-6);
        expect(Math.abs(d - meadowWidth(plan, p.x, p.y))).toBeLessThan(1e-6);
      }
      expect(inMeadow(plan, plan.width / 2, plan.height / 2)).toBe(true);
      expect(inMeadow(plan, -meadowMax - 1, plan.height / 2)).toBe(false);
    }
  });

  it("keeps hedges out of the pasture and trees clear of the boundary", () => {
    for (const s of all) {
      const plan = planTerrain(s), relief = buildRelief(plan);
      const surround = planSurround(plan, relief, 1);
      for (const h of surround.hedges) {
        expect(inMeadow(plan, h.x, h.y)).toBe(false);
        expect(fieldDistance(plan, h.x, h.y)).toBeGreaterThan(3);
      }
      const pastureTrees = surround.trees.filter(t => inMeadow(plan, t.x, t.y));
      for (const t of surround.trees) expect(fieldDistance(plan, t.x, t.y)).toBeGreaterThan(surroundMargin);
      // Only the odd lone tree stands in the pasture.
      expect(pastureTrees.length).toBeLessThan(2 * (plan.width + plan.height) / 30);
    }
  });
});

describe("road track", () => {
  it("is a narrow track inside the authoritative road band and patch, fading at the tips", () => {
    let roads = 0;
    for (const s of all) {
      const plan = planTerrain(s);
      for (const track of plan.roads) {
        roads++;
        const samples = trackSamples(track);
        const { left, right, vertical } = track.band;
        samples.forEach(({ centre, half, fade }, i) => {
          expect(half).toBeLessThanOrEqual(trackHalf);
          expect(fade).toBeGreaterThanOrEqual(0);
          expect(fade).toBeLessThanOrEqual(1);
          const lo = vertical ? Math.min(left[i].x, right[i].x) : Math.min(left[i].y, right[i].y);
          const hi = vertical ? Math.max(left[i].x, right[i].x) : Math.max(left[i].y, right[i].y);
          const c = vertical ? centre.x : centre.y;
          expect(c - half).toBeGreaterThanOrEqual(lo - 1e-6);
          expect(c + half).toBeLessThanOrEqual(hi + 1e-6);
        });
        expect(samples[0].fade).toBe(0);
        expect(samples[samples.length - 1].fade).toBe(0);
        expect(Math.max(...samples.map(s => s.fade))).toBe(1);
        // Drawn narrower than the patch: the patch stays the area of effect.
        const breadth = vertical ? track.patch.rx : track.patch.ry;
        expect(2 * trackHalf).toBeLessThan(breadth);
        const outline = trackOutline(track);
        expect(outline.length).toBe(samples.length * 2);
        const pad = { ...track.patch, rx: track.patch.rx + .05, ry: track.patch.ry + .05 };
        for (const p of outline.filter((_, i) => samples[i % samples.length].fade > 0)) expect(insidePatch(pad, p)).toBe(true);
      }
    }
    expect(roads).toBeGreaterThan(3);
  });
});

describe("boundary fence", () => {
  it("runs just outside the boundary with gaps, clear of road exits, deterministically", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const runs = boundaryFence(plan, mulberry(plan.seed ^ 0xfe7c));
      expect(runs).toEqual(boundaryFence(plan, mulberry(plan.seed ^ 0xfe7c)));
      expect(runs.length).toBeGreaterThan(6);
      const total = runs.reduce((sum, r) => sum + r.length, 0);
      expect(total).toBeLessThan(2 * (plan.width + plan.height) * .85);
      const exits = roadExits(plan);
      for (const run of runs) {
        // Parallel to its edge at the fence offset outside the boundary.
        if (run.vertical) expect([-fenceOffset, plan.width + fenceOffset]).toContain(run.x);
        else expect([-fenceOffset, plan.height + fenceOffset]).toContain(run.y);
        expect(fieldDistance(plan, run.x, run.y)).toBeGreaterThanOrEqual(fenceOffset - 1e-9);
        expect(run.length).toBeGreaterThan(2.5);
        for (const t of [-.5, 0, .5]) {
          const x = run.vertical ? run.x : run.x + t * run.length, y = run.vertical ? run.y + t * run.length : run.y;
          // Never inside the field, never on the road leaving it.
          expect(x < 0 || x > plan.width || y < 0 || y > plan.height).toBe(true);
          for (const e of exits) expect(Math.hypot(e.x - x, e.y - y)).toBeGreaterThan(3);
        }
      }
    }
  });
});

describe("periodic noise", () => {
  it("tiles with its period and stays in range", () => {
    for (let i = 0; i < 50; i++) {
      const x = i * 1.37, y = i * .71;
      expect(periodicNoise(x, y, 8, 5)).toBeCloseTo(periodicNoise(x + 8, y - 16, 8, 5), 9);
      expect(periodicFbm(x, y, 4, 9, 3)).toBeCloseTo(periodicFbm(x - 4, y + 4, 4, 9, 3), 9);
      expect(Math.abs(periodicFbm(x, y, 4, 9, 3))).toBeLessThanOrEqual(1);
    }
  });
});
