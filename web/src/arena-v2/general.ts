import { artillery, mounted, type Size, type UnitKind } from "../gameplay/catalog";
import { active, clamp, distance, type Frame, type Point, type Side } from "../gameplay/field";
import type { UnitV5 } from "../gameplay/rules-v5";
import type { Command } from "../multiplayer/protocol";

export const policyIds = ["balanced", "aggressive", "defensive", "maneuver"] as const;
export type PolicyId = typeof policyIds[number];
export const agentProtocol = "field-v5-general-v1";
export type Observation = Readonly<{ protocol: typeof agentProtocol; side: Side; size: Size;
  width: number; height: number; frame: Frame; points: readonly Point[] }>;
export type General = { decide(observation: Observation): Command | null };

const infantry = (unit: UnitV5) => unit.kind === "line" || unit.kind === "elite";
export const blocked = (unit: UnitV5, tick: number) => unit.chargeApproach || unit.chargeUntil > tick ||
  unit.bayonetUntil > tick || unit.withdrawalActive || unit.entrenchUntil > tick;

export function createGeneral(id: PolicyId, seed: number): General {
  let cursor = seed % 15;
  let state = seed >>> 0;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const restraint = new Map<number, number>();
  return {
    decide({ side, width, height, frame, points }) {
      const own = (frame.units as UnitV5[]).filter(unit => unit.side === side);
      const enemies = (frame.units as UnitV5[]).filter(unit => unit.side !== side && active(unit));
      const direction = side === "blue" ? 1 : -1;
      const candidates: { command: Command; score: number; unit: number }[] = [];
      for (let index = 0; index < own.length; index++) {
        const unit = own[index];
        if (!active(unit) || blocked(unit, frame.tick)) continue;
        const add = (command: Command, score: number) => candidates.push({
          command, score: score + random() * .01, unit: unit.id,
        });
        const near = enemies.reduce<UnitV5 | undefined>((best, enemy) =>
          !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, undefined);
        const gap = near ? distance(unit, near) : Infinity;
        const tick = frame.tick;
        const horse = mounted(unit.kind), gun = artillery(unit.kind);
        const point = points[id === "maneuver" && points.length > 1 ? index % points.length :
          points.length > 1 && index % 4 === 3 ? (index % 2 ? 2 : 0) : Math.floor(points.length / 2)];
        const lane = (index % 5 - 2) * 3;
        const position = (x: number, y: number) => ({ x: clamp(x, 2, width - 2), y: clamp(y, 2, height - 2) });
        if (near && horse && near.kind !== "pike" && near.formation !== "square" && unit.energy >= 35 &&
            tick >= unit.chargeReady && gap > 3 && gap < (id === "aggressive" ? 21 : id === "defensive" ? 9 : 14))
          add({ type: "charge", ids: [unit.id], target: near.id }, 60 - gap * .33);
        if (near && infantry(unit) && !unit.pendingFormation) {
          if (mounted(near.kind) && gap < 7 && unit.formation !== "square")
            add({ type: "formation", ids: [unit.id], formation: "square" }, 61);
          if (unit.formation === "square" && (!mounted(near.kind) || gap > 11) || unit.formation === "column" && gap < 15)
            add({ type: "formation", ids: [unit.id], formation: "line" }, 55);
          if (id === "maneuver" && gap > 23 && unit.formation === "line" && distance(unit, point) > 23)
            add({ type: "formation", ids: [unit.id], formation: "column" }, 39);
          if (id === "aggressive" && unit.formation !== "square" && tick >= unit.bayonetReady &&
              unit.energy >= 45 && gap > 3 && gap < 13 && !mounted(near.kind))
            add({ type: "bayonet", ids: [unit.id], target: near.id }, 54 - gap * .23);
        }
        if (gun && gap < 9 && tick >= unit.withdrawalUntil)
          add({ type: "withdraw", ids: [unit.id], point: position(unit.x - direction * 10, unit.y) }, 58);
        if (near && id === "aggressive" && !gun && gap < 16 && unit.orders[0]?.target !== near.id)
          add({ type: "order", ids: [unit.id], target: near.id, point: position(near.x, near.y) }, 42 - gap * .19);

        const advance = id === "aggressive" ? 5 : id === "defensive" ? -5 : -1;
        const flank = horse && id === "maneuver" ? (index % 2 ? 8 : -8) : 0;
        const goal = position(point.x + direction * (gun ? -17 : advance), point.y + lane + flank);
        const existing = unit.orders[0];
        if (!existing && distance(unit, goal) <= 4 && id === "defensive" &&
            ["line", "pike", "field"].includes(unit.kind) && !unit.entrenched && (frame.defenseBudget?.[side] ?? 0) > 0)
          add({ type: "entrench", ids: [unit.id] }, 37);
        if (!unit.entrenched && unit.formation !== "square" && distance(unit, goal) > 3 && !existing)
          add({ type: "order", ids: [unit.id], point: goal, facing: direction === 1 ? 0 : Math.PI },
            27 + (index === cursor % own.length ? 5 : 0) + (gun ? 1 : 0) + (id === "maneuver" && horse ? 5 : 0));
      }
      cursor++;
      const chosen = candidates.filter(candidate => (restraint.get(candidate.unit) ?? -100) <= frame.tick - 10)
        .sort((a, b) => b.score - a.score)[0];
      if (!chosen) return null;
      restraint.set(chosen.unit, frame.tick);
      return chosen.command;
    },
  };
}

export type Roster = UnitKind[];
