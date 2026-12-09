import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareRulesets, runAudit } from "./tactics-audit";

// Set ECHELON_AUDIT_OUT=<path> to write the full measurement set used by
// docs/workstreams/b-tactics.md. The assertions pin the documented v5
// findings so a future ruleset change shows up as a deliberate, reviewed
// difference rather than silent drift. They do not assert that v5 is right.
describe("workstream B controlled gameplay audit (v5, no rule changes)", () => {
  it("reproduces the documented findings", () => {
    const audit = runAudit();
    const out = process.env.ECHELON_AUDIT_OUT;
    if (out) writeFileSync(out, JSON.stringify(audit, null, 2));

    // Flanking only pays when the target is pinned; a free target pivots to face.
    const [front, flank, rear] = audit.pinnedAttack;
    expect(flank.routeTick!).toBeLessThan(front.routeTick!);
    expect(rear.routeTick!).toBeLessThan(flank.routeTick!);
    expect(audit.directionalFire.every(result => result.targetSectorAtEnd === "front")).toBe(true);

    // Squares halve cavalry damage but also shelter the cavalry from return fire.
    const charge = (formation: string, sector: string) =>
      audit.cavalryCharge.find(result => result.formation === formation && result.sector === sector && result.ordered)!;
    expect(charge("square", "front").infantryLosses).toBeLessThan(charge("line", "front").infantryLosses);
    expect(charge("square", "front").cavalryLosses).toBeLessThan(charge("line", "front").cavalryLosses);

    // Rifle infantry advertise range 21 but fire no further than ordinary archers.
    expect(audit.effectiveRange.map(result => result.maximumFiringGap)).toEqual([17, 17]);

    // Every select-all special order is refused for the stock presets: the six all-or-nothing orders
    // although some formations were eligible, and rally because nobody is routing at the start.
    expect(audit.selectAll.flatMap(preset => preset.results).every(result => !result.selectAllAccepted)).toBe(true);
    expect(audit.groupPace.cavalryWithInfantrySeconds).toBeGreaterThan(audit.groupPace.cavalryAloneSeconds * 1.5);

    // Rout is permanent without a manual rally, and a rally works only once.
    expect(audit.routRecovery.routingAfterTicks).toBe(true);
    expect(audit.routRecovery.manualRallyAccepted).toBe(true);
    expect(audit.routRecovery.secondRallyPossible).toBe(false);
    expect(audit.commanderBatch.ralliesTotal).toBe(0);
  }, 120_000);

  // Set ECHELON_AUDIT_V6_OUT=<path> to write the v5-vs-v6 comparison (eight commander batches,
  // a few minutes) summarised in docs/workstreams/b-tactics.md section 7.
  it.skipIf(!process.env.ECHELON_AUDIT_V6_OUT)("compares field-command-v6-experimental with v5", () => {
    const comparison = compareRulesets();
    writeFileSync(process.env.ECHELON_AUDIT_V6_OUT!, JSON.stringify(comparison, null, 2));
    // With every change switched off, v6 must reproduce the v5 batch exactly.
    const { ruleset: _ruleset, blueWins: _blueWins, ...allOff } = comparison.allOff;
    const { detail: _detail, ...v5 } = comparison.v5.commanderBatch;
    expect(allOff).toEqual(v5);
  }, 1_800_000);
});
