import { artillery, catalog, legalArmy, mounted, sizes, type Size, type UnitKind } from "./catalog";

export const version = "field-command-v1";
export const stepSeconds = 0.2;
export type Point = { x: number; y: number };
export type Side = "blue" | "red";
export type Difficulty = "Cadet" | "Officer" | "Veteran";
export type Setup = { size: Size; budget: number; blue: UnitKind[]; red: UnitKind[]; difficulty: Difficulty; map?: "crossroads" | "orchard";
  doctrine?: import("./rules-v4").TacticalDoctrine;
  commander?: import("./rules-v5").CommanderRevision;
  movement?: typeof import("./rules-v5").stableMovement;
  generated?: import("./battlefield-generator").GeneratedBattlefield;
  mode?: import("./rules-v5").BattleMode;
  blueFaction?: import("./factions").FactionId; redFaction?: import("./factions").FactionId;
  blueSpecial?: (import("./factions").SpecialRegimentId | null)[];
  redSpecial?: (import("./factions").SpecialRegimentId | null)[] };
export type Order = { point: Point; facing?: number; target?: number; pace?: number };
export type Action =
  | { type: "begin" }
  | { type: "deploy" | "order"; ids: number[]; point: Point; facing?: number; target?: number; queue?: boolean }
  | { type: "cancel" | "rally"; ids: number[] }
  | import("./rules-v3").TacticalAction
  | import("./rules-v4").ExperimentalAction
  | import("./rules-v5").TacticalOrderV5;
export type Event = { id: number; tick: number; type: string; unit?: number; target?: number; point?: Point; killed?: number; wounded?: number };
export type Unit = Point & {
  id: number; side: Side; kind: UnitKind; facing: number; alive: number; killed: number; wounded: number;
  inflictedKilled: number; inflictedWounded: number; morale: number; ammo: number; ready: number;
  routing: boolean; rallied: number; routed: number; momentum: number; lastMove: number; orders: Order[];
};
export type Frame = {
  tick: number; units: Unit[]; phase: "deploy" | "battle" | "result";
  objective: Side | null; control: Record<Side, number>; result?: { winner: Side | null; reason: string };
  objectives?: (Side | null)[];
  defenseBudget?: Record<Side, number>;
};
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const quantize = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
export const heading = (a: Point, b: Point) => quantize(Math.atan2(b.y - a.y, b.x - a.x));
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const active = (unit: Unit) => unit.alive > 0 && !unit.routing;
export const dimensions = (size: Size) => ({ width: size === 4 ? 108 : size === 8 ? 128 : size === 15 ? 152 : 190,
  height: size === 4 ? 64 : size === 8 ? 83 : size === 15 ? 106 : 130 });
export const centerOf = (size: Size) => ({ x: dimensions(size).width / 2, y: dimensions(size).height / 2 });
export const holdSeconds = (size: Size) => size === 4 ? 85 : size === 8 ? 110 : size === 15 ? 135 : 180;
export const battleLimitSeconds = (size: Size) => size === 4 ? 175 : size === 8 ? 210 : size === 15 ? 255 : 310;

export function validSetup(setup: Setup) {
  return !!setup && sizes.includes(setup.size) && Number.isInteger(setup.budget) &&
    setup.budget >= setup.size * 80 && setup.budget <= setup.size * 165 &&
    ["Cadet", "Officer", "Veteran"].includes(setup.difficulty) &&
    legalArmy(setup.blue, setup.size, setup.budget) && legalArmy(setup.red, setup.size, setup.budget);
}

export class Field {
  get rules(): Record<UnitKind, { speed: number; people: number; morale: number; ammo: number }> { return catalog; }
  protected get spacing() { return 2; }
  protected get slotSpacing() { return 1.8; }
  readonly setup: Setup;
  readonly events: Event[] = [];
  readonly actions: { tick: number; action: Action }[] = [];
  readonly frame: Frame;

  constructor(setup: Setup, validator: (setup: Setup) => boolean = validSetup, flexible = false) {
    if (!validator(setup)) throw new Error("Invalid Field Command draft");
    this.setup = structuredClone(setup);
    const { width, height } = dimensions(setup.size);
    const units = (["blue", "red"] as const).flatMap(side => setup[side].map((kind, index): Unit => ({
      id: index + (side === "blue" ? 0 : flexible ? setup.blue.length : setup.size), side, kind,
      x: side === "blue" ? 12 + Math.floor(index / 5) * 4 : width - 12 - Math.floor(index / 5) * 4,
      y: height * (index % 5 + 1) / (Math.min(flexible ? setup[side].length : setup.size, 5) + 1),
      facing: side === "blue" ? 0 : Math.PI, alive: this.rules[kind].people,
      killed: 0, wounded: 0, inflictedKilled: 0, inflictedWounded: 0, morale: this.rules[kind].morale,
      ammo: this.rules[kind].ammo, ready: 0, routing: false, rallied: 0, routed: 0, momentum: 0, lastMove: -10, orders: [],
    })));
    this.frame = { tick: 0, units, phase: "deploy", objective: null, control: { blue: 0, red: 0 } };
  }

  emit(type: string, unit?: Unit, target?: Unit, losses?: { killed: number; wounded: number }) {
    this.events.push({ id: this.events.length, tick: this.frame.tick, type, unit: unit?.id, target: target?.id,
      point: unit && { x: unit.x, y: unit.y }, ...losses });
  }

  selection(ids: number[], side: Side = "blue") {
    return this.frame.units.filter(unit => unit.side === side && unit.alive && ids.includes(unit.id));
  }

  slots(ids: number[], point: Point, facing?: number, queue = false, side: Side = "blue") {
    const deploying = this.frame.phase === "deploy";
    const { width, height } = dimensions(this.setup.size);
    const units = this.selection(ids, side).filter(active);
    if (!units.length || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        (facing !== undefined && !Number.isFinite(facing))) return null;
    const positions = units.map(unit => queue ? (unit.orders.at(-1)?.point ?? unit) : unit);
    const average = { x: positions.reduce((sum, p) => sum + p.x, 0) / positions.length,
      y: positions.reduce((sum, p) => sum + p.y, 0) / positions.length };
    const angle = facing === undefined ? 0 : facing - units[0].facing;
    const offsets = positions.map(p => ({
      x: (p.x - average.x) * Math.cos(angle) - (p.y - average.y) * Math.sin(angle),
      y: (p.x - average.x) * Math.sin(angle) + (p.y - average.y) * Math.cos(angle),
    }));
    // Converged formations get fresh slots instead of sharing a destination.
    if (offsets.some((p, i) => offsets.slice(0, i).some(other => distance(p, other) < this.slotSpacing))) {
      offsets.forEach((p, i) => {
        p.x = (Math.floor(i / 5) - (Math.ceil(units.length / 5) - 1) / 2) * 3;
        p.y = (i % 5 - (Math.min(5, units.length) - 1) / 2) * 3;
      });
    }
    const lowX = deploying && side === "red" ? width * .75 : 2;
    const highX = deploying && side === "blue" ? width * .25 : width - 2;
    const minX = lowX - Math.min(...offsets.map(p => p.x));
    const maxX = highX - Math.max(...offsets.map(p => p.x));
    const minY = 2 - Math.min(...offsets.map(p => p.y));
    const maxY = height - 2 - Math.max(...offsets.map(p => p.y));
    if (minX > maxX || minY > maxY || (deploying && (point.x < lowX || point.x > highX || point.y < 2 || point.y > height - 2))) return null;
    const anchor = { x: clamp(point.x, minX, maxX), y: clamp(point.y, minY, maxY) };
    const slots = offsets.map((p, i) => ({ id: units[i].id, point: { x: quantize(anchor.x + p.x), y: quantize(anchor.y + p.y) } }));
    if (deploying && slots.some(slot => this.frame.units.some(unit => !ids.includes(unit.id) && distance(unit, slot.point) < this.spacing))) return null;
    return slots;
  }

  dispatch(action: Action, side: Side = "blue"): boolean {
    if (this.frame.phase === "result") return false;
    if (action.type === "begin") {
      if (this.frame.phase !== "deploy") return false;
      this.frame.phase = "battle";
      this.emit("begin");
    } else if (action.type === "cancel" || action.type === "rally") {
      const units = this.selection(action.ids, side);
      if (!units.length || this.frame.phase !== "battle") return false;
      if (action.type === "cancel") units.forEach(unit => { unit.orders = []; });
      else {
        const safe = this.rallyable(units);
        if (!safe.length) return false;
        for (const unit of safe) this.rally(unit);
      }
    } else if (action.type === "deploy" || action.type === "order") {
      const deploying = action.type === "deploy";
      if (deploying !== (this.frame.phase === "deploy")) return false;
      const slots = this.slots(action.ids, action.point, action.facing, action.queue, side);
      if (!slots) return false;
      const target = this.frame.units.find(unit => unit.id === action.target && unit.side !== side && unit.alive);
      if (action.target !== undefined && (deploying || !target)) return false;
      if (!deploying && action.queue && slots.some(slot => this.frame.units[slot.id].orders.length >= 12)) return false;
      const pace = Math.min(...slots.map(slot => this.rules[this.frame.units[slot.id].kind].speed));
      for (const slot of slots) {
        const unit = this.frame.units[slot.id];
        if (deploying) {
          Object.assign(unit, slot.point);
          unit.facing = action.facing ?? unit.facing;
        } else {
          const order = { point: slot.point, facing: action.facing, target: target?.id, pace: target ? undefined : pace };
          unit.orders = action.queue ? [...unit.orders, order] : [order];
        }
      }
      this.emit("order", this.frame.units[slots[0].id]);
    } else return false;
    this.actions.push({ tick: this.frame.tick, action: structuredClone(action) });
    return true;
  }

  /** The rally rule shared by a player's rally and the commander's `commandRally`. */
  protected rallyable(units: Unit[]) {
    return units.filter(unit => unit.routing && !unit.rallied &&
      !this.frame.units.some(enemy => enemy.side !== unit.side && active(enemy) && distance(enemy, unit) < 13));
  }

  protected rally(unit: Unit) {
    unit.routing = false;
    unit.morale = 45;
    unit.rallied++;
    this.emit("rally", unit);
  }

  private move(unit: Unit, point: Point, speed: number = catalog[unit.kind].speed) {
    const gap = distance(unit, point);
    if (gap < 0.001) return true;
    const pace = Math.min(gap, speed * stepSeconds * (unit.routing ? 1.35 : 1));
    unit.facing = heading(unit, point);
    unit.x = quantize(unit.x + (point.x - unit.x) / gap * pace);
    unit.y = quantize(unit.y + (point.y - unit.y) / gap * pace);
    unit.lastMove = this.frame.tick;
    if (mounted(unit.kind) && !unit.routing) unit.momentum = Math.min(7, unit.momentum + pace);
    return pace === gap;
  }

  private attack(unit: Unit, target: Unit) {
    const spec = catalog[unit.kind];
    const melee = unit.ammo === 0;
    const gap = distance(unit, target);
    if (this.frame.tick < unit.ready || (artillery(unit.kind) && !melee &&
      (gap < (unit.kind === "siege" ? 9 : 6) || this.frame.tick - unit.lastMove < (unit.kind === "siege" ? 10 : 6)))) return;
    const flank = Math.cos(heading(target, unit) - target.facing) < -0.25;
    const counter = unit.kind === "pike" && mounted(target.kind) ? 1.7 : mounted(unit.kind) && target.kind === "pike" && !flank ? 0.50 : 1;
    const charge = mounted(unit.kind) && unit.momentum >= 3.2;
    const shock = charge && !(target.kind === "pike" && !flank) ? 1.7 : 1;
    const difficulty = unit.side === "red" && this.setup.difficulty === "Cadet" ? 0.65 : 1;
    const pace = this.setup.size === 15 ? 0.66 : this.setup.size === 8 ? 0.72 : 0.76;
    const movement = (unit.kind === "line" || unit.kind === "elite") && !melee && unit.lastMove === this.frame.tick ? 0.75 : 1;
    const power = melee && spec.ammo ? 5 : spec.damage;
    const losses = Math.min(target.alive, Math.max(1, Math.round(power * Math.sqrt(unit.alive / spec.people) *
      pace * movement * counter * shock * difficulty * (flank ? 1.45 : 1) / catalog[target.kind].health)));
    const killed = Math.ceil(losses * (artillery(unit.kind) && !melee ? 0.55 : 0.38));
    const wounded = losses - killed;
    unit.facing = heading(unit, target);
    unit.ready = this.frame.tick + Math.ceil(spec.cooldown / stepSeconds);
    unit.ammo = Math.max(0, unit.ammo - 1);
    unit.momentum = 0;
    target.alive -= losses;
    target.killed += killed;
    target.wounded += wounded;
    unit.inflictedKilled += killed;
    unit.inflictedWounded += wounded;
    const previousMorale = target.morale;
    target.morale = quantize(Math.max(0, target.morale - 2 - losses * 78 / catalog[target.kind].people * (flank ? 1.4 : 1) - (shock > 1 ? 7 : 0)));
    this.emit((melee && spec.ammo) || (mounted(unit.kind) && !charge) ? "clash" : spec.audio, unit, target, { killed, wounded });
    if (!target.alive) this.emit("destroyed", target);
    else if (target.morale <= 24 && !target.routing) {
      target.routing = true;
      target.momentum = 0;
      target.routed++;
      target.orders = [];
      this.emit("route", target);
    } else if (previousMorale > 40 && target.morale <= 40) this.emit("wavering", target);
  }

  step() {
    if (this.frame.phase !== "battle") return;
    const frame = this.frame;
    frame.tick++;
    const { width } = dimensions(this.setup.size);
    const turn = frame.tick % 2 ? frame.units : [...frame.units].reverse();
    for (const unit of turn) {
      if (!unit.alive) continue;
      if (unit.routing) {
        this.move(unit, { x: unit.side === "blue" ? 2 : width - 2, y: unit.y });
        continue;
      }
      const enemies = frame.units.filter(other => other.side !== unit.side && active(other));
      unit.momentum = Math.max(0, unit.momentum - 0.13);
      const order = unit.orders[0];
      const target = enemies.find(other => other.id === order?.target);
      const range = unit.ammo || !catalog[unit.kind].ammo ? catalog[unit.kind].range : 2.8;
      const min = !unit.ammo ? 0 : unit.kind === "siege" ? 9 : unit.kind === "field" ? 6 : 0;
      if (order?.target !== undefined && !target) unit.orders.shift();
      else if (target && distance(unit, target) < min) {
        const angle = heading(target, unit);
        const { height } = dimensions(this.setup.size);
        this.move(unit, { x: clamp(target.x + Math.cos(angle) * (min + 2), 2, width - 2),
          y: clamp(target.y + Math.sin(angle) * (min + 2), 2, height - 2) });
      }
      else if (order && (!target || distance(unit, target) > range)) {
        if (this.move(unit, target ?? order.point, order.pace) && !target) {
          unit.facing = order.facing ?? unit.facing;
          unit.orders.shift();
        }
      }
      const foe = target && distance(unit, target) >= min && distance(unit, target) <= range ? target : enemies.reduce<Unit | undefined>((closest, enemy) => {
        const gap = distance(unit, enemy);
        return gap >= min && gap <= range && (!closest || gap < distance(unit, closest)) ? enemy : closest;
      }, undefined);
      if (foe) this.attack(unit, foe);
    }
    this.finishTick();
  }

  protected finishTick() {
    const frame = this.frame;
    const center = centerOf(this.setup.size);
    const blue = frame.units.filter(unit => unit.side === "blue" && active(unit));
    const red = frame.units.filter(unit => unit.side === "red" && active(unit));
    const blueOn = blue.some(unit => distance(unit, center) < 10);
    const redOn = red.some(unit => distance(unit, center) < 10);
    frame.objective = blueOn === redOn ? null : blueOn ? "blue" : "red";
    if (frame.objective) frame.control[frame.objective]++;
    const holdTicks = holdSeconds(this.setup.size) / stepSeconds;
    const limit = battleLimitSeconds(this.setup.size) / stepSeconds;
    if (!blue.length || !red.length) frame.result = { winner: blue.length ? "blue" : red.length ? "red" : null, reason: "Army broken" };
    else if (frame.objective && frame.control[frame.objective] >= holdTicks) frame.result = { winner: frame.objective, reason: "Crossroads secured" };
    else if (frame.tick >= limit) {
      const score = frame.control.blue - frame.control.red || blue.reduce((sum, u) => sum + u.alive, 0) - red.reduce((sum, u) => sum + u.alive, 0);
      frame.result = { winner: score > 0 ? "blue" : score < 0 ? "red" : null, reason: "Time limit" };
    }
    if (frame.result) {
      frame.phase = "result";
      this.emit("result");
    }
  }
}
