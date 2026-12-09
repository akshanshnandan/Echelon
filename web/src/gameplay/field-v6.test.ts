import { describe, expect, it } from "vitest";
import { budgetFor, draft } from "./catalog";
import { commandV5 } from "./commander-v5";
import type { Frame, Setup } from "./field";
import { FieldV5 } from "./field-v5";
import { FieldV6 } from "./field-v6";
import { advance, snapshot, verify } from "./recording";
import { inspectUnit } from "./rules-v3";
import { coordinatedCommander, stableMovement, version5 } from "./rules-v5";
import { regroupMorale, regroupTicks, rulesV6Changes, version6, type RulesV6Changes, type UnitV6 } from "./rules-v6";
import { cavalryCharge, effectiveRange, firepower, routRecovery, v5Ruleset, v6Ruleset, withRuleset } from "./audit/tactics-audit";

const allOff = Object.fromEntries(Object.keys(rulesV6Changes).map(key => [key, false])) as Partial<RulesV6Changes>;
const setup = (extra: Partial<Setup> = {}): Setup => ({ size: 8, budget: budgetFor(8), blue: draft("Vanguard", 8),
  red: draft("Outriders", 8), difficulty: "Officer", map: "crossroads", doctrine: "balanced", movement: stableMovement,
  mode: "classic", commander: coordinatedCommander, generated: { seed: 211, archetype: "plains" }, ...extra });
/** Frame JSON without the two bookkeeping fields only v6 adds. */
const plain = (frame: Frame) => JSON.stringify(frame, (key, value) => key === "regroupClear" || key === "chargeSector" ? undefined : value);

describe("field-command-v6-experimental", () => {
  it("is v5 tick for tick when every change is switched off", () => {
    const v5 = new FieldV5(setup()), v6 = new FieldV6(setup(), allOff);
    for (const field of [v5, v6]) field.dispatch({ type: "begin" });
    while (v5.frame.phase === "battle") {
      for (const field of [v5, v6]) { commandV5(field, "blue"); commandV5(field, "red"); field.step(); }
      expect(plain(v6.frame)).toBe(plain(v5.frame));
    }
    expect(JSON.stringify(v6.events)).toBe(JSON.stringify(v5.events));
    expect(JSON.stringify(v6.actions)).toBe(JSON.stringify(v5.actions));
  }, 120_000);

  it("changes the same battle when the rules are on, and records the version", () => {
    const v5 = new FieldV5(setup()), v6 = new FieldV6(setup());
    expect(v6.version).toBe(version6);
    for (const field of [v5, v6]) field.dispatch({ type: "begin" });
    while (v5.frame.phase === "battle" || v6.frame.phase === "battle")
      for (const field of [v5, v6]) if (field.frame.phase === "battle") { commandV5(field, "blue"); commandV5(field, "red"); field.step(); }
    expect(JSON.stringify(v6.events)).not.toBe(JSON.stringify(v5.events));
  }, 120_000);

  it("replays its own recording and refuses to verify it as v5", () => {
    const rules = setup({ size: 4, budget: budgetFor(4), blue: draft("Vanguard", 4), red: draft("Bulwark", 4),
      generated: undefined, commander: undefined });
    const field = new FieldV6(rules);
    field.dispatch({ type: "begin" });
    const frames = [snapshot(field.frame)];
    while (field.frame.phase === "battle") { advance(field); frames.push(snapshot(field.frame)); }
    expect(verify(rules, field.actions, frames, field.events, version6)).toBe(true);
    expect(verify(rules, field.actions, frames, field.events, version5)).toBe(false);
  }, 120_000);

  it("regroups a routed formation once it has been clear of enemies, at reduced morale, once", () => {
    const v6 = withRuleset(v6Ruleset(), () => routRecovery());
    expect(v6.routingAfterTicks).toBe(false);
    // Route on tick 0; the first clear tick is 1, so the regroup lands on tick `regroupTicks`.
    expect(v6.autoRegroupTick).toBe(regroupTicks);
    expect(v6.moraleAfterTicks).toBe(regroupMorale);
    expect(v6.manualRallyAccepted).toBe(false); // the regroup used up the one rally
    const off = withRuleset(v6Ruleset({ autoRegroup: false }), () => routRecovery());
    expect(off.routingAfterTicks).toBe(true);
    expect(off.autoRegroupTick).toBeNull();
    expect(withRuleset(v5Ruleset, () => routRecovery()).autoRegroupTick).toBeNull();
  });

  it("does not regroup while an enemy is within the rally radius", () => {
    const field = new FieldV6({ ...setup({ size: 4, budget: budgetFor(4), blue: ["line", "line"], red: ["line"],
      generated: undefined, commander: undefined, mode: "elimination" }) });
    field.dispatch({ type: "begin" });
    const routed = field.unit(0)!;
    Object.assign(routed, { x: 2, y: 20, routing: true, routed: 1, morale: 20 });
    Object.assign(field.unit(1)!, { x: 30, y: 50 });
    Object.assign(field.unit(2)!, { x: 10, y: 20, facing: Math.PI, ready: 1e9 });
    for (let i = 0; i < regroupTicks * 3; i++) field.step();
    expect(routed.routing).toBe(true);
    expect((routed as UnitV6).regroupClear).toBe(0);
    expect(field.events.some(event => event.type === "rally")).toBe(false);
  });

  it("lets rifles fire at their advertised range and shows it when inspected", () => {
    expect(withRuleset(v5Ruleset, () => [effectiveRange(null), effectiveRange("rifles")]).map(r => r.maximumFiringGap)).toEqual([17, 17]);
    expect(withRuleset(v6Ruleset(), () => [effectiveRange(null), effectiveRange("rifles")]).map(r => r.maximumFiringGap)).toEqual([17, 21]);
    const field = new FieldV6({ ...setup({ size: 4, budget: budgetFor(4), blue: ["archer"], red: ["line"], blueFaction: "britain",
      blueSpecial: ["rifles"], generated: undefined, commander: undefined }) });
    expect(inspectUnit(field.unit(0)!, version6, 0).maximumRange).toBe(21);
    expect(inspectUnit(field.unit(0)!, version5, 0).maximumRange).toBe(17);
  });

  it("makes a square's volleys punish cavalry that stays engaged", () => {
    const v5 = withRuleset(v5Ruleset, () => cavalryCharge("square", "front"));
    const v6 = withRuleset(v6Ruleset(), () => cavalryCharge("square", "front"));
    const line = withRuleset(v6Ruleset(), () => cavalryCharge("line", "front"));
    expect(v6.cavalryLosses).toBeGreaterThan(v5.cavalryLosses);
    expect(v6.cavalryLosses).toBeGreaterThan(line.cavalryLosses);
    expect(v6.infantryLosses).toBe(v5.infantryLosses); // the charge itself is unchanged
  });

  it("resolves a cavalry charge against the sector it was launched into", () => {
    const losses = (rules: typeof v5Ruleset) => withRuleset(rules, () =>
      (["front", "flank", "rear"] as const).map(sector => cavalryCharge("line", sector).infantryLosses));
    const [front5, flank5] = losses(v5Ruleset);
    const [front6, flank6, rear6] = losses(v6Ruleset());
    expect(flank5).toBe(front5); // v5: the target turns in time, so a flank charge is a frontal one
    expect(front6).toBe(front5);
    expect(flank6).toBeGreaterThan(front6);
    expect(rear6).toBeGreaterThan(flank6);
    expect(withRuleset(v6Ruleset({ chargeSector: false }), () => cavalryCharge("line", "flank")).infantryLosses).toBe(flank5);
    // Squares still have no flank.
    expect(withRuleset(v6Ruleset(), () => cavalryCharge("square", "rear")).infantryLosses)
      .toBe(withRuleset(v6Ruleset({ chargeSector: false }), () => cavalryCharge("square", "rear")).infantryLosses);
  });

  it("weakens artillery at long range only", () => {
    const at = (rules: typeof v5Ruleset, gap: number) => withRuleset(rules, () => firepower("field", gap).lossesPerMinute);
    expect(at(v6Ruleset(), 8)).toBe(at(v5Ruleset, 8));
    expect(at(v6Ruleset(), 26)).toBeLessThan(at(v5Ruleset, 26));
    expect(at(v6Ruleset(), 26)).toBeLessThan(at(v6Ruleset(), 14));
  });
});
