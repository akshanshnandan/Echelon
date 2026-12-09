import { FieldV2 } from "./field-v2";
import { active, dimensions, distance, heading, type Action, type Point, type Setup, type Unit } from "./field";
import { mounted } from "./catalog";
import { groundAt } from "./terrain";
import { version3, type UnitV3 } from "./rules-v3";

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Versioned simulation: v1/v2 constructors and replay verification stay frozen. */
export class FieldV3 extends FieldV2 {
  readonly version: string = version3;

  constructor(setup: Setup, validator?: (setup: Setup) => boolean) {
    super(setup, true, validator);
    for (const unit of this.frame.units as UnitV3[]) {
      Object.assign(unit, { energy: 100, activity: "holding", chargeUntil: 0,
        chargeReady: 0, chargeTarget: null, withdrawalUntil: 0,
        withdrawalActive: false, movementModifier: 1 });
    }
  }

  unit(id: number): UnitV3 | undefined {
    return this.frame.units.find((unit: Unit) => unit.id === id) as UnitV3 | undefined;
  }

  commandCharge(side: "blue" | "red", ids: number[], targetId: number): boolean {
    if (this.frame.phase !== "battle" || !Array.isArray(ids) || !ids.length || ids.length > this.setup.size ||
        ids.some(id => !Number.isInteger(id)) || !Number.isInteger(targetId) ||
        new Set(ids).size !== ids.length) return false;
    const units = ids.map(id => this.unit(id));
    const target = this.unit(targetId);
    const tick = this.frame.tick;
    if (!target || target.side === side || !active(target) || units.some(unit => !unit ||
        unit.side !== side || !active(unit) || !mounted(unit.kind) || unit.energy < 35 ||
        tick < unit.chargeReady || tick < unit.chargeUntil ||
        groundAt(this.ground, unit) === "marsh" || groundAt(this.ground, unit) === "woods")) return false;
    for (const unit of units as UnitV3[]) {
      unit.energy = round(unit.energy - 30);
      unit.chargeUntil = tick + 12;
      unit.chargeReady = tick + 65;
      unit.chargeTarget = target.id;
      unit.orders = [{ point: { x: target.x, y: target.y }, target: target.id }];
      unit.activity = "charging";
      this.emit("charge", unit, target);
    }
    return true;
  }

  commandWithdrawal(side: "blue" | "red", ids: number[], point: Point): boolean {
    const { width, height } = dimensions(this.setup.size);
    if (this.frame.phase !== "battle" || !Array.isArray(ids) || !ids.length || ids.length > this.setup.size ||
        ids.some(id => !Number.isInteger(id)) || new Set(ids).size !== ids.length ||
        !point || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        point.x < 2 || point.x > width - 2 || point.y < 2 || point.y > height - 2) return false;
    const units = ids.map(id => this.unit(id));
    if (units.some(unit => !unit || unit.side !== side || !active(unit))) return false;
    const selected = units as UnitV3[];
    const anchor = { x: selected.reduce((sum, unit) => sum + unit.x, 0) / selected.length,
      y: selected.reduce((sum, unit) => sum + unit.y, 0) / selected.length };
    const pace = Math.min(...selected.map(unit => this.rules[unit.kind].speed));
    for (const unit of selected) {
      const destination = { x: round(clamp(point.x + unit.x - anchor.x, 2, width - 2)),
        y: round(clamp(point.y + unit.y - anchor.y, 2, height - 2)) };
      unit.orders = [{ point: destination, pace }];
      if (!unit.withdrawalActive) unit.withdrawalUntil = this.frame.tick + 16;
      unit.withdrawalActive = true;
      unit.activity = "withdrawing";
      this.emit("withdraw", unit);
    }
    return true;
  }

  override dispatch(action: Action, side: "blue" | "red" = "blue"): boolean {
    if (action.type !== "charge" && action.type !== "withdraw") {
      const accepted = super.dispatch(action, side);
      if (accepted && "ids" in action && action.type !== "deploy") for (const id of action.ids)
        this.unit(id)!.withdrawalActive = false;
      return accepted;
    }
    const accepted = action.type === "charge"
      ? this.commandCharge(side, action.ids, action.target)
      : this.commandWithdrawal(side, action.ids, action.point);
    if (!accepted) return false;
    this.actions.push({ tick: this.frame.tick, action: structuredClone(action) });
    return true;
  }

  private baseMovementModifier(unit: UnitV3) {
    const energy = 0.72 + 0.28 * unit.energy / 100;
    const morale = 0.82 + 0.18 * Math.min(112, unit.morale) / 112;
    return round(energy * morale);
  }

  protected override advanceUnit(unit: Unit, goal: Point, pace: number, occupied: readonly Unit[]) {
    const v3 = unit as UnitV3;
    const charging = mounted(unit.kind) && this.frame.tick < v3.chargeUntil &&
      groundAt(this.ground, unit) !== "woods" && groundAt(this.ground, unit) !== "marsh";
    if (v3.chargeUntil > this.frame.tick && !charging) v3.chargeUntil = this.frame.tick;
    return super.advanceUnit(unit, goal, pace * this.baseMovementModifier(v3) * (charging ? 1.55 : 1), occupied);
  }

  protected override shot(source: Unit, enemies: readonly Unit[]) {
    const v3 = source as UnitV3;
    // V2's passive momentum bonus is deliberately disabled: v3 only charges by order.
    const momentum = source.momentum;
    source.momentum = 0;
    const shot = super.shot(source, enemies);
    source.momentum = momentum;
    if (!shot) return shot;
    const energy = 0.7 + 0.3 * v3.energy / 100;
    const morale = 0.75 + 0.25 * Math.min(112, source.morale) / 112;
    let modifier = energy * morale;
    if (this.frame.tick < v3.withdrawalUntil) modifier *= 0.9;
    if (mounted(source.kind) && this.frame.tick < v3.chargeUntil &&
        v3.chargeTarget === shot.target.id && distance(source, shot.target) <= 3.5) {
      const pikeFront = shot.target.kind === "pike" &&
        Math.cos(heading(shot.target, source) - shot.target.facing) >= -0.25;
      modifier *= pikeFront ? 0.55 : 1.65;
      shot.shock = pikeFront ? 0 : 7;
      v3.chargeUntil = this.frame.tick;
      v3.chargeTarget = null;
      this.emit("charge_hit", source, shot.target);
    }
    shot.demand = Math.max(1, Math.round(shot.demand * modifier));
    return shot;
  }

  protected override resolve(shots: readonly NonNullable<ReturnType<FieldV2["shot"]>>[]) {
    for (const shot of shots) {
      const target = shot.target as UnitV3;
      if (this.frame.tick < target.withdrawalUntil) shot.demand = Math.max(1, Math.round(shot.demand * 1.18));
    }
    super.resolve(shots);
  }

  override step() {
    if (this.frame.phase !== "battle") return;
    const before = this.frame.units.map(unit => ({ x: unit.x, y: unit.y, ready: unit.ready, ammo: unit.ammo }));
    super.step();
    for (const unit of this.frame.units as UnitV3[]) {
      if (!unit.alive) continue;
      const prior = before[unit.id];
      const moved = distance(unit, prior) > 0.005;
      const fought = unit.ready > prior.ready || unit.ammo < prior.ammo;
      const charging = this.frame.tick < unit.chargeUntil;
      const energyChange = (moved ? -(charging ? 0.65 : 0.18) : 0) +
        (fought ? -0.35 : 0) + (!moved && !fought ? 0.5 : 0);
      unit.energy = round(clamp(unit.energy + energyChange, 0, 100));
      unit.movementModifier = this.baseMovementModifier(unit);
      if (!unit.orders.length || unit.routing) unit.withdrawalActive = false;
      if (unit.routing) unit.activity = "routing";
      else if (charging) unit.activity = "charging";
      else if (unit.withdrawalActive) unit.activity = "withdrawing";
      else if (fought) unit.activity = "engaging";
      else if (unit.energy < 20) unit.activity = "exhausted";
      else if (unit.ready > this.frame.tick && this.frame.units.some(other => other.side !== unit.side && active(other) &&
        distance(unit, other) <= this.rules[unit.kind].range)) unit.activity = "reloading";
      else unit.activity = moved ? "marching" : "holding";
      if (!charging && unit.chargeTarget !== null && this.frame.tick >= unit.chargeUntil) unit.chargeTarget = null;
    }
  }
}
