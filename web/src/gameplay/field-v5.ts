import { catalog, mounted } from "./catalog";
import { active, battleLimitSeconds, centerOf, clamp, dimensions, distance, holdSeconds, stepSeconds,
  type Action, type Setup, type Unit } from "./field";
import { FieldV4 } from "./field-v4";
import { groundAt } from "./terrain";
import { infantryFormation } from "./rules-v4";
import { turnToward } from "./rules-v4";
import { engagementSector } from "./rules-v4";
import { FieldV2 } from "./field-v2";
import { stableMovement, version5, type ChargeApproach, type TacticalOrderV5, type UnitV5 } from "./rules-v5";
import { FormationMovement } from "./formation-movement";
import { validateBattlefield } from "./battlefield-generator";
import { generateBattlefield } from "./battlefield-generator";
import { specialRegiments, validFactions } from "./factions";
import { validSetupV5 } from "./rules-v3";

/** Second experimental revision. V4 recordings continue to use FieldV4. */
export class FieldV5 extends FieldV4 {
  override readonly version: string = version5;
  private readonly movement = new FormationMovement();

  protected override get stableMovement() { return this.setup.movement === stableMovement; }

  protected override movementControlsFacing(unit: Unit) {
    return this.stableMovement && this.movement.controlsFacing(unit, this.frame.tick);
  }

  protected override pursue(unit: Unit, target: Unit, gap: number, maximum: number) {
    return this.stableMovement ? this.movement.pursue(unit as UnitV5, target, gap, maximum, this.frame.tick) :
      super.pursue(unit, target, gap, maximum);
  }

  protected override steerUnit(unit: Unit, goal: { x: number; y: number }, stride: number, occupied: readonly Unit[],
    terrain: ReturnType<typeof groundAt>) {
    return this.stableMovement ? this.movement.step(unit as UnitV5, goal, stride, occupied, terrain, this.setup.size, this.frame.tick) :
      super.steerUnit(unit, goal, stride, occupied, terrain);
  }

  constructor(setup: Setup) {
    if ((setup.generated && !validateBattlefield(setup.size, setup.generated)) || !validFactions(setup))
      throw new Error("Invalid experimental draft");
    super(setup, validSetupV5);
    if (setup.generated) this.ground.splice(0, this.ground.length, ...generateBattlefield(setup.size, setup.generated));
    if (setup.mode === "multiple") this.frame.objectives = [null, null, null];
    if (setup.mode === "elimination") this.frame.objectives = [];
    const allowance = setup.size === 4 ? 1 : setup.size === 8 ? 2 : setup.size === 15 ? 3 : 4;
    this.frame.defenseBudget = { blue: allowance, red: allowance };
    for (const unit of this.frame.units as UnitV5[]) {
      const index = unit.side === "blue" ? unit.id : unit.id - setup.blue.length;
      const faction = unit.side === "blue" ? setup.blueFaction ?? "neutral" : setup.redFaction ?? "neutral";
      const special = (unit.side === "blue" ? setup.blueSpecial : setup.redSpecial)?.[index] ?? null;
      Object.assign(unit, { faction, special, stance: null, entrenched: false, entrenchUntil: 0,
        chargeApproach: null, chargeApproachTarget: null, chargeApproachUntil: 0 });
      if (special) {
        const spec = specialRegiments[special];
        unit.alive = spec.people;
        unit.morale = spec.morale;
        unit.ammo = spec.ammo;
      }
    }
  }

  override unit(id: number): UnitV5 | undefined { return super.unit(id) as UnitV5 | undefined; }

  override commandFormation(side: "blue" | "red", ids: number[], formation: "line" | "column" | "square") {
    const accepted = super.commandFormation(side, ids, formation);
    if (accepted) for (const id of ids) {
      const unit = this.unit(id)!;
      if (unit.faction === "prussia") unit.formationUntil = Math.max(this.frame.tick + 1, unit.formationUntil - 2);
    }
    return accepted;
  }

  private queueCharge(side: "blue" | "red", ids: number[], targetId: number, kind: ChargeApproach) {
    if (this.frame.phase !== "battle" || !Array.isArray(ids) || !ids.length || ids.length > this.setup.size ||
        ids.some(id => !Number.isInteger(id)) || new Set(ids).size !== ids.length || !Number.isInteger(targetId)) return false;
    const target = this.unit(targetId);
    const units = ids.map(id => this.unit(id));
    if (!target || target.side === side || !active(target) || units.some(unit => !unit || unit.side !== side ||
        !active(unit) || (kind === "bayonet" ? !infantryFormation(unit) || unit.formation === "square" ||
        !!unit.pendingFormation || unit.energy < 45 || this.frame.tick < unit.bayonetReady ||
        this.frame.tick < unit.bayonetUntil : !mounted(unit.kind) || unit.energy < 35 ||
        this.frame.tick < unit.chargeReady || this.frame.tick < unit.chargeUntil))) return false;
    for (const unit of units as UnitV5[]) {
      unit.chargeApproach = kind;
      unit.chargeApproachTarget = targetId;
      unit.chargeApproachUntil = this.frame.tick + 300;
      unit.orders = [{ point: { x: target.x, y: target.y }, target: targetId }];
      unit.activity = "marching";
      this.emit("charge_prepare", unit, target);
    }
    return true;
  }

  override commandBayonet(side: "blue" | "red", ids: number[], targetId: number): boolean {
    const target = this.unit(targetId);
    if (target && ids.every(id => { const unit = this.unit(id); return unit && distance(unit, target) <= 10; }))
      return super.commandBayonet(side, ids, targetId);
    return this.queueCharge(side, ids, targetId, "bayonet");
  }

  override commandCharge(side: "blue" | "red", ids: number[], targetId: number): boolean {
    const target = this.unit(targetId);
    if (target && ids.every(id => { const unit = this.unit(id); return unit && distance(unit, target) <= 9; })) {
      if (ids.some(id => { const unit = this.unit(id); return unit && ["marsh", "woods"].includes(groundAt(this.ground, unit)); }))
        return false;
      return super.commandCharge(side, ids, targetId);
    }
    return this.queueCharge(side, ids, targetId, "cavalry");
  }

  private clearApproach(unit: UnitV5, cancelled = true) {
    if (!unit.chargeApproach) return;
    unit.chargeApproach = null;
    unit.chargeApproachTarget = null;
    unit.chargeApproachUntil = 0;
    if (cancelled) this.emit("charge_cancel", unit);
  }

  commandEarthworks(side: "blue" | "red", ids: number[]): boolean {
    if (this.frame.phase !== "battle" || !Array.isArray(ids) || !ids.length || ids.length > this.setup.size ||
        ids.some(id => !Number.isInteger(id)) || new Set(ids).size !== ids.length ||
        (this.frame.defenseBudget?.[side] ?? 0) < ids.length) return false;
    const units = ids.map(id => this.unit(id));
    if (units.some(unit => !unit || unit.side !== side || !active(unit) || mounted(unit.kind) ||
        unit.kind === "archer" || unit.entrenched || unit.entrenchUntil > this.frame.tick ||
        unit.pendingFormation || unit.chargeApproach || unit.bayonetUntil > this.frame.tick ||
        unit.chargeUntil > this.frame.tick)) return false;
    for (const unit of units as UnitV5[]) {
      unit.orders = [];
      unit.stance = "hold";
      unit.entrenchUntil = this.frame.tick + 20;
      this.emit("entrench", unit);
    }
    this.frame.defenseBudget![side] -= units.length;
    return true;
  }

  /**
   * Commander-side rally. It has the same effect and the same safety rule as a player's `rally` dispatch, but it
   * does not log to `actions`, like the other `command*` methods. Rallies every listed regiment that is routing,
   * has not rallied before, and has no active enemy within 13. Returns true if any regiment rallied.
   */
  commandRally(side: "blue" | "red", ids: number[]): boolean {
    if (this.frame.phase !== "battle" || !Array.isArray(ids) || !ids.length || ids.length > this.setup.size ||
        ids.some(id => !Number.isInteger(id)) || new Set(ids).size !== ids.length) return false;
    const safe = this.selection(ids, side).filter(unit => unit.routing && !unit.rallied &&
      !this.frame.units.some(enemy => enemy.side !== unit.side && active(enemy) && distance(enemy, unit) < 13));
    for (const unit of safe) this.rally(unit);
    return safe.length > 0;
  }

  private commandTactical(action: TacticalOrderV5, side: "blue" | "red"): boolean {
    if (action.type === "entrench") {
      const accepted = this.commandEarthworks(side, action.ids);
      if (accepted) this.actions.push({ tick: this.frame.tick, action: structuredClone(action) });
      return accepted;
    }
    if (this.frame.phase !== "battle" || !Array.isArray(action.ids) || !action.ids.length ||
        action.ids.length > this.setup.size || action.ids.some(id => !Number.isInteger(id)) ||
        new Set(action.ids).size !== action.ids.length) return false;
    const units = action.ids.map(id => this.unit(id));
    if (units.some(unit => !unit || unit.side !== side || !active(unit) ||
        (action.type === "skirmish" && unit.kind !== "archer"))) return false;
    let slots: ReturnType<typeof this.slots> = null;
    if (action.type === "advance" || action.type === "defend") {
      if (!action.point || !Number.isFinite(action.point.x) || !Number.isFinite(action.point.y)) return false;
      slots = this.slots(action.ids, action.point, undefined, false, side);
      if (!slots) return false;
    }
    const pace = action.type === "advance" ? Math.min(...(units as UnitV5[]).map(unit => this.rules[unit.kind].speed)) * .85 : undefined;
    for (const unit of units as UnitV5[]) {
      this.clearApproach(unit);
      if (unit.bayonetUntil > this.frame.tick || unit.chargeUntil > this.frame.tick) {
        unit.bayonetUntil = this.frame.tick;
        unit.bayonetTarget = null;
        unit.chargeUntil = this.frame.tick;
        unit.chargeTarget = null;
        this.emit("charge_cancel", unit);
      }
      unit.stance = action.type;
      unit.orders = slots ? [{ point: slots.find(slot => slot.id === unit.id)!.point, pace }] : [];
      this.emit(action.type, unit);
    }
    this.actions.push({ tick: this.frame.tick, action: structuredClone(action) });
    return true;
  }

  override dispatch(action: Action, side: "blue" | "red" = "blue"): boolean {
    if (["hold", "advance", "defend", "skirmish", "entrench"].includes(action.type))
      return this.commandTactical(action as TacticalOrderV5, side);
    const activeCharges = "ids" in action && ["order", "cancel", "withdraw"].includes(action.type) ?
      new Set(action.ids.filter(id => { const unit = this.unit(id); return unit &&
        (unit.bayonetUntil > this.frame.tick || unit.chargeUntil > this.frame.tick); })) : new Set<number>();
    const accepted = super.dispatch(action, side);
    if (accepted && "ids" in action && ["order", "cancel", "withdraw", "formation", "charge", "bayonet"].includes(action.type))
      for (const id of action.ids) {
        const unit = this.unit(id);
        if (unit) {
          if (["order", "cancel", "withdraw", "charge", "bayonet"].includes(action.type)) unit.stance = null;
          if (["order", "cancel", "withdraw", "formation"].includes(action.type)) this.clearApproach(unit);
          if (activeCharges.has(id)) {
            unit.bayonetUntil = this.frame.tick;
            unit.bayonetTarget = null;
            unit.chargeUntil = this.frame.tick;
            unit.chargeTarget = null;
            this.emit("charge_cancel", unit);
          }
        }
      }
    return accepted;
  }

  protected override range(unit: Unit) {
    return (unit as UnitV5).chargeApproach ? [0, 3] : super.range(unit);
  }

  protected override advanceUnit(unit: Unit, goal: { x: number; y: number }, pace: number, occupied: readonly Unit[]) {
    const previous = unit.facing;
    const limit = mounted(unit.kind) ? .23 : (unit as UnitV5).formation === "column" ? .18 : .13;
    if (!this.stableMovement && !unit.routing && distance(unit, goal) < .025 && unit.orders[0]?.facing !== undefined) {
      unit.facing = turnToward(previous, unit.orders[0].facing, limit);
      return Math.abs(Math.atan2(Math.sin(unit.orders[0].facing - unit.facing),
        Math.cos(unit.orders[0].facing - unit.facing))) < .05;
    }
    const soldier = unit as UnitV5;
    const factionPace = soldier.faction === "britain" ? .95 : soldier.faction === "france" &&
      soldier.bayonetUntil > this.frame.tick ? 1.07 : 1;
    const reached = super.advanceUnit(unit, goal, pace * factionPace, occupied);
    if (!this.stableMovement && !unit.routing) {
      const delta = Math.atan2(Math.sin(unit.facing - previous), Math.cos(unit.facing - previous));
      if (Math.abs(delta) > limit) unit.facing = turnToward(previous, unit.facing, limit);
    }
    return reached;
  }

  protected override shot(source: Unit, enemies: readonly Unit[]) {
    if ((source as UnitV5).chargeApproach) return undefined;
    const shot = super.shot(source, enemies);
    if (shot) {
      const soldier = source as UnitV5;
      const ranged = source.ammo > 0;
      const faction = soldier.faction;
      const modifier = (faction === "britain" && ranged && source.lastMove < this.frame.tick ? 1.08 : 1) *
        (faction === "prussia" && ranged ? .95 : 1) * (soldier.special === "landwehr" ? .88 : 1);
      shot.demand = Math.max(1, Math.round(shot.demand * modifier));
    }
    if (shot && (source as UnitV5).bayonetUntil > this.frame.tick && (source as UnitV5).bayonetTarget === shot.target.id) {
      const energy = 0.7 + 0.3 * (source as UnitV5).energy / 100;
      const morale = 0.75 + 0.25 * Math.min(112, source.morale) / 112;
      shot.demand = Math.max(1, Math.round(shot.demand * energy * morale));
    }
    return shot;
  }

  protected override resolve(shots: readonly NonNullable<ReturnType<FieldV2["shot"]>>[]) {
    for (const shot of shots) {
      const target = shot.target as UnitV5;
      if (!target.entrenched) continue;
      const sector = engagementSector(target, shot.source);
      const protection = sector === "rear" ? 1 : sector === "flank" ? .92 :
        mounted(shot.source.kind) ? .68 : .8;
      shot.demand = Math.max(1, Math.round(shot.demand * protection *
        (shot.source.kind === "field" || shot.source.kind === "siege" ? 1.1 : 1)));
    }
    super.resolve(shots);
  }

  override step() {
    if (this.frame.phase !== "battle") return;
    const moraleBefore = this.frame.units.map(unit => unit.morale);
    const positionBefore = this.frame.units.map(unit => ({ x: unit.x, y: unit.y }));
    const { width, height } = dimensions(this.setup.size);
    for (const unit of this.frame.units as UnitV5[]) if (unit.stance === "skirmish" && active(unit)) {
      const enemy = this.frame.units.filter(other => other.side !== unit.side && active(other))
        .reduce<Unit | undefined>((best, other) => !best || distance(unit, other) < distance(unit, best) ? other : best, undefined);
      if (enemy && distance(unit, enemy) < 10) {
        const away = Math.atan2(unit.y - enemy.y, unit.x - enemy.x);
        const goal = { x: clamp(unit.x + Math.cos(away) * 7, 2, width - 2),
          y: clamp(unit.y + Math.sin(away) * 7, 2, height - 2) };
        if (!unit.orders.length || distance(unit.orders[0].point, goal) > 3) unit.orders = [{ point: goal }];
      }
    }
    for (const unit of this.frame.units as UnitV5[]) {
      if (!unit.chargeApproach) continue;
      const target = this.unit(unit.chargeApproachTarget!);
      if (!active(unit) || !target || !active(target) || this.frame.tick >= unit.chargeApproachUntil) {
        this.clearApproach(unit);
        continue;
      }
      const kind = unit.chargeApproach;
      if (kind === "cavalry" && distance(unit, target) <= 6 &&
          ["marsh", "woods"].includes(groundAt(this.ground, unit))) {
        this.clearApproach(unit, false);
        this.emit("charge_failed", unit, target);
        continue;
      }
      const ready = kind === "bayonet" ? distance(unit, target) <= 7 :
        distance(unit, target) <= 6 && !["marsh", "woods"].includes(groundAt(this.ground, unit));
      if (ready) {
        this.clearApproach(unit, false);
        const started = kind === "bayonet" ? super.commandBayonet(unit.side, [unit.id], target.id)
          : super.commandCharge(unit.side, [unit.id], target.id);
        if (!started) this.emit("charge_failed", unit, target);
      }
    }
    const activeBursts = (this.frame.units as UnitV5[]).filter(unit =>
      unit.bayonetUntil > this.frame.tick || unit.chargeUntil > this.frame.tick)
      .map(unit => ({ id: unit.id, bayonet: unit.bayonetUntil > this.frame.tick }));
    const eventStart = this.events.length;
    super.step();
    for (const burst of activeBursts) {
      const unit = this.unit(burst.id)!;
      const stillActive = burst.bayonet ? unit.bayonetUntil > this.frame.tick : unit.chargeUntil > this.frame.tick;
      const impact = this.events.slice(eventStart).some(event => event.unit === unit.id &&
        event.type === (burst.bayonet ? "bayonet_hit" : "charge_hit"));
      if (!stillActive && !impact && active(unit)) this.emit("charge_failed", unit);
    }
    // V4's local rout shock could raise morale below its 27-point floor.
    // Correct that only in this version, preserving historical V4 replays.
    for (const unit of this.frame.units as UnitV5[]) {
      if (unit.morale > moraleBefore[unit.id] && unit.morale === 27 && !unit.rallied)
        unit.morale = moraleBefore[unit.id];
      if (unit.chargeApproach && !active(unit)) this.clearApproach(unit);
      if ((unit.entrenched || unit.entrenchUntil > 0) && distance(unit, positionBefore[unit.id]) > .005) {
        unit.entrenched = false;
        unit.entrenchUntil = 0;
        this.emit("earthwork_abandoned", unit);
      } else if (!unit.entrenched && unit.entrenchUntil > 0 && this.frame.tick >= unit.entrenchUntil) {
        unit.entrenched = true;
        unit.entrenchUntil = 0;
        this.emit("earthwork_ready", unit);
      }
      if (unit.faction === "france" && unit.bayonetUntil > this.frame.tick)
        unit.energy = Math.max(0, Math.round((unit.energy - .15) * 1e6) / 1e6);
      if ((unit.stance === "hold" || unit.stance === "defend") && active(unit) && !unit.orders.length &&
          !this.frame.units.some(enemy => enemy.side !== unit.side && active(enemy) && distance(enemy, unit) < 14)) {
        const limit = unit.special ? specialRegiments[unit.special].morale : catalog[unit.kind].morale;
        unit.morale = Math.min(limit, Math.round((unit.morale + .05) * 1e6) / 1e6);
        unit.energy = Math.min(100, Math.round((unit.energy + .3) * 1e6) / 1e6);
      }
    }
  }

  protected override finishTick() {
    const mode = this.setup.mode ?? "classic";
    if (mode === "classic") return super.finishTick();
    const { frame } = this;
    const blue = frame.units.filter(unit => unit.side === "blue" && active(unit));
    const red = frame.units.filter(unit => unit.side === "red" && active(unit));
    if (mode === "multiple") {
      const center = centerOf(this.setup.size), { height } = dimensions(this.setup.size);
      const points = [-.22, 0, .22].map(offset => ({ x: center.x, y: center.y + height * offset }));
      frame.objectives = points.map(point => {
        const blueOn = blue.some(unit => distance(unit, point) < 8);
        const redOn = red.some(unit => distance(unit, point) < 8);
        return blueOn === redOn ? null : blueOn ? "blue" : "red";
      });
      for (const owner of frame.objectives) if (owner) frame.control[owner]++;
      const blueHeld = frame.objectives.filter(owner => owner === "blue").length;
      const redHeld = frame.objectives.filter(owner => owner === "red").length;
      frame.objective = blueHeld === redHeld ? null : blueHeld > redHeld ? "blue" : "red";
    } else frame.objective = null;
    if (!blue.length || !red.length) frame.result = {
      winner: blue.length ? "blue" : red.length ? "red" : null, reason: "Army broken",
    };
    else if (mode === "multiple" && (frame.control.blue >= holdSeconds(this.setup.size) * 2 / stepSeconds ||
        frame.control.red >= holdSeconds(this.setup.size) * 2 / stepSeconds)) {
      frame.result = { winner: frame.control.blue > frame.control.red ? "blue" : "red", reason: "Strategic points secured" };
    } else if (frame.tick >= battleLimitSeconds(this.setup.size) / stepSeconds) {
      const strength = blue.reduce((sum, unit) => sum + unit.alive, 0) - red.reduce((sum, unit) => sum + unit.alive, 0);
      const score = mode === "multiple" ? frame.control.blue - frame.control.red || strength : strength;
      frame.result = { winner: score > 0 ? "blue" : score < 0 ? "red" : null, reason: "Time limit" };
    }
    if (frame.result) { frame.phase = "result"; this.emit("result"); }
  }
}
