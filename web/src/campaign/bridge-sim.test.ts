// @vitest-environment node
// Runs real battles in the shared deterministic battle engine, so it is the slowest campaign test file.
import { describe, expect, it } from "vitest";
import { checkOutcome, type BattleEncounter } from "./bridge";
import { arenaSeed, detachments, simBridge, verifySimBattle } from "./bridge-sim";
import { budgetFor, type UnitKind } from "../gameplay/catalog";
import { legalArmyV3 } from "../gameplay/rules-v3";
import { fullStrength } from "./world";
import { newSession, playTurn, replayCampaign, saveCampaign } from "./save";

const side = (nation: string, kinds: UnitKind[], strength = (kind: UnitKind) => fullStrength(kind)) =>
  ({ nation, armies: [1], regiments: kinds.map(kind => ({ kind, strength: strength(kind) })) });

const encounter = (attacker: UnitKind[], defender: UnitKind[], seed = 123456): BattleEncounter => ({
  id: "test", seed, turn: 4, province: "crossmere", terrain: "plains", fortress: 0, defenderHoldsFortress: false,
  attacker: side("valdoria", attacker), defender: side("brenn", defender),
});

describe("sim bridge", () => {
  it("keeps the battle seed inside the development pool", () => {
    for (const seed of [0, 1, 999, 1000, 123456, 0xffffffff]) {
      expect(arenaSeed(seed)).toBeGreaterThanOrEqual(1000);
      expect(arenaSeed(seed)).toBeLessThanOrEqual(1999);
    }
  });

  it("picks the smallest legal battle size and keeps extra regiments in reserve", () => {
    const small = detachments(encounter(["line", "pike"], ["line", "archer"]));
    expect(small.size).toBe(4);
    expect(small.attacker.picked).toEqual([0, 1]);
    const big = detachments(encounter(Array(20).fill("line"), ["siege", "siege", "siege", "siege", "siege", "siege", "line"]));
    expect(big.size).toBe(15);
    expect(big.attacker.picked.length).toBeLessThanOrEqual(15);
    expect(legalArmyV3(big.attacker.kinds, 15, budgetFor(15))).toBe(true);
    expect(legalArmyV3(big.defender.kinds, 15, budgetFor(15))).toBe(true);
    expect(big.defender.kinds.length).toBeLessThan(7); // artillery cap applies
  });

  it("fights a reproducible battle in the battle engine and maps casualties back", () => {
    const fight = encounter(["line", "line", "pike"], ["line", "archer"]);
    const first = simBridge.resolve(fight);
    const second = simBridge.resolve(structuredClone(fight));
    expect(first.resolver).toBe("field-v5-arena-v2");
    expect(first.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(second.digest).toBe(first.digest);
    expect(second.attacker).toEqual(first.attacker);
    expect(second.defender).toEqual(first.defender);
    expect(() => checkOutcome(fight, first)).not.toThrow();
    expect(verifySimBattle(first.replay)).toBe(first.digest);
    const survivors = [...first.attacker, ...first.defender].reduce((s, v) => s + v, 0);
    const start = [...fight.attacker.regiments, ...fight.defender.regiments].reduce((s, r) => s + r.strength, 0);
    expect(survivors).toBeLessThan(start); // someone was hurt
  }, 120_000);

  it("drives a campaign battle through the battle engine and replays it from the save", () => {
    let session = newSession(77, simBridge);
    session = playTurn(session, { valdoria: [{ type: "declareWar", target: "brenn" }] }, simBridge).session;
    const { session: fought, result } = playTurn(session, { valdoria: [{ type: "move", army: 10, path: ["brennholt"] }] }, simBridge);
    const battle = result.events.find(e => e.type === "battle");
    expect(battle?.text).toContain("field-v5-arena-v2");
    expect(battle?.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(saveCampaign(replayCampaign(fought, simBridge))).toBe(saveCampaign(fought));
  }, 180_000);
});
