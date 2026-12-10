// @vitest-environment node
import { describe, expect, it } from "vitest";
import { analyticBridge } from "./bridge";
import { resolveTurn } from "./campaign";
import { army, fresh, kindsOf, placeArmy, withRelation } from "./test-fixtures";
import { armyStrength, fullStrength, nationIncome, nationUpkeep, provinceIncome, recruitCost, upkeepOf } from "./world";
import type { CampaignState, OrderSet } from "./types";

const turn = (state: CampaignState, orders: OrderSet = {}) => resolveTurn(state, orders, analyticBridge);
const ledger = (state: CampaignState, nation: string) => state.nations.find(n => n.id === nation)!.ledger!;
const treasury = (state: CampaignState, nation: string) => state.nations.find(n => n.id === nation)!.treasury;

describe("economy invariants", () => {
  it("balances every ledger and keeps every treasury non-negative", () => {
    const start = fresh();
    const { state } = turn(start, { valdoria: [{ type: "recruit", province: "valdheim", kind: "line" }] });
    for (const nation of state.nations) {
      const l = nation.ledger!;
      expect(l.start).toBe(treasury(start, nation.id));
      expect(l.income).toBe(state.provinces.filter(p => p.owner === nation.id).reduce((s, p) => s + provinceIncome(state, p.id), 0));
      expect(l.end).toBe(l.start + l.income - l.recruitment - l.upkeepPaid);
      expect(l.upkeepPaid).toBeLessThanOrEqual(l.upkeepDue);
      expect(nation.treasury).toBe(l.end);
      expect(nation.treasury).toBeGreaterThanOrEqual(0);
    }
  });

  it("computes income from base income plus a city bonus, and upkeep from regiments and fortresses", () => {
    const state = fresh();
    expect(provinceIncome(state, "valdheim")).toBe(10 + 3 * 5);
    expect(provinceIncome(state, "frostmere")).toBe(6);
    expect(nationIncome(state, "valdoria")).toBe(6 + 25 + 5 + 13 + 4);
    const regiments = state.armies.filter(a => a.owner === "valdoria").flatMap(a => a.regiments);
    expect(nationUpkeep(state, "valdoria")).toBe(regiments.reduce((s, r) => s + upkeepOf(r.kind), 0) + 2 /* Valdheim fortress */);
    // Every nation starts with a positive budget so it can afford its starting armies.
    for (const nation of state.nations) expect(nationIncome(state, nation.id)).toBeGreaterThan(nationUpkeep(state, nation.id));
  });

  it("deducts recruitment exactly and adds the regiment to the army at the site", () => {
    const state = fresh();
    const { state: next } = turn(state, { valdoria: [{ type: "recruit", province: "valdheim", kind: "pike" }] });
    const l = ledger(next, "valdoria");
    expect(l.recruitment).toBe(recruitCost("pike"));
    expect(kindsOf(next, 9)).toEqual(["line", "elite", "pike", "light", "pike"]);
    expect(army(next, 9)!.regiments.at(-1)!.strength).toBe(fullStrength("pike"));
    // A recruit in a province without an army raises a new one with the next id.
    const { state: raised } = turn(state, { thalor: [{ type: "recruit", province: "coldharbor", kind: "line" }] });
    expect(army(raised, state.nextArmyId)).toMatchObject({ owner: "thalor", location: "coldharbor" });
    expect(raised.nextArmyId).toBe(state.nextArmyId + 1);
  });

  it("makes regiments desert when upkeep cannot be paid", () => {
    const state = fresh();
    state.nations.find(n => n.id === "valdoria")!.treasury = 0;
    placeArmy(state, "valdoria", "valdheim", Array(15).fill("heavy"));
    const before = state.armies.filter(a => a.owner === "valdoria").map(a => a.regiments.map(r => r.strength));
    const { state: next, events } = turn(state);
    const l = ledger(next, "valdoria");
    expect(l.upkeepPaid).toBeLessThan(l.upkeepDue);
    expect(l.upkeepPaid).toBe(l.income);
    expect(treasury(next, "valdoria")).toBe(0);
    expect(events.some(e => e.type === "unpaid" && e.nation === "valdoria")).toBe(true);
    const after = next.armies.filter(a => a.owner === "valdoria").map(a => a.regiments.map(r => r.strength));
    expect(after).toEqual(before.map(strengths => strengths.map(s => s - Math.ceil(s / 10))));
  });

  it("yields nothing from a besieged province", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    placeArmy(state, "valdoria", "highcairn", ["line"]);
    const { state: next } = turn(state);
    expect(next.provinces.find(p => p.id === "highcairn")!.siege).toEqual({ by: "valdoria", progress: 1 });
    expect(provinceIncome(next, "highcairn")).toBe(0);
    expect(ledger(next, "brenn").income).toBe(nationIncome(fresh(), "brenn") - provinceIncome(fresh(), "highcairn"));
  });

  it("applies attrition out of supply, but not within foraging range of the network", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const deep = placeArmy(state, "valdoria", "seravel", ["line"]);
    const forager = placeArmy(state, "valdoria", "highcairn", ["line"]);
    const { state: next, events } = turn(state);
    const full = fullStrength("line");
    expect(armyStrength(army(next, deep.id)!)).toBe(full - Math.ceil(full / 10));
    expect(armyStrength(army(next, forager.id)!)).toBe(full);
    expect(events.filter(e => e.type === "attrition").map(e => e.province)).toEqual(["seravel"]);
  });

  it("conserves provinces: every province has exactly one living owner", () => {
    let state = withRelation(fresh(), "valdoria", "brenn", "war");
    placeArmy(state, "valdoria", "tallow", ["line"]);
    for (let i = 0; i < 3; i++) {
      state = turn(state).state;
      expect(state.provinces).toHaveLength(25);
      expect(new Set(state.provinces.map(p => p.id)).size).toBe(25);
      for (const p of state.provinces) expect(state.nations.find(n => n.id === p.owner)?.eliminated).toBe(false);
    }
    expect(state.provinces.find(p => p.id === "tallow")!.owner).toBe("valdoria");
  });
});
