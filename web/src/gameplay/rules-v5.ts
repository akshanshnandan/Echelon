import type { UnitV4 } from "./rules-v4";
import type { FactionId, SpecialRegimentId } from "./factions";
import type { Point } from "./field";

export const version5 = "field-command-v5-experimental";
export const coordinatedCommander = "coordinated-v1";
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
