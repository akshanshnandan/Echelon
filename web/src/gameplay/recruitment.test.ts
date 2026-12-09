import { describe, expect, it } from "vitest";
import { catalog, sizes, type UnitKind } from "./catalog";
import { legalArmyV3 } from "./rules-v3";
import { completeArmy, pushHistory, recruitBlock, terrainFeatures, unitClass } from "./recruitment";

const cost = (army: readonly UnitKind[]) => army.reduce((sum, kind) => sum + catalog[kind].cost, 0);
const kinds = Object.keys(catalog) as UnitKind[];

describe("recruitBlock", () => {
  const base = { cost: 100, isArtillery: false, filled: 2, size: 4, spend: 200, budget: 460, artilleryCount: 0, cap: 1 };
  it("allows a legal recruit", () => expect(recruitBlock(base)).toBeNull());
  it("explains a full roster unless a slot is being replaced", () => {
    expect(recruitBlock({ ...base, filled: 4 })?.code).toBe("full");
    expect(recruitBlock({ ...base, filled: 4, replacing: { cost: 100, artillery: false } })).toBeNull();
  });
  it("names the exact crown shortfall", () => {
    const block = recruitBlock({ ...base, cost: 300 });
    expect(block?.code).toBe("crowns");
    expect(block?.short).toBe("Need 40 more crowns");
  });
  it("credits the regiment being replaced", () => {
    expect(recruitBlock({ ...base, spend: 400, cost: 155, filled: 4, replacing: { cost: 100, artillery: false } })).toBeNull();
  });
  it("enforces the artillery cap and frees it when replacing a gun", () => {
    expect(recruitBlock({ ...base, isArtillery: true, artilleryCount: 1 })?.code).toBe("artillery");
    expect(recruitBlock({ ...base, isArtillery: true, artilleryCount: 1, filled: 4,
      replacing: { cost: 130, artillery: true } })).toBeNull();
  });
});

describe("completeArmy", () => {
  it("fills an empty army legally for every public size", () => {
    for (const size of sizes) {
      const budget = size * 115;
      const army = completeArmy([], size, budget, 0);
      expect(army).toHaveLength(size);
      expect(legalArmyV3(army, size, budget)).toBe(true);
    }
  });
  it("keeps existing regiments and stays legal from many partial armies", () => {
    let seed = 7;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let trial = 0; trial < 300; trial++) {
      const size = sizes[Math.floor(random() * sizes.length)];
      const budget = size * 80 + Math.floor(random() * size * 85);
      const start: UnitKind[] = [];
      while (start.length < Math.floor(random() * size)) {
        const kind = kinds[Math.floor(random() * kinds.length)];
        const next = [...start, kind];
        if (legalArmyV3(next, size, budget) && cost(next) + (size - next.length) * 80 <= budget) start.push(kind);
        else break;
      }
      const army = completeArmy(start, size, budget, cost(start));
      expect(army.slice(0, start.length)).toEqual(start);
      expect(legalArmyV3(army, size, budget)).toBe(true);
      expect(army).toHaveLength(size);
    }
  });
  it("produces a mixed army rather than one regiment type", () => {
    const army = completeArmy([], 8, 920, 0);
    expect(new Set(army.map(kind => unitClass[kind])).size).toBeGreaterThanOrEqual(3);
  });
  it("stops rather than overspending when crowns run out", () => {
    const army = completeArmy([], 4, 200, 0);
    expect(cost(army)).toBeLessThanOrEqual(200);
    expect(army.length).toBeLessThan(4);
  });
  it("is deterministic", () => expect(completeArmy(["line"], 15, 1725, 100)).toEqual(completeArmy(["line"], 15, 1725, 100)));
});

describe("pushHistory", () => {
  it("copies snapshots and keeps only the newest entries", () => {
    const blue: UnitKind[] = ["line"];
    let history = pushHistory([], { blue });
    blue.push("pike");
    expect(history[0].blue).toEqual(["line"]);
    for (let i = 0; i < 40; i++) history = pushHistory(history, { blue: [kinds[i % kinds.length]] });
    expect(history).toHaveLength(30);
  });
});

describe("terrainFeatures", () => {
  it("summarises the authoritative terrain of each map", () => {
    expect(terrainFeatures(4, "crossroads").map(feature => feature.label)).toEqual(["4 woods", "2 roads"]);
    expect(terrainFeatures(4, "orchard").map(feature => feature.label)).toEqual(["2 woods", "2 marshes", "1 road"]);
  });
});
