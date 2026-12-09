// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { archetypes } from "../../gameplay/battlefield-generator";
import { groundAt } from "../../gameplay/terrain";
import { insidePatch } from "../../gameplay/terrain-art";
import type { BattlefieldSetup } from "../types";
import { buildRelief, makeHeightField } from "./heightfield";
import { boundaryStakes, crownRadius, placeFieldTrees, placePuddles, placeReeds, planSurround, puddleOutline, riverRows, surroundMargin } from "./placement";
import { bandAt, planTerrain } from "./plan";

const setup = (over: Partial<BattlefieldSetup> = {}): BattlefieldSetup => ({ size: 25, map: "crossroads", blue: [], red: [], ...over });
const river = setup({ generated: { seed: 7, archetype: "river" } });
const all: BattlefieldSetup[] = [setup(), setup({ map: "orchard", size: 8 }),
  ...archetypes.map((archetype, i) => setup({ size: ([4, 8, 15, 25] as const)[i % 4], generated: { seed: 11 + i * 3, archetype } }))];

// These sweep every archetype at full field size; allow for a busy machine.
vi.setConfig({ testTimeout: 60_000 });

describe("terrain heightfield", () => {
  it("is deterministic", () => {
    const a = makeHeightField(river), b = makeHeightField(river);
    for (let i = 0; i < 200; i++) {
      const x = (i * 37.3) % 190, y = (i * 17.9) % 130;
      expect(a(x, y)).toBe(b(x, y));
    }
  });

  it("stays gentle and bounded inside the boundary, with bigger hills outside", () => {
    for (const s of all) {
      const plan = planTerrain(s), relief = buildRelief(plan);
      let maxOutside = 0;
      for (let y = 0; y <= plan.height; y += 1.7) for (let x = 0; x <= plan.width; x += 1.7) {
        const h = relief.ground(x, y);
        expect(Math.abs(h)).toBeLessThanOrEqual(1.2);
        const slope = Math.hypot(relief.ground(x + .5, y) - h, relief.ground(x, y + .5) - h) / .5;
        expect(slope).toBeLessThan(.45);
      }
      for (let a = 0; a < Math.PI * 2; a += .2) {
        const x = plan.width / 2 + Math.cos(a) * (plan.width / 2 + plan.ext * .7), y = plan.height / 2 + Math.sin(a) * (plan.height / 2 + plan.ext * .7);
        maxOutside = Math.max(maxOutside, relief.ground(x, y));
      }
      expect(maxOutside).toBeGreaterThan(3);
    }
  });

  it("flattens under roads and sinks water only slightly", () => {
    const plan = planTerrain(river), relief = buildRelief(plan);
    for (const track of plan.roads) for (const p of track.band.centre.slice(6, -6)) {
      const across = track.band.vertical ? [1, 0] : [0, 1];
      const d = relief.uncarved(p.x + across[0], p.y + across[1]) - relief.uncarved(p.x - across[0], p.y - across[1]);
      expect(Math.abs(d) / 2).toBeLessThan(.12);
    }
    const marsh = plan.river!.patch;
    for (let y = marsh.y - marsh.ry * .9; y < marsh.y + marsh.ry * .9; y += 2) {
      const { centre, half } = plan.river!.strip(y);
      if (half <= 0) continue;
      // Road crossings are embanked (or bridged), so open water is only checked on marsh ground.
      if (plan.patches.some(p => p.kind === "road" && insidePatch({ ...p, rx: p.rx + 2, ry: p.ry + 2 }, { x: centre, y }))) continue;
      expect(relief.uncarved(centre, y) - relief.ground(centre, y)).toBeLessThanOrEqual(.25);
      expect(relief.waterLevel(y)).toBeGreaterThan(relief.ground(centre, y));
    }
  });
});

describe("terrain placement", () => {
  it("puts trees only inside woods patches, crowns included", () => {
    for (const s of all) {
      const plan = planTerrain(s);
      const trees = placeFieldTrees(plan, 1);
      // Woods wholly overdrawn by later patches have no woods ground, hence no trees.
      if (plan.patches.some(p => p.kind === "woods" && groundAt(plan.patches, p) === "woods")) expect(trees.length).toBeGreaterThan(10);
      for (const tree of trees) {
        // Playable woods stay low and readable (soldiers are ~.42 tall).
        expect(tree.height).toBeLessThanOrEqual(2.0);
        const r = crownRadius(tree);
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          const point = { x: tree.x + Math.cos(a) * r * .99, y: tree.y + Math.sin(a) * r * .99 };
          expect(groundAt(plan.patches, point)).toBe("woods");
        }
      }
    }
  });

  it("scales tree and reed density with foliage", () => {
    const plan = planTerrain(setup({ generated: { seed: 3, archetype: "forest" } }));
    expect(placeFieldTrees(plan, .45).length).toBeLessThan(placeFieldTrees(plan, 1).length * .7);
    const marsh = planTerrain(setup({ generated: { seed: 3, archetype: "marshland" } }));
    const puddles = placePuddles(marsh);
    expect(placeReeds(marsh, puddles, .45).length).toBeLessThan(placeReeds(marsh, puddles, 1).length * .7);
  });

  it("keeps water and reeds inside marsh patches", () => {
    for (const s of all) {
      const plan = planTerrain(s), relief = buildRelief(plan);
      const puddles = placePuddles(plan);
      const marshes = plan.patches.filter(p => p.kind === "marsh");
      if (marshes.length) expect(puddles.length).toBeGreaterThan(0);
      for (const puddle of puddles) for (const point of puddleOutline(puddle)) {
        expect(groundAt(plan.patches, point)).toBe("marsh");
      }
      for (const row of riverRows(plan, relief)) for (const point of [row.left, row.right]) {
        expect(insidePatch(plan.river!.patch, point)).toBe(true);
        // Open water never lies on road ground except under a bridge.
        if (groundAt(plan.patches, point) === "road")
          expect(relief.bridges.some(b => Math.abs(point.x - b.x) <= b.halfLength && Math.abs(point.y - b.y) <= b.halfWidth)).toBe(true);
      }
      for (const reed of placeReeds(plan, puddles, 1)) expect(groundAt(plan.patches, reed)).toBe("marsh");
    }
  });

  it("renders a river with bridges where roads cross, inside the road band", () => {
    const plan = planTerrain(river), relief = buildRelief(plan);
    expect(plan.river).toBeDefined();
    expect(riverRows(plan, relief).length).toBeGreaterThan(50);
    expect(relief.bridges.length).toBe(3);
    for (const b of relief.bridges) {
      const track = plan.roads.find(t => !t.band.vertical && insidePatch(t.patch, b))!;
      expect(track).toBeDefined();
      for (const x of [b.x - b.halfLength, b.x, b.x + b.halfLength]) {
        const band = bandAt(track, x)!;
        expect(Math.abs(b.y - band.centre) + b.halfWidth).toBeLessThanOrEqual(band.half + .05);
        for (const y of [b.y - b.halfWidth, b.y + b.halfWidth]) expect(insidePatch(track.patch, { x, y })).toBe(true);
      }
      // Figures stand on the deck, above the water.
      expect(relief.standing(b.x, b.y)).toBeGreaterThan(relief.waterLevel(b.y) + .1);
    }
  });

  it("keeps road tracks inside their bands and ellipses", () => {
    const plan = planTerrain(setup());
    expect(plan.roads.length).toBe(2);
    for (const { patch, band } of plan.roads) for (const p of [...band.left, ...band.right]) expect(insidePatch(patch, p, 1e-4)).toBe(true);
  });

  it("builds no features on the legacy open field", () => {
    const plan = planTerrain(setup({ map: undefined }));
    const relief = buildRelief(plan);
    expect(plan.patches).toEqual([]);
    expect(plan.roads).toEqual([]);
    expect(placeFieldTrees(plan, 1)).toEqual([]);
    expect(placePuddles(plan)).toEqual([]);
    expect(placeReeds(plan, [], 1)).toEqual([]);
    expect(riverRows(plan, relief)).toEqual([]);
    expect(relief.bridges).toEqual([]);
  });

  it("keeps the landscape ring clear of the battlefield", () => {
    const plan = planTerrain(river), relief = buildRelief(plan);
    const ring = planSurround(plan, relief, 1);
    expect(ring.trees.length).toBeGreaterThan(50);
    expect(ring.buildings.some(b => b.kind === "church")).toBe(true);
    const outside = (x: number, y: number, m: number) => x < -m || y < -m || x > plan.width + m || y > plan.height + m;
    for (const t of ring.trees) expect(outside(t.x, t.y, surroundMargin)).toBe(true);
    for (const b of ring.buildings) expect(outside(b.x, b.y, surroundMargin)).toBe(true);
    for (const h of ring.hedges) for (const k of [-.5, .5]) {
      const x = h.vertical ? h.x : h.x + k * h.length, y = h.vertical ? h.y + k * h.length : h.y;
      expect(outside(x, y, 3)).toBe(true);
    }
    for (const s of boundaryStakes(plan)) expect(s.x === 0 || s.y === 0 || Math.abs(s.x - plan.width) < 1e-9 || Math.abs(s.y - plan.height) < 1e-9).toBe(true);
  });
});
