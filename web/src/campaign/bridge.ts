// TacticalBridge: how the campaign asks for a field battle to be resolved.
// The campaign never accepts a client-reported outcome; outcomes come only from a bridge it runs itself.
import { catalog } from "../gameplay/catalog";
import { digestOf } from "./digest";
import { mulberry32 } from "./rng";
import { terrainDefence } from "./world";
import type { ArmyId, NationId, ProvinceId, Regiment, Terrain } from "./types";

export type BattleSide = { nation: NationId; armies: ArmyId[]; regiments: Regiment[] };
export type BattleEncounter = {
  id: string;
  /** Deterministic per battle: derived from the campaign seed, turn, province and battle index. */
  seed: number;
  turn: number;
  province: ProvinceId;
  terrain: Terrain;
  fortress: 0 | 1 | 2;
  /** True when the defender owns the province and so fights from its fort. */
  defenderHoldsFortress: boolean;
  attacker: BattleSide;
  defender: BattleSide;
};
export type BattleOutcome = {
  resolver: string;
  /** Draws count as a defender win: the defender holds the field. */
  winner: "attacker" | "defender";
  /** Remaining strength per regiment, in encounter order. */
  attacker: number[];
  defender: number[];
  digest: string;
};
export interface TacticalBridge {
  readonly id: string;
  resolve(encounter: BattleEncounter): BattleOutcome;
}

/** Checks the outcome against the encounter. A bridge that breaks these rules is a bug, so this throws. */
export function checkOutcome(encounter: BattleEncounter, outcome: BattleOutcome): BattleOutcome {
  const check = (before: Regiment[], after: unknown) => Array.isArray(after) && after.length === before.length &&
    after.every((value, i) => Number.isInteger(value) && value >= 0 && value <= before[i].strength);
  if (outcome.winner !== "attacker" && outcome.winner !== "defender") throw new Error("Battle outcome has no winner");
  if (!check(encounter.attacker.regiments, outcome.attacker) || !check(encounter.defender.regiments, outcome.defender))
    throw new Error("Battle outcome casualties do not match the encounter");
  if (typeof outcome.digest !== "string" || !/^[0-9a-f]{64}$/.test(outcome.digest)) throw new Error("Battle outcome digest missing");
  return outcome;
}

const combatWeight = (regiment: Regiment) => regiment.strength * catalog[regiment.kind].damage * catalog[regiment.kind].morale;

/**
 * Fast analytic auto-resolve for tests and AI soaks: weighted strength, terrain and fortress bonuses for
 * the defender, and ±10% seeded luck per side. Integer arithmetic only. It never runs the battle engine.
 */
export const analyticBridge: TacticalBridge = {
  id: "analytic-v1",
  resolve(encounter) {
    const next = mulberry32(encounter.seed);
    const luckA = 90 + (next() % 21), luckD = 90 + (next() % 21);
    const defenceBonus = 100 + terrainDefence[encounter.terrain] + (encounter.defenderHoldsFortress ? 25 * encounter.fortress : 0);
    const a = encounter.attacker.regiments.reduce((sum, r) => sum + combatWeight(r), 0) * luckA * 100;
    const d = encounter.defender.regiments.reduce((sum, r) => sum + combatWeight(r), 0) * luckD * defenceBonus;
    const winner = a > d ? "attacker" : "defender";
    const low = Math.min(a, d), high = Math.max(a, d, 1);
    const winnerLoss = 8 + Math.floor((22 * low) / high), loserLoss = 30 + Math.floor((25 * low) / high);
    const apply = (regiments: Regiment[], percent: number) =>
      regiments.map(r => r.strength - Math.ceil((r.strength * percent) / 100));
    const outcome = {
      resolver: this.id, winner,
      attacker: apply(encounter.attacker.regiments, winner === "attacker" ? winnerLoss : loserLoss),
      defender: apply(encounter.defender.regiments, winner === "defender" ? winnerLoss : loserLoss),
    } as const;
    return { ...outcome, digest: digestOf({ encounter, outcome }) };
  },
};
