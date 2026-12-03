import { mounted } from "../gameplay/catalog";
import { active, centerOf, clamp, dimensions, distance, type Point, type Side } from "../gameplay/field";
import type { FieldV3 } from "../gameplay/field-v3";
import { inspectUnit, version3 } from "../gameplay/rules-v3";
import { groundAt } from "../gameplay/terrain";

export const protocol = { rules: version3, observation: "field-observation-v1", action: "field-action-v1" } as const;
export const decisionTicks = 15;
export const sides = ["blue", "red"] as const;
export type ArenaAction =
  | { kind: "pass" }
  | { kind: "move"; unit: number; point: Point }
  | { kind: "withdraw"; unit: number; point: Point }
  | { kind: "attack"; unit: number; target: number }
  | { kind: "charge"; unit: number; target: number }
  | { kind: "stop"; unit: number };
export type Observation = ReturnType<typeof observe>;
export type Choice = { tick: number; side: Side; index: number };

export function observe(field: FieldV3, side: Side) {
  const { tick, objective, control, units } = field.frame;
  return {
    version: protocol.observation, tick, side, objective, control: { ...control },
    map: field.setup.map ?? "crossroads", bounds: dimensions(field.setup.size), center: centerOf(field.setup.size),
    units: units.map(unit => ({
      ...inspectUnit(unit, version3, tick), x: unit.x, y: unit.y, routing: unit.routing,
      terrain: groundAt(field.ground, unit), order: unit.orders[0] ? structuredClone(unit.orders[0]) : null,
    })),
  };
}

export function legalActions(field: FieldV3, side: Side): ArenaAction[] {
  const actions: ArenaAction[] = [{ kind: "pass" }];
  if (field.frame.phase !== "battle") return actions;
  const { width } = dimensions(field.setup.size);
  const center = centerOf(field.setup.size);
  const sign = side === "blue" ? 1 : -1;
  const enemies = field.frame.units.filter(unit => unit.side !== side && active(unit));
  for (const unit of field.frame.units) {
    if (unit.side !== side || !active(unit)) continue;
    const live = field.unit(unit.id)!;
    const canCharge = mounted(unit.kind) && inspectUnit(live, version3, field.frame.tick).chargeReady &&
      !["woods", "marsh"].includes(groundAt(field.ground, unit));
    if (unit.orders.length) actions.push({ kind: "stop", unit: unit.id });
    for (const offset of [0, -7, 7]) actions.push({
      kind: "move", unit: unit.id, point: { x: center.x - sign * 3, y: center.y + sign * offset },
    });
    actions.push({ kind: "withdraw", unit: unit.id, point: { x: side === "blue" ? 8 : width - 8, y: unit.y } });
    for (const target of enemies) {
      actions.push({ kind: "attack", unit: unit.id, target: target.id });
      if (canCharge && distance(unit, target) <= 11) actions.push({ kind: "charge", unit: unit.id, target: target.id });
    }
  }
  return actions;
}

/** Decode only an index in the current seat's action menu. Incoming point, target and unit data are never trusted. */
export function decodeChoice(field: FieldV3, side: Side, choice: unknown): ArenaAction {
  if (field.frame.phase !== "battle" || field.frame.tick % decisionTicks || !choice || typeof choice !== "object" ||
      Object.keys(choice).length !== 3 || !["tick", "side", "index"].every(key => Object.hasOwn(choice, key))) {
    throw new Error("Invalid decision envelope");
  }
  const { tick, side: submittedSide, index } = choice as Choice;
  if (tick !== field.frame.tick || submittedSide !== side || !Number.isSafeInteger(index) || index < 0) {
    throw new Error("Invalid decision tick, seat or index");
  }
  const action = legalActions(field, side)[index];
  if (!action) throw new Error("Action index is outside the legal menu");
  return action;
}

const lastDecisions = new WeakMap<FieldV3, Record<Side, number>>();

export function applyChoice(field: FieldV3, side: Side, choice: unknown) {
  const action = decodeChoice(field, side, choice);
  const last = lastDecisions.get(field) ?? { blue: -1, red: -1 };
  if (last[side] === field.frame.tick) throw new Error("Seat already acted at this tick");
  last[side] = field.frame.tick;
  lastDecisions.set(field, last);
  if (action.kind === "pass") return action;
  if (action.kind === "charge" || action.kind === "withdraw") {
    const accepted = action.kind === "charge" ? field.commandCharge(side, [action.unit], action.target)
      : field.commandWithdrawal(side, [action.unit], action.point);
    if (!accepted) throw new Error("Engine rejected a legal Arena action");
    return action;
  }

  // Field.dispatch accepts Blue input only. This narrow adapter mirrors its single-unit
  // replacement order for Red as well. It leaves movement, targeting and combat to FieldV3.
  const unit = field.unit(action.unit)!;
  if (action.kind === "stop") unit.orders = [];
  else {
    const point = "target" in action ? field.unit(action.target)! : action.point;
    const { width, height } = dimensions(field.setup.size);
    const bounded = (value: number, max: number) => Math.round(clamp(value, 2, max - 2) * 1e6) / 1e6;
    unit.orders = [{
      point: { x: bounded(point.x, width), y: bounded(point.y, height) },
      target: "target" in action ? action.target : undefined,
      pace: action.kind === "move" ? field.rules[unit.kind].speed : undefined,
    }];
    field.emit("order", unit);
  }
  unit.withdrawalActive = false;
  return action;
}
