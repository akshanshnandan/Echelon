// @vitest-environment node
import { describe, expect, it } from "vitest";
import { affordsRecruit, budgetDisbands, scriptedOrders } from "./ai";
import { analyticBridge } from "./bridge";
import { resolveTurn } from "./campaign";
import { fresh, placeArmy } from "./test-fixtures";
import { armiesOf, nationIncome, nationState, nationUpkeep } from "./world";

describe("scripted AI upkeep budgeting", () => {
  it("disbands its weakest armies, never the last one, until upkeep is covered", () => {
    const state = fresh();
    nationState(state, "valdoria")!.treasury = 0;
    // Pile on armies so upkeep far exceeds income.
    for (let i = 0; i < 6; i++) placeArmy(state, "valdoria", "valdheim", ["line", "line", "pike", "field", "heavy"]);
    const small = placeArmy(state, "valdoria", "frostmere", ["light"]);
    expect(nationUpkeep(state, "valdoria")).toBeGreaterThan(nationIncome(state, "valdoria"));
    const disbanded = budgetDisbands(state, "valdoria");
    expect(disbanded[0]).toBe(small.id); // weakest first
    expect(disbanded.length).toBeLessThan(armiesOf(state, "valdoria").length);

    const orders = scriptedOrders(state, "valdoria");
    expect(orders.filter(o => o.type === "disband").map(o => o.type === "disband" && o.army)).toEqual(disbanded);
    expect(orders.some(o => o.type === "recruit")).toBe(false);
    const result = resolveTurn(state, { valdoria: orders }, analyticBridge);
    expect(result.rejected).toEqual([]);
    expect(result.events.some(e => e.type === "unpaid" && e.nation === "valdoria")).toBe(false);
  });

  it("does nothing when the treasury and income already cover upkeep", () => {
    const state = fresh();
    for (const nation of state.nations) expect(budgetDisbands(state, nation.id)).toEqual([]);
  });

  it("recruits only from surplus and keeps a reserve banked", () => {
    const state = fresh();
    nationState(state, "valdoria")!.treasury = 10_000;
    expect(affordsRecruit(state, "valdoria", "line")).toBe(true);
    nationState(state, "valdoria")!.treasury = 0;
    expect(affordsRecruit(state, "valdoria", "line")).toBe(false);
    nationState(state, "valdoria")!.treasury = 10_000;
    for (let i = 0; i < 6; i++) placeArmy(state, "valdoria", "valdheim", ["line", "line", "pike", "field", "heavy"]);
    expect(affordsRecruit(state, "valdoria", "line")).toBe(false); // no income surplus left for more upkeep
  });
});
