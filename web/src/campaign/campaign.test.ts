// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scriptedOrderSet } from "./ai";
import { analyticBridge } from "./bridge";
import { createCampaign, resolveTurn, stateDigest } from "./campaign";
import { canonicalJson } from "./digest";
import { fiveCrowns, validateScenario } from "./map";
import { army, fresh, placeArmy, withRelation } from "./test-fixtures";
import { armyStrength, relation } from "./world";
import type { CampaignState, Order, OrderSet } from "./types";

const turn = (state: CampaignState, orders: OrderSet = {}) => resolveTurn(state, orders, analyticBridge);
const types = (result: ReturnType<typeof turn>) => result.events.map(e => e.type);
const owner = (state: CampaignState, province: string) => state.provinces.find(p => p.id === province)!.owner;

function scripted(seed: number, turns: number) {
  let state = createCampaign(seed);
  const digests: string[] = [];
  const events: string[] = [];
  for (let i = 0; i < turns; i++) {
    const result = turn(state, scriptedOrderSet(state));
    state = result.state;
    digests.push(result.digest);
    events.push(...result.events.map(e => e.text));
  }
  return { state, digests, events };
}

describe("the Five Crowns scenario", () => {
  it("is a valid fictional map with 5 nations and 25 provinces", () => {
    expect(validateScenario(fiveCrowns)).toEqual([]);
    expect(fiveCrowns.nations).toHaveLength(5);
    expect(fiveCrowns.provinces).toHaveLength(25);
    expect(fiveCrowns.provinces.filter(p => p.fortress > 0).length).toBeGreaterThanOrEqual(5);
    expect(new Set(fiveCrowns.provinces.map(p => p.terrain))).toEqual(new Set(["plains", "hills", "forest", "marsh", "mountains"]));
  });

  it("detects broken scenarios", () => {
    const broken = structuredClone(fiveCrowns);
    broken.provinces[0].adjacent.push(broken.provinces[0].id);
    broken.owners.valdheim = "brenn";
    expect(validateScenario(broken)).toEqual(expect.arrayContaining(["frostmere is adjacent to itself", "valdoria does not own its capital"]));
  });

  it("creates the same starting state for the same seed and rejects bad seeds", () => {
    expect(stateDigest(createCampaign(7))).toBe(stateDigest(createCampaign(7)));
    expect(createCampaign(7)).toMatchObject({ campaignVersion: 1, turn: 1, nextArmyId: 11 });
    expect(() => createCampaign(-1)).toThrow();
    expect(() => createCampaign(1.5)).toThrow();
    expect(() => createCampaign(7, "no-such-map")).toThrow();
  });
});

describe("deterministic turn resolution", () => {
  it("gives the same digests and events for the same seed and orders", () => {
    const a = scripted(11, 10), b = scripted(11, 10);
    expect(a.digests).toEqual(b.digests);
    expect(a.events).toEqual(b.events);
    expect(scripted(12, 10).digests[9]).not.toBe(a.digests[9]);
  });

  it("does not depend on the key order of the submitted orders and does not modify its input", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const before = canonicalJson(state);
    const move: Order = { type: "move", army: 10, path: ["brennholt"] };
    const recruit: Order = { type: "recruit", province: "brennholt", kind: "line" };
    const x = turn(state, { valdoria: [move], brenn: [recruit] });
    const y = turn(state, { brenn: [recruit], valdoria: [move] });
    expect(x.digest).toBe(y.digest);
    expect(canonicalJson(state)).toBe(before);
    expect(x.digest).toBe(stateDigest(x.state));
  });
});

describe("battles, retreats and sieges", () => {
  it("fights a field battle and sends the loser back where it came from", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const result = turn(state, { valdoria: [{ type: "move", army: 10, path: ["brennholt"] }] });
    const battle = result.events.find(e => e.type === "battle")!;
    expect(battle).toMatchObject({ province: "brennholt", nation: "brenn" });
    expect(battle.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(army(result.state, 10)?.location).toBe("ashford");
    expect(types(result)).toContain("retreat");
    expect(armyStrength(army(result.state, 10)!)).toBeLessThan(armyStrength(army(state, 10)!));
    expect(armyStrength(army(result.state, 1)!)).toBeLessThan(armyStrength(army(state, 1)!));
    expect(owner(result.state, "brennholt")).toBe("brenn");
  });

  it("makes a beaten army with nowhere to retreat surrender", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const lost = placeArmy(state, "valdoria", "seravel", ["light"]);
    const result = turn(state, { brenn: [{ type: "move", army: 2, path: ["seravel"] }] });
    expect(types(result)).toContain("surrendered");
    expect(army(result.state, lost.id)).toBeUndefined();
    expect(owner(result.state, "seravel")).toBe("brenn");
  });

  it("makes hostile armies that swap provinces meet instead of passing through each other", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const result = turn(state, {
      valdoria: [{ type: "move", army: 10, path: ["brennholt"] }],
      brenn: [{ type: "move", army: 1, path: ["ashford"] }],
    });
    expect(types(result).filter(t => t === "intercepted")).toHaveLength(1);
    expect(types(result).filter(t => t === "battle")).toHaveLength(1);
  });

  it("captures an unfortified province at once and besieges a fortress until it falls", () => {
    const open = withRelation(fresh(), "valdoria", "brenn", "war");
    placeArmy(open, "valdoria", "tallow", ["line"]);
    expect(owner(turn(open).state, "tallow")).toBe("valdoria");

    let state = withRelation(fresh(), "valdoria", "brenn", "war");
    placeArmy(state, "valdoria", "highcairn", ["line"]);
    const progress: (number | null)[] = [];
    for (let i = 0; i < 3; i++) {
      state = turn(state).state;
      progress.push(state.provinces.find(p => p.id === "highcairn")!.siege?.progress ?? null);
    }
    expect(progress).toEqual([1, 2, null]);
    expect(owner(state, "highcairn")).toBe("valdoria");

    // Artillery doubles siege progress.
    let guns = withRelation(fresh(), "valdoria", "brenn", "war");
    placeArmy(guns, "valdoria", "highcairn", ["line", "field"]);
    guns = turn(guns).state;
    expect(owner(guns, "highcairn")).toBe("brenn");
    const fallen = turn(guns);
    expect(owner(fallen.state, "highcairn")).toBe("valdoria");
    expect(types(fallen)).toContain("captured");
  });

  it("lifts a siege when the besieger leaves", () => {
    let state = withRelation(fresh(), "valdoria", "brenn", "war");
    const besieger = placeArmy(state, "valdoria", "highcairn", ["line"]);
    state = turn(state).state;
    const lifted = turn(state, { valdoria: [{ type: "move", army: besieger.id, path: ["valdheim"] }] });
    expect(lifted.state.provinces.find(p => p.id === "highcairn")!.siege).toBeNull();
    expect(types(lifted)).toContain("siege-lifted");
  });

  it("eliminates a nation that loses its last province", () => {
    const state = withRelation(fresh(), "corvane", "thalor", "war");
    for (const p of state.provinces) if (p.owner === "thalor" && p.id !== "coldharbor") p.owner = "corvane";
    state.armies = state.armies.filter(a => a.owner !== "thalor");
    placeArmy(state, "corvane", "coldharbor", ["line", "line"]);
    const result = turn(state);
    expect(types(result)).toContain("eliminated");
    expect(result.state.nations.find(n => n.id === "thalor")).toMatchObject({ eliminated: true, ledger: null });
    expect(relation(result.state, "corvane", "thalor")).toBe("peace");
    expect(turn(result.state, { thalor: [{ type: "declareWar", target: "kesh" }] }).rejected.map(r => r.reason)).toEqual(["unknown-nation"]);
  });
});
