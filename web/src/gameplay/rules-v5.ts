import type { UnitV4 } from "./rules-v4";
import type { FactionId, SpecialRegimentId } from "./factions";
import type { Point } from "./field";

export const version5 = "field-command-v5-experimental";
export const coordinatedCommander = "coordinated-v1";
/**
 * Second scripted-commander revision. It is coordinated-v1 plus rallying routed regiments once they are clear
 * of the enemy. coordinated-v1 is unchanged and stays the default for comparisons. Valid under v5 and v6.
 */
export const rallyCommander = "coordinated-v2";
export type CommanderRevision = typeof coordinatedCommander | typeof rallyCommander;
export const stableMovement = "stable-v1";
export type BattleMode = "classic" | "multiple" | "elimination";
export type TacticalStance = "hold" | "advance" | "defend" | "skirmish" | null;
export type TacticalOrderV5 =
  | { type: "hold" | "skirmish" | "entrench"; ids: number[] }
  | { type: "advance" | "defend"; ids: number[]; point: Point };
export type ChargeApproach = "bayonet" | "cavalry";
export type UnitV5 = UnitV4 & {
  faction: FactionId; special: SpecialRegimentId | null;
  stance: TacticalStance;
  entrenched: boolean; entrenchUntil: number;
  chargeApproach: ChargeApproach | null;
  chargeApproachTarget: number | null;
  chargeApproachUntil: number;
};
