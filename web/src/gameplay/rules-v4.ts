import { heading, type Point, type Unit } from "./field";
import type { UnitV3 } from "./rules-v3";

export const version4 = "field-command-v4-experimental";
export type Formation = "line" | "column" | "square";
export type Engagement = "front" | "flank" | "rear";
export type TacticalDoctrine = "aggressive" | "balanced" | "defensive";
export type ExperimentalAction =
  | { type: "formation"; ids: number[]; formation: Formation }
  | { type: "bayonet"; ids: number[]; target: number };
export type UnitV4 = UnitV3 & {
  formation: Formation; pendingFormation: Formation | null; formationUntil: number;
  bayonetUntil: number; bayonetReady: number; bayonetTarget: number | null;
  lastEngagement: Engagement | null; lastEngagementTick: number;
};

export function turnToward(current: number, goal: number, limit: number) {
  const delta = Math.atan2(Math.sin(goal - current), Math.cos(goal - current));
  const facing = current + Math.max(-limit, Math.min(limit, delta));
  return Math.round(Math.atan2(Math.sin(facing), Math.cos(facing)) * 1e6) / 1e6;
}

export function engagementSector(target: Pick<Unit, "facing"> & Point, source: Point): Engagement {
  const alignment = Math.cos(heading(target, source) - target.facing);
  return alignment >= 0.5 ? "front" : alignment <= -0.5 ? "rear" : "flank";
}

export const infantryFormation = (unit: Pick<Unit, "kind">) => unit.kind === "line" || unit.kind === "elite";
