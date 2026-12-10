import { catalog, type Size } from "../gameplay/catalog";
import { battleLimitSeconds, dimensions, holdSeconds, stepSeconds, type Frame, type Point, type Setup, type Side } from "../gameplay/field";
import type { BattleMode, UnitV5 } from "../gameplay/rules-v5";
import { groundAt, patches, type Patch } from "../gameplay/terrain";
import { mounted } from "../gameplay/catalog";
import { candidateCount, candidateVersion, menu, type Candidate } from "../arena-v2/candidate-menu";
import { blocked } from "../arena-v2/general";

/**
 * Browser-safe re-statement of the `field-v5-candidates-v1` observation used to train the Phase 38C
 * policies (ResearchMatch.observe + CandidateMatch.observe). It reads a FieldV5 frame and never mutates it.
 * observation.test.ts checks it value-for-value against CandidateMatch over complete matches.
 */
export const encodingVersion = candidateVersion;
export const observationLength = 10 + 15 * 2 * 12 + 30 * 7;
export const actionLength = candidateCount;
const kinds = Object.keys(catalog);
const slotCount = 15;

export type CandidateContext = Readonly<{
  side: Side; size: Size; mode: BattleMode; cadence: number;
  width: number; height: number; points: readonly Point[]; ground: readonly Patch[];
  maxTicks: number; objectiveGoal: number;
}>;

export function candidateContext(setup: Setup, side: Side, cadence = 10): CandidateContext {
  const mode: BattleMode = setup.mode ?? "classic";
  const { width, height } = dimensions(setup.size);
  return {
    side, size: setup.size, mode, cadence, width, height,
    points: (mode === "multiple" ? [.28, .5, .72] : [.5]).map(fraction => ({ x: width / 2, y: height * fraction })),
    ground: patches(setup.size, setup.map ?? "crossroads", setup.generated),
    maxTicks: battleLimitSeconds(setup.size) / stepSeconds,
    objectiveGoal: holdSeconds(setup.size) * (mode === "multiple" ? 2 : 1) / stepSeconds,
  };
}

export type CandidateState = { observation: Float32Array; mask: boolean[]; choices: (Candidate | null)[] };

export function observeCandidates(frame: Frame, context: CandidateContext): CandidateState {
  const { side, width, height, ground } = context;
  const enemy: Side = side === "blue" ? "red" : "blue";
  const direction = side === "blue" ? 1 : -1;
  const units = (seat: Side) => (frame.units as UnitV5[]).filter(unit => unit.side === seat);
  const owners = frame.objectives ?? [frame.objective];
  const values: number[] = [frame.tick / context.maxTicks, frame.control[side] / context.objectiveGoal,
    frame.control[enemy] / context.objectiveGoal, context.size / slotCount,
    Number(context.mode === "multiple"), Number(context.mode === "elimination"),
    ...Array.from({ length: 3 }, (_, i) => owners[i] === side ? 1 : owners[i] === enemy ? -1 : 0),
    context.cadence / 30];
  for (const seat of [side, enemy]) {
    const list = units(seat);
    for (let i = 0; i < slotCount; i++) {
      const unit = list[i];
      values.push(...(unit ? [
        1, (kinds.indexOf(unit.kind) + 1) / kinds.length, side === "blue" ? unit.x / width : 1 - unit.x / width,
        unit.y / height, unit.alive / catalog[unit.kind].people, unit.morale / 120, unit.energy / 100,
        unit.ammo / Math.max(1, catalog[unit.kind].ammo), Number(unit.routing),
        seat === side ? Number(unit.orders.length > 0) : 0,
        unit.formation === "square" ? 1 : unit.formation === "column" ? -1 : 0,
        seat === side ? Number(Boolean(blocked(unit, frame.tick))) : 0,
      ] : Array<number>(12).fill(0)));
    }
  }
  for (const seat of [side, enemy]) {
    const list = units(seat);
    for (let i = 0; i < slotCount; i++) {
      const unit = list[i];
      if (!unit) { values.push(0, 0, 0, 0, 0, 0, 0); continue; }
      const order = seat === side ? unit.orders[0] : undefined;
      const terrain = groundAt(ground, unit);
      values.push(Math.cos(unit.facing) * direction, Math.sin(unit.facing),
        terrain === "woods" ? 1 : terrain === "marsh" ? -1 : 0,
        order ? (order.point.x - unit.x) * direction / width : 0, order ? (order.point.y - unit.y) / height : 0,
        seat === side ? Number(mounted(unit.kind) && unit.chargeReady <= frame.tick && unit.energy >= 35) : 0,
        seat === side ? Number(unit.ready <= frame.tick) : 0);
    }
  }
  const choices = menu({ frame, side, width, height, points: context.points }, ground);
  return { observation: Float32Array.from(values), mask: choices.map((choice, index) => index === 0 || choice !== null), choices };
}
