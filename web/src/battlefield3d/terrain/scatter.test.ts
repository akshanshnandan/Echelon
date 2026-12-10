// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { archetypes } from "../../gameplay/battlefield-generator";
import type { BattlefieldSetup } from "../types";
import { scatterGeometry } from "./clutter";
import { trackHalf } from "./meadow";
import { ground, insideShrunk, planTerrain } from "./plan";
import { maxScale, openScatterMaxHeight, placeOpenScatter, placeUndergrowth, scatterHeight, trackDistance, type ScatterKind } from "./scatter";

const setup = (over: Partial<BattlefieldSetup> = {}): BattlefieldSetup => ({ size: 25, map: "crossroads", blue: [], red: [], ...over });
const all: BattlefieldSetup[] = [setup(), setup({ map: "orchard", size: 8 }),
  ...archetypes.map((archetype, i) => setup({ size: ([4, 8, 15, 25] as const)[i % 4], generated: { seed: 11 + i * 3, archetype } }))];

vi.setConfig({ testTimeout: 60_000 });

describe("ground scatter (visual only)", () => {
  it("keeps open-ground scenery on open ground or road verges, inside the field and off the cart track", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const items = placeOpenScatter(plan, 1);
      expect(items.length).toBeGreaterThan(200);
      for (const item of items) {
        expect(["tussock", "flowers", "stone"]).toContain(item.kind);
        expect(item.x).toBeGreaterThan(0); expect(item.y).toBeGreaterThan(0);
        expect(item.x).toBeLessThan(plan.width); expect(item.y).toBeLessThan(plan.height);
        expect(["open", "road"]).toContain(ground(plan, item));
        if (plan.roads.length) expect(trackDistance(plan, item.x, item.y)).toBeGreaterThan(trackHalf);
      }
    }
  });

  it("never stands tall enough to hide a soldier", () => {
    for (const kind of ["tussock", "flowers", "stone"] as ScatterKind[]) {
      expect(scatterHeight[kind] * maxScale(kind)).toBeLessThanOrEqual(openScatterMaxHeight);
      const geometry = scatterGeometry(kind);
      geometry.computeBoundingBox();
      expect(geometry.boundingBox!.max.y).toBeLessThanOrEqual(scatterHeight[kind] + .005);
    }
    const shrub = scatterGeometry("shrub");
    shrub.computeBoundingBox();
    expect(shrub.boundingBox!.max.y).toBeLessThanOrEqual(scatterHeight.shrub * 1.15);
  });

  it("keeps each clump within its triangle budget (thousands are instanced per field)", () => {
    const budget: Record<ScatterKind, number> = { tussock: 28, flowers: 90, stone: 36, shrub: 60 };
    for (const kind of Object.keys(budget) as ScatterKind[]) {
      const geometry = scatterGeometry(kind);
      const triangles = (geometry.index ? geometry.index.count : geometry.getAttribute("position").count) / 3;
      expect(triangles, kind).toBeGreaterThan(0);
      expect(triangles, kind).toBeLessThanOrEqual(budget[kind]);
    }
  });

  it("keeps undergrowth inside the woods ellipses, thickest along their edges", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const items = placeUndergrowth(plan, 1);
      const woods = plan.patches.filter(p => p.kind === "woods");
      // A wood wholly under an earlier patch (e.g. marsh) is not woods ground, so it gets none.
      const visible = woods.filter(p => ground(plan, p) === "woods");
      if (plan.orchard || !visible.length) { expect(items).toEqual([]); continue; }
      expect(items.length).toBeGreaterThan(visible.length * 5);
      let edge = 0;
      for (const item of items) {
        expect(item.kind).toBe("shrub");
        expect(ground(plan, item)).toBe("woods");
        const home = woods.find(p => insideShrunk(p, item.x, item.y, .3 * item.scale));
        expect(home).toBeDefined();
        if (Math.hypot((item.x - home!.x) / home!.rx, (item.y - home!.y) / home!.ry) > .72) edge++;
      }
      expect(edge / items.length).toBeGreaterThan(.4);
    }
  });

  it("is deterministic and scales with the foliage setting", () => {
    const plan = planTerrain(setup({ generated: { seed: 7, archetype: "river" } }));
    expect(placeOpenScatter(plan, 1)).toEqual(placeOpenScatter(plan, 1));
    expect(placeOpenScatter(plan, .45).length).toBeLessThan(placeOpenScatter(plan, 1).length * .7);
    expect(placeUndergrowth(plan, .45).length).toBeLessThanOrEqual(placeUndergrowth(plan, 1).length);
    expect(placeOpenScatter(plan, 0)).toEqual([]);
  });
});
