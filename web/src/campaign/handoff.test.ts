// @vitest-environment node
// M-D5 battle bridge: auto-resolve preview, the Field Command handoff, verified results and the turn flow.
// Battles fought "by hand" here are played headlessly through Field Command's own Session.
import { describe, expect, it } from "vitest";
import { analyticBridge, checkOutcome, type BattleEncounter } from "./bridge";
import { canonicalize, digestOf } from "./digest";
import { delegate, governedOrderSet, playGovernedTurn, verifyGovernors } from "./governor";
import {
  fieldHandoff, foughtBattle, foughtProblem, handoffResolver, outcomeOfFought, pendingBattle, previewBattle, refight,
} from "./handoff";
import { loadCampaign, newSession, playTurn, replayCampaign, saveCampaign, type CampaignSession } from "./save";
import { fullStrength } from "./world";
import type { BattleRole, FoughtBattle, OrderSet } from "./types";
import { Session } from "../gameplay/session";
import { validSetupForVersion, version3 } from "../gameplay/rules-v3";
import type { Recording } from "../gameplay/recording";
import { stepSeconds, type Setup } from "../gameplay/field";
import type { UnitKind } from "../gameplay/catalog";

const side = (nation: string, kinds: UnitKind[], strength = (kind: UnitKind) => fullStrength(kind)) =>
  ({ nation, armies: [1], regiments: kinds.map(kind => ({ kind, strength: strength(kind) })) });

const encounter = (attacker: UnitKind[], defender: UnitKind[], terrain: BattleEncounter["terrain"] = "plains"): BattleEncounter => ({
  id: "t4-crossmere-0", seed: 123456, turn: 4, province: "crossmere", terrain, fortress: 0, defenderHoldsFortress: false,
  attacker: side("valdoria", attacker), defender: side("brenn", defender),
});

/**
 * Plays a Field Command battle headlessly: begin, then (optionally) at tick 3 order every Blue formation to
 * attack Red's first formation, and let the battle run to its result. A passive player simply loses ground.
 */
function play(setup: Setup, withOrder: boolean | "nudge" = true): Recording {
  const session = new Session(setup, version3);
  expect(session.issue({ type: "begin" })).toBe(true);
  // One engine step per update until the order is in, then fast-forward.
  while (session.field.frame.tick < 3) session.update(0.1, stepSeconds / 0.1);
  expect(session.field.frame.tick).toBe(3);
  if (withOrder === "nudge") {
    const unit = session.field.frame.units.find(u => u.id === 0)!;
    expect(session.issue({ type: "order", ids: [0], point: { x: unit.x, y: unit.y + (unit.y > 50 ? -4 : 4) } })).toBe(true);
  } else if (withOrder) {
    const blue = session.field.frame.units.filter(u => u.side === "blue"), red = session.field.frame.units.filter(u => u.side === "red");
    const point = { x: red.reduce((t, u) => t + u.x, 0) / red.length, y: red.reduce((t, u) => t + u.y, 0) / red.length };
    expect(session.issue({ type: "order", ids: blue.map(u => u.id), point, target: red[0].id })).toBe(true);
  }
  while (session.field.frame.phase === "battle") session.update(0.1, 30);
  return JSON.parse(JSON.stringify(session.recording)) as Recording;
}

const reDigest = (save: Record<string, unknown>) => {
  const { digest: _old, ...body } = save;
  return `${JSON.stringify(canonicalize({ ...body, digest: digestOf(body) }), null, 2)}\n`;
};

describe("battle bridge handoff (M-D5)", () => {
  it("previews the auto-resolve without changing the encounter", () => {
    const fight = encounter(["line", "pike"], ["line", "archer"]);
    const before = JSON.stringify(fight);
    expect(previewBattle(fight)).toEqual(analyticBridge.resolve(fight));
    expect(JSON.stringify(fight)).toBe(before);
  });

  it("derives a legal, deterministic field-command-v3 setup with the player as Blue", () => {
    const fight = encounter(["line", "line", "pike"], ["archer", "heavy"]);
    const attack = fieldHandoff(fight, "attacker"), defend = fieldHandoff(fight, "defender");
    expect(fieldHandoff(structuredClone(fight), "attacker")).toEqual(attack);
    expect(attack.ruleset).toBe(version3);
    expect(validSetupForVersion(attack.setup, version3)).toBe(true);
    expect(validSetupForVersion(defend.setup, version3)).toBe(true);
    expect(attack.setup).toMatchObject({ size: 4, budget: 460, difficulty: "Officer", map: "crossroads", blue: ["line", "line", "pike"], red: ["archer", "heavy"] });
    expect(defend.setup).toMatchObject({ blue: ["archer", "heavy"], red: ["line", "line", "pike"] });
    expect([attack.blue, attack.red, defend.blue, defend.red]).toEqual([[0, 1, 2], [0, 1], [0, 1], [0, 1, 2]]);
    expect(fieldHandoff(encounter(["line"], ["line"], "forest"), "attacker").setup.map).toBe("orchard");
    expect(() => fieldHandoff(fight, "observer" as BattleRole)).toThrow(/Unknown battle role/);
    // Destroyed regiments stay home and keep their (zero) strength.
    const worn = encounter(["line", "pike"], ["line"]);
    worn.attacker.regiments[0].strength = 0;
    expect(fieldHandoff(worn, "attacker")).toMatchObject({ blue: [1], setup: { blue: ["pike"] } });
  });

  it("maps a verified battle back to campaign strength for either side, deterministically", () => {
    const fight = encounter(["line", "line", "pike"], ["line", "archer"]);
    fight.attacker.regiments[1].strength = 60; // under strength: fights at full engine strength, losses scaled back
    for (const role of ["attacker", "defender"] as const) {
      const handoff = fieldHandoff(fight, role);
      const recording = play(handoff.setup);
      const fought = foughtBattle(fight, fight[role].nation, recording);
      expect(fought).toEqual({ encounter: fight.id, nation: fight[role].nation, role, actions: recording.actions });
      const outcome = outcomeOfFought(fight, fought);
      expect(outcomeOfFought(structuredClone(fight), structuredClone(fought))).toEqual(outcome);
      expect(() => checkOutcome(fight, outcome)).not.toThrow();
      expect(outcome.resolver).toBe(handoffResolver);
      const final = recording.frames.at(-1)!;
      expect(refight(handoff.setup, fought.actions)).toEqual(final);
      const winner = final.result!.winner;
      expect(outcome.winner).toBe(winner === "blue" ? role : winner === "red" ? (role === "attacker" ? "defender" : "attacker") : "defender");
      const expected = (regiments: typeof fight.attacker.regiments, offset: number) => regiments.map((r, slot) => {
        const unit = final.units.find(u => u.id === offset + slot)!;
        return Math.floor((r.strength * unit.alive) / (unit.alive + unit.killed + unit.wounded));
      });
      const blueCount = handoff.setup.blue.length;
      expect(outcome.attacker).toEqual(expected(fight.attacker.regiments, role === "attacker" ? 0 : blueCount));
      expect(outcome.defender).toEqual(expected(fight.defender.regiments, role === "attacker" ? blueCount : 0));
      expect(outcome.attacker[1]).toBeLessThanOrEqual(60);
      const total = (values: number[]) => values.reduce((s, v) => s + v, 0);
      const start = total([...fight.attacker.regiments, ...fight.defender.regiments].map(r => r.strength));
      expect(total([...outcome.attacker, ...outcome.defender])).toBeLessThan(start); // the ordered attack drew blood
    }
  }, 300_000);

  it("rejects recordings and actions that do not belong to the encounter", () => {
    const fight = encounter(["line", "pike"], ["line", "archer"]);
    const recording = play(fieldHandoff(fight, "attacker").setup);
    // The defender's battle is a different setup.
    expect(() => foughtBattle(fight, "brenn", recording)).toThrow(/setup does not match/);
    expect(() => foughtBattle(fight, "valdoria", { ...recording, version: "field-command-v5-experimental" } as unknown as Recording)).toThrow(/field-command-v3/);
    const boosted = structuredClone(recording) as unknown as { frames: { units: { alive: number }[] }[] };
    boosted.frames.at(-1)!.units[0].alive += 5;
    expect(() => foughtBattle(fight, "valdoria", boosted as unknown as Recording)).toThrow(/does not verify/);
    const tougher = { ...recording, setup: { ...recording.setup, difficulty: "Cadet" } } as Recording;
    expect(() => foughtBattle(fight, "valdoria", tougher)).toThrow(/setup does not match/);

    const fought = foughtBattle(fight, "valdoria", recording);
    expect(() => outcomeOfFought({ ...fight, id: "t4-crossmere-1" }, fought)).toThrow(/is not encounter/);
    const late = { ...fought, actions: [...fought.actions, { tick: 5000, action: { type: "cancel" as const, ids: [0] } }] };
    expect(() => outcomeOfFought(fight, late)).toThrow(/does not replay/);
    const never = { ...fought, actions: [] };
    expect(() => outcomeOfFought(fight, never)).toThrow(/does not replay/);
    const redOrder = { ...fought, actions: [...fought.actions.slice(0, 1), { tick: 2, action: { type: "cancel" as const, ids: [99] } }] };
    expect(() => outcomeOfFought(fight, redOrder)).toThrow(/does not replay/);
    // A different, valid set of actions is a different battle with a different digest.
    const passive = foughtBattle(fight, "valdoria", play(fieldHandoff(fight, "attacker").setup, false));
    expect(outcomeOfFought(fight, passive).digest).not.toBe(outcomeOfFought(fight, fought).digest);

    expect(foughtProblem([])).toMatch(/non-empty/);
    expect(foughtProblem([fought, fought])).toMatch(/duplicate/);
    expect(foughtProblem([{ ...fought, role: "observer" }])).toMatch(/unknown role/);
    expect(foughtProblem([{ ...fought, frames: [] }])).toMatch(/unexpected fields/);
    expect(foughtProblem([{ ...fought, actions: [{ tick: -1, action: { type: "begin" } }] }])).toMatch(/action 0 is malformed/);
    expect(foughtProblem([fought], 5)).toMatch(/another turn/);
    expect(foughtProblem([fought], 4)).toBeNull();
  }, 300_000);

  describe("turn flow", () => {
    const war = (): CampaignSession => playTurn(newSession(77, analyticBridge), { valdoria: [{ type: "declareWar", target: "brenn" }] }, analyticBridge).session;
    const orders: OrderSet = { valdoria: [{ type: "move", army: 10, path: ["brennholt"] }] };
    const valdoriaAttacks = (e: BattleEncounter): BattleRole | null => (e.attacker.nation === "valdoria" ? "attacker" : null);

    it("stops at the chosen battle, then plays the turn with the verified result and replays it from the save", () => {
      const session = war();
      expect(pendingBattle(session.state, orders, analyticBridge, [], () => null)).toBeNull();
      const pending = pendingBattle(session.state, orders, analyticBridge, [], valdoriaAttacks)!;
      expect(pending).not.toBeNull();
      expect(pending.encounter.id).toMatch(/^t2-brennholt-\d+$/);
      expect(pendingBattle(structuredClone(session.state), orders, analyticBridge, [], valdoriaAttacks)).toEqual(pending);
      expect(pending.handoff).toEqual(fieldHandoff(pending.encounter, "attacker"));

      const fought = foughtBattle(pending.encounter, pending.nation, play(pending.handoff.setup));
      expect(pendingBattle(session.state, orders, analyticBridge, [fought], valdoriaAttacks)).toBeNull();
      const { session: next, result } = playTurn(session, orders, analyticBridge, [fought]);
      const battle = result.events.find(e => e.type === "battle")!;
      expect(battle.text).toContain(handoffResolver);
      expect(battle.digest).toBe(outcomeOfFought(pending.encounter, fought).digest);
      expect(next.history[1].battles).toEqual([fought]);
      expect(next.bridge).toBe(analyticBridge.id);
      // Hand-fought and auto-resolved turns differ only in that battle.
      const auto = playTurn(session, orders, analyticBridge);
      expect(auto.session.history[1].battles).toBeUndefined();
      expect(auto.result.events.find(e => e.type === "battle")!.text).toContain("analytic-v1");

      const text = saveCampaign(next);
      expect(saveCampaign(loadCampaign(text))).toBe(text);
      expect(saveCampaign(replayCampaign(loadCampaign(text), analyticBridge))).toBe(text);
      expect(verifyGovernors(loadCampaign(text), analyticBridge)).toBe(0);
      // Determinism: the same seed, orders and fought battle give the same digest.
      expect(playTurn(war(), orders, analyticBridge, [structuredClone(fought)]).result.digest).toBe(result.digest);
    }, 300_000);

    it("refuses fought battles that match no battle of the turn, and tampered saves", () => {
      const session = war();
      const pending = pendingBattle(session.state, orders, analyticBridge, [], valdoriaAttacks)!;
      const fought = foughtBattle(pending.encounter, pending.nation, play(pending.handoff.setup));
      expect(() => playTurn(session, {}, analyticBridge, [fought])).toThrow(/matches no battle this turn/);
      expect(() => playTurn(session, orders, analyticBridge, [{ ...fought, encounter: "t3-brennholt-0" }])).toThrow(/another turn/);
      expect(() => playTurn(session, orders, analyticBridge, [fought, fought])).toThrow(/duplicate/);

      const text = saveCampaign(playTurn(session, orders, analyticBridge, [fought]).session);
      const edit = (change: (battles: FoughtBattle[]) => unknown) => {
        const save = JSON.parse(text);
        save.history[1].battles = change(save.history[1].battles);
        return reDigest(save);
      };
      expect(() => loadCampaign(edit(() => []))).toThrow(/turn 2: battles must be a non-empty list/);
      expect(() => loadCampaign(edit(b => [{ ...b[0], role: "observer" }]))).toThrow(/unknown role/);
      // A well-formed but different battle loads, then fails replay: the stored actions are re-fought.
      const passive = foughtBattle(pending.encounter, pending.nation, play(pending.handoff.setup, false));
      const swapped = loadCampaign(edit(() => [passive]));
      expect(() => replayCampaign(swapped, analyticBridge)).toThrow(/diverged/);
      // A swapped battle that leaves exactly the same casualties is still caught, by the battle event digest.
      const idle = foughtBattle(pending.encounter, pending.nation, play(pending.handoff.setup, false));
      const nudged = foughtBattle(pending.encounter, pending.nation, play(pending.handoff.setup, "nudge"));
      const idleSave = saveCampaign(playTurn(session, orders, analyticBridge, [idle]).session);
      const nudgedSave = JSON.parse(saveCampaign(playTurn(session, orders, analyticBridge, [nudged]).session));
      expect(nudgedSave.stateDigest).toBe(JSON.parse(idleSave).stateDigest);
      const forged = JSON.parse(idleSave);
      forged.history[1].battles = [nudged];
      expect(() => replayCampaign(loadCampaign(reDigest(forged)), analyticBridge)).toThrow(/battle events/);
    }, 300_000);

    it("works with governed turns: the probe sees the governors' orders", () => {
      const session = war();
      const { orders: full } = governedOrderSet(session, orders);
      const pending = pendingBattle(session.state, full, analyticBridge, [], valdoriaAttacks)!;
      const fought = foughtBattle(pending.encounter, pending.nation, play(pending.handoff.setup, false));
      const { session: next } = playGovernedTurn(session, orders, analyticBridge, [fought]);
      expect(next.history[1].battles).toEqual([fought]);
      expect(verifyGovernors(next, analyticBridge)).toBe(0);
    }, 300_000);

    it("binds a fought battle to its nation's own side and refuses battles for governed nations (verifier-2 P3)", () => {
      const session = war();
      const pending = pendingBattle(session.state, orders, analyticBridge, [], valdoriaAttacks)!;
      expect(pending.nation).toBe("valdoria");
      // P3: Valdoria's player takes Brenn's side and stands idle, to hand Valdoria a free victory.
      const thrown = play(fieldHandoff(pending.encounter, "defender").setup, false);
      expect(() => foughtBattle(pending.encounter, "ostmark", thrown)).toThrow(/not a party/);
      const claimed: FoughtBattle = { encounter: pending.encounter.id, nation: "valdoria", role: "defender", actions: thrown.actions };
      expect(() => outcomeOfFought(pending.encounter, claimed)).toThrow(/valdoria did not command the defender/);
      expect(() => playTurn(session, orders, analyticBridge, [claimed])).toThrow(/did not command the defender/);
      // The same actions under Brenn's name are Brenn's own (hot-seat) battle, which is legitimate.
      const brenn = foughtBattle(pending.encounter, "brenn", thrown);
      expect(brenn).toMatchObject({ nation: "brenn", role: "defender" });
      // A save edited to put Valdoria's name on Brenn's side loads (shape is fine) but refuses to replay.
      const text = saveCampaign(playTurn(session, orders, analyticBridge, [brenn]).session);
      const forged = JSON.parse(text);
      forged.history[1].battles[0].nation = "valdoria";
      expect(() => replayCampaign(loadCampaign(reDigest(forged)), analyticBridge)).toThrow(/did not command the defender/);
      const unnamed = JSON.parse(text);
      delete unnamed.history[1].battles[0].nation;
      expect(() => loadCampaign(reDigest(unnamed))).toThrow(/unexpected fields/);

      // A nation under a governor's mandate is away; it cannot also fight that turn's battles by hand.
      const governed = delegate(session, { nation: "brenn", posture: "hold", from: 2, until: 4,
        limits: { proposePeace: false, proposeAlliance: false, maxSpend: 0, disband: false, keepCapitalGarrison: true } });
      expect(() => playGovernedTurn(governed, orders, analyticBridge, [brenn])).toThrow(/brenn is governed this turn/);
      const { session: played } = playGovernedTurn(governed, orders, analyticBridge);
      expect(played.history[1].governed?.map(r => r.nation)).toEqual(["brenn"]);
      const save = JSON.parse(saveCampaign(played));
      save.history[1].battles = [brenn];
      expect(() => loadCampaign(reDigest(save))).toThrow(/fought for brenn, which was governed/);
    }, 300_000);
  });
});
