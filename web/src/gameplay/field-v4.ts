import { artillery, mounted } from "./catalog";
import { active, clamp, distance, heading, type Action, type Point, type Setup, type Unit } from "./field";
import { FieldV2 } from "./field-v2";
import { FieldV3 } from "./field-v3";
import { engagementSector, infantryFormation, turnToward, version4,
  type Engagement, type Formation, type UnitV4 } from "./rules-v4";

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const sectorRank: Record<Engagement, number> = { front: 0, flank: 1, rear: 2 };

/** Experimental successor. Historical FieldV3 methods and recordings remain untouched. */
export class FieldV4 extends FieldV3 {
  override readonly version: string = version4;

  constructor(setup: Setup, validator?: (setup: Setup) => boolean) {
    super(setup, validator);
    for (const unit of this.frame.units as UnitV4[]) Object.assign(unit, {
      formation: "line", pendingFormation: null, formationUntil: 0,
      bayonetUntil: 0, bayonetReady: 0, bayonetTarget: null,
      lastEngagement: null, lastEngagementTick: -100,
    });
  }

  override unit(id: number): UnitV4 | undefined { return super.unit(id) as UnitV4 | undefined; }

  commandFormation(side: "blue" | "red", ids: number[], formation: Formation): boolean {
    if (this.frame.phase !== "battle" || !["line", "column", "square"].includes(formation) ||
        !Array.isArray(ids) || !ids.length || ids.length > this.setup.size ||
        ids.some(id => !Number.isInteger(id)) || new Set(ids).size !== ids.length) return false;
    const units = ids.map(id => this.unit(id));
    if (units.some(unit => !unit || unit.side !== side || !active(unit) ||
        !infantryFormation(unit) || unit.pendingFormation || unit.formation === formation ||
        (formation === "square" && unit.bayonetUntil > this.frame.tick))) return false;
    const duration = formation === "square" || units.some(unit => unit!.formation === "square") ? 14 : 8;
    for (const unit of units as UnitV4[]) {
      unit.pendingFormation = formation;
      unit.formationUntil = this.frame.tick + duration;
      this.emit("formation", unit);
    }
    return true;
  }

  commandBayonet(side: "blue" | "red", ids: number[], targetId: number): boolean {
    if (this.frame.phase !== "battle" || !Array.isArray(ids) || !ids.length || ids.length > this.setup.size ||
        ids.some(id => !Number.isInteger(id)) || new Set(ids).size !== ids.length || !Number.isInteger(targetId)) return false;
    const units = ids.map(id => this.unit(id));
    const target = this.unit(targetId);
    if (!target || target.side === side || !active(target) || units.some(unit => !unit || unit.side !== side ||
        !active(unit) || !infantryFormation(unit) || unit.formation === "square" || unit.pendingFormation ||
        unit.energy < 45 || this.frame.tick < unit.bayonetReady || this.frame.tick < unit.bayonetUntil ||
        distance(unit, target) > 10)) return false;
    for (const unit of units as UnitV4[]) {
      unit.energy = round(unit.energy - 35);
      unit.bayonetUntil = this.frame.tick + 15;
      unit.bayonetReady = this.frame.tick + 90;
      unit.bayonetTarget = target.id;
      unit.orders = [{ point: { x: target.x, y: target.y }, target: target.id }];
      unit.activity = "charging";
      this.emit("bayonet", unit, target);
    }
    return true;
  }

  override dispatch(action: Action, side: "blue" | "red" = "blue"): boolean {
    if (action.type === "formation" || action.type === "bayonet") {
      const accepted = action.type === "formation"
        ? this.commandFormation(side, action.ids, action.formation)
        : this.commandBayonet(side, action.ids, action.target);
      if (accepted) this.actions.push({ tick: this.frame.tick, action: structuredClone(action) });
      return accepted;
    }
    const accepted = super.dispatch(action, side);
    if (accepted && (action.type === "order" || action.type === "cancel" || action.type === "withdraw"))
      for (const id of action.ids) {
        const unit = this.unit(id)!;
        unit.bayonetUntil = this.frame.tick;
        unit.bayonetTarget = null;
      }
    return accepted;
  }

  protected get stableMovement(): boolean { return false; }
  protected movementControlsFacing(_unit: Unit): boolean { return false; }

  protected override advanceUnit(unit: Unit, goal: Point, pace: number, occupied: readonly Unit[]) {
    const v4 = unit as UnitV4;
    const desired = heading(unit, goal);
    const previous = unit.facing;
    const angle = Math.abs(Math.atan2(Math.sin(desired - previous), Math.cos(desired - previous)));
    const turnLimit = mounted(unit.kind) ? 0.23 : v4.formation === "column" ? 0.18 : 0.13;
    if (!this.stableMovement && !unit.routing && angle > 0.35) {
      unit.facing = turnToward(previous, desired, turnLimit);
      return false;
    }
    if (!unit.routing && v4.formation === "square") return false;
    const formationPace = v4.pendingFormation ? 0.55 : v4.formation === "column" ? 1.28 : 1;
    const bayonetPace = v4.bayonetUntil > this.frame.tick ? 1.28 : 1;
    const reached = super.advanceUnit(unit, goal, pace * formationPace * bayonetPace, occupied);
    if (!this.stableMovement && distance(unit, goal) > 0.025) unit.facing = turnToward(previous, desired, turnLimit);
    return reached;
  }

  protected override range(unit: Unit) {
    const v4 = unit as UnitV4;
    return v4.bayonetUntil > this.frame.tick ? [0, 2.8] : super.range(unit);
  }

  protected override shot(source: Unit, enemies: readonly Unit[]) {
    const v4 = source as UnitV4;
    const preferred = v4.orders[0]?.target;
    const [minimum, maximum] = this.range(source);
    const inRange = enemies.filter(enemy => {
      const gap = distance(source, enemy);
      return gap >= minimum && gap <= maximum;
    });
    const aim = inRange.find(enemy => enemy.id === preferred) ??
      inRange.reduce<Unit | undefined>((best, enemy) => !best || distance(source, enemy) < distance(source, best) ? enemy : best, undefined);
    if (aim) {
      const bearing = heading(source, aim);
      const delta = Math.abs(Math.atan2(Math.sin(bearing - source.facing), Math.cos(bearing - source.facing)));
      if (delta > 0.5) {
        if (this.movementControlsFacing(source)) return;
        source.facing = turnToward(source.facing, bearing, artillery(source.kind) ? 0.08 : 0.16);
        return;
      }
    }
    if (v4.bayonetUntil > this.frame.tick) {
      const target = inRange.find(enemy => enemy.id === v4.bayonetTarget);
      if (!target || source.ready > this.frame.tick) return;
      const pikeFront = target.kind === "pike" && engagementSector(target, source) === "front";
      const strength = this.rules[source.kind].damage * (pikeFront ? 0.75 : 1.65);
      const demand = Math.max(1, Math.round(strength * Math.sqrt(source.alive / this.rules[source.kind].people) *
        (this.setup.size === 15 ? 0.66 : this.setup.size === 8 ? 0.72 : 0.76) / this.rules[target.kind].health));
      return { source, target, demand, fatality: 0.38, shock: pikeFront ? 0 : 5, cue: "clash" };
    }
    const shot = super.shot(source, enemies);
    if (!shot) return shot;
    const target = shot.target as UnitV4;
    const sector = this.attackSector(source, target);
    const legacyFlank = Math.cos(heading(target, source) - target.facing) < -0.25;
    const directional = sector === "rear" ? 1.35 : sector === "flank" ? 1.18 : 1;
    shot.demand = Math.max(1, Math.round(shot.demand / (legacyFlank ? 1.4 : 1) * directional *
      this.ownFireModifier(v4, target)));
    shot.shock += sector === "rear" ? 4 : sector === "flank" ? 2 : 0;
    return shot;
  }

  /**
   * Sector that sets directional damage for a shot; squares have no flank. Extension point only:
   * V4 and V5 behaviour is exactly the former inline expression.
   */
  protected attackSector(source: Unit, target: UnitV4): Engagement {
    return target.formation === "square" ? "front" : engagementSector(target, source);
  }

  /** Multiplier the firing formation applies to its own shot (former inline expression). */
  protected ownFireModifier(source: UnitV4, _target: Unit): number {
    return source.pendingFormation ? 0.7 : source.formation === "column" ? 0.78 : source.formation === "square" ? 0.55 : 1;
  }

  protected override resolve(shots: readonly NonNullable<ReturnType<FieldV2["shot"]>>[]) {
    const facings = new Map(shots.map(shot => [shot.source.id, shot.source.facing]));
    const ammunition = new Map<number, number>();
    for (const shot of shots) {
      const source = shot.source as UnitV4;
      const target = shot.target as UnitV4;
      const sector = target.formation === "square" ? "front" : engagementSector(target, source);
      if (sectorRank[sector] >= sectorRank[target.lastEngagement ?? "front"] || target.lastEngagementTick !== this.frame.tick) {
        target.lastEngagement = sector;
        target.lastEngagementTick = this.frame.tick;
      }
      const support = this.frame.units.filter(friend => friend !== target && friend.side === target.side && active(friend) && distance(friend, target) < 8).length;
      shot.shock = Math.max(0, shot.shock - Math.min(2, support));
      if (target.pendingFormation) shot.demand = Math.round(shot.demand * 1.18);
      else if (target.formation === "column") shot.demand = Math.round(shot.demand * 1.14);
      else if (target.formation === "square") shot.demand = Math.round(shot.demand *
        (artillery(source.kind) ? 1.25 : mounted(source.kind) ? 0.5 : 1.13));
      shot.demand = Math.max(1, shot.demand);
      if (source.bayonetUntil > this.frame.tick && source.bayonetTarget === target.id) {
        ammunition.set(source.id, source.ammo);
        source.bayonetUntil = this.frame.tick;
        source.bayonetTarget = null;
        this.emit("bayonet_hit", source, target);
      }
    }
    super.resolve(shots);
    for (const [id, facing] of facings) this.unit(id)!.facing = facing;
    for (const [id, ammo] of ammunition) this.unit(id)!.ammo = ammo;
  }

  override step() {
    if (this.frame.phase !== "battle") return;
    const routed = new Set(this.frame.units.filter(unit => unit.routing).map(unit => unit.id));
    const positions = this.frame.units.map(unit => ({ x: unit.x, y: unit.y }));
    super.step();
    const newRoutes = this.frame.units.filter(unit => unit.routing && !routed.has(unit.id));
    for (const unit of this.frame.units as UnitV4[]) {
      if (!unit.alive) continue;
      if (unit.pendingFormation && this.frame.tick >= unit.formationUntil) {
        unit.formation = unit.pendingFormation;
        unit.pendingFormation = null;
        this.emit("formation_ready", unit);
      }
      if (unit.routing) {
        unit.formation = "line";
        unit.pendingFormation = null;
        unit.bayonetTarget = null;
        unit.bayonetUntil = this.frame.tick;
      }
      if (unit.bayonetUntil > this.frame.tick) {
        if (distance(unit, positions[unit.id]) > 0.005) unit.energy = round(clamp(unit.energy - 0.45, 0, 100));
        unit.activity = "charging";
      } else if (unit.bayonetTarget !== null) unit.bayonetTarget = null;
      for (const friend of newRoutes) if (friend.side === unit.side && friend.id !== unit.id &&
          !unit.routing && distance(friend, unit) < 11) {
        unit.morale = round(Math.max(27, unit.morale - 3));
        break; // One bounded local shock per tick, never a route by itself.
      }
    }
  }
}
