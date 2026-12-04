import { artillery, mounted } from "./catalog";
import { active, clamp, dimensions, distance, Field, heading, stepSeconds, type Point, type Setup, type Unit } from "./field";
import { rulesV2 } from "./rules-v2";
import { validSetupV3 } from "./rules-v3";
import { groundAt, maps, patches } from "./terrain";

const round = (value: number) => Math.round(value * 1e6) / 1e6;
const minimumGap = 2.35;
const bypassAngles = [0, 0.55, -0.55, 1.05, -1.05, 1.55, -1.55];
type Shot = { source: Unit; target: Unit; demand: number; fatality: number; shock: number; cue: string };

export class FieldV2 extends Field {
  override get rules() { return rulesV2; }
  protected override get spacing() { return minimumGap; }
  protected override get slotSpacing() { return minimumGap; }
  readonly ground;

  constructor(setup: Setup, flexible = false, validator?: (setup: Setup) => boolean) {
    if (setup.map !== undefined && !Object.hasOwn(maps, setup.map)) throw new Error("Unknown battlefield");
    super(setup, validator ?? (flexible ? validSetupV3 : undefined), flexible);
    this.ground = patches(setup.size, setup.map ?? "crossroads");
  }

  protected advanceUnit(unit: Unit, goal: Point, pace: number, occupied: readonly Unit[]) {
    const gap = distance(unit, goal);
    if (gap < 0.025) return true;
    const terrain = groundAt(this.ground, unit);
    if (terrain === "marsh" || terrain === "woods") unit.momentum = 0;
    const footing = terrain === "road" ? 1.15 : terrain === "marsh" ? 0.56 : terrain === "woods" ? (mounted(unit.kind) ? 0.64 : 0.83) : 1;
    const stride = Math.min(gap, pace * stepSeconds * footing);
    return this.steerUnit(unit, goal, stride, occupied, terrain);
  }

  protected steerUnit(unit: Unit, goal: Point, stride: number, occupied: readonly Unit[],
    terrain: ReturnType<typeof groundAt>) {
    const gap = distance(unit, goal);
    const bearing = heading(unit, goal);
    const { width, height } = dimensions(this.setup.size);
    const neighbors = occupied.filter(other => other !== unit && distance(unit, other) < minimumGap + stride + 0.01);
    if (gap < minimumGap + 0.25 && neighbors.some(other => this.frame.tick - other.lastMove > 2 && distance(other, goal) < minimumGap)) return true;
    for (const offset of bypassAngles) {
      const angle = bearing + offset * (unit.side === "blue" ? 1 : -1);
      const point = {
        x: round(clamp(unit.x + Math.cos(angle) * stride, 2, width - 2)),
        y: round(clamp(unit.y + Math.sin(angle) * stride, 2, height - 2)),
      };
      const moved = distance(unit, point);
      if (moved < 0.005 || neighbors.some(other => distance(point, other) < minimumGap - 0.000002)) continue;
      unit.facing = heading(unit, point);
      Object.assign(unit, point);
      unit.lastMove = this.frame.tick;
      if (mounted(unit.kind) && !unit.routing && terrain !== "marsh" && terrain !== "woods")
        unit.momentum = round(Math.min(7, unit.momentum + moved));
      return distance(unit, goal) < 0.025;
    }
    return gap < minimumGap + 0.25 && neighbors.some(other => distance(other, goal) < minimumGap);
  }

  protected range(unit: Unit) {
    const spec = this.rules[unit.kind];
    return [unit.ammo && artillery(unit.kind) ? (unit.kind === "siege" ? 9 : 6) : 0, unit.ammo || !spec.ammo ? spec.range : 2.8];
  }

  protected pursue(_unit: Unit, _target: Unit, gap: number, maximum: number) {
    return gap > maximum;
  }

  protected shot(source: Unit, enemies: readonly Unit[]): Shot | undefined {
    const spec = this.rules[source.kind];
    const [min, max] = this.range(source);
    const tick = this.frame.tick;
    const ranged = source.ammo > 0;
    const footing = groundAt(this.ground, source);
    if (source.ready > tick || (ranged && artillery(source.kind) &&
      (footing === "woods" || tick - source.lastMove < (source.kind === "siege" ? 10 : 6)))) return;
    const preferred = source.orders[0]?.target;
    let target: Unit | undefined;
    let best = Infinity;
    for (const enemy of enemies) {
      const gap = distance(source, enemy);
      if (gap < min || gap > max) continue;
      const score = enemy.id === preferred ? -1 : gap;
      if (score < best) { target = enemy; best = score; }
    }
    if (!target) return;
    const flank = Math.cos(heading(target, source) - target.facing) < -0.25;
    const pikeFront = target.kind === "pike" && !flank;
    const charge = mounted(source.kind) && source.momentum >= 3.2 && (footing === "open" || footing === "road");
    const shock = charge && !pikeFront ? 1.65 : 1;
    const counter = source.kind === "pike" && mounted(target.kind) ? 1.9 : mounted(source.kind) && pikeFront ? 0.46 : 1;
    const cover = ranged && groundAt(this.ground, target) === "woods" ? 0.72 : 1;
    const moving = ranged && (source.kind === "line" || source.kind === "elite") && source.lastMove === tick ? 0.74 : 1;
    const strength = ranged || !spec.ammo ? spec.damage : 5;
    const pace = this.setup.size === 15 ? 0.66 : this.setup.size === 8 ? 0.72 : 0.76;
    const demand = Math.max(1, Math.round(strength * Math.sqrt(source.alive / spec.people) *
      pace * counter * shock * cover * moving * (flank ? 1.4 : 1) / this.rules[target.kind].health));
    return { source, target, demand, fatality: ranged && artillery(source.kind) ? 0.55 : 0.38,
      shock: shock > 1 ? 7 : 0, cue: ranged || (!spec.ammo && (!mounted(source.kind) || charge)) ? spec.audio : "clash" };
  }

  protected resolve(shots: readonly Shot[]) {
    const incoming = new Map<Unit, Shot[]>();
    for (const shot of shots) {
      const { source, target } = shot;
      source.ready = this.frame.tick + Math.ceil(this.rules[source.kind].cooldown / stepSeconds);
      source.facing = heading(source, target);
      source.ammo = Math.max(0, source.ammo - 1);
      source.momentum = 0;
      const group = incoming.get(target);
      if (group) group.push(shot);
      else incoming.set(target, [shot]);
    }
    for (const [target, group] of incoming) {
      const demand = group.reduce((sum, shot) => sum + shot.demand, 0);
      const capacity = Math.min(demand, target.alive);
      // Largest remainder apportions overkill without awarding it all to the first shot.
      const shares = group.map(shot => {
        const numerator = shot.demand * capacity;
        return { shot, losses: Math.floor(numerator / demand), remainder: numerator % demand };
      });
      const pivot = this.frame.tick % this.frame.units.length;
      const rank = (shot: Shot) => (shot.source.id - pivot + this.frame.units.length) % this.frame.units.length;
      const extras = capacity - shares.reduce((sum, share) => sum + share.losses, 0);
      shares.sort((a, b) => b.remainder - a.remainder || rank(a.shot) - rank(b.shot));
      const previous = target.morale;
      for (const [index, { shot, losses }] of shares.entries()) {
        const actual = losses + Number(index < extras);
        const killed = Math.ceil(actual * shot.fatality);
        const wounded = actual - killed;
        target.killed += killed;
        target.wounded += wounded;
        shot.source.inflictedKilled += killed;
        shot.source.inflictedWounded += wounded;
        if (actual) target.morale -= 2 + actual * 78 / this.rules[target.kind].people + shot.shock;
        this.emit(shot.cue, shot.source, target, { killed, wounded });
      }
      target.alive -= capacity;
      target.morale = round(Math.max(0, target.morale));
      if (!target.alive) this.emit("destroyed", target);
      else if (target.morale <= 24) {
        target.routing = true;
        target.routed++;
        target.momentum = 0;
        target.orders = [];
        this.emit("route", target);
      } else if (previous > 40 && target.morale <= 40) this.emit("wavering", target);
    }
  }

  override step() {
    if (this.frame.phase !== "battle") return;
    const { units } = this.frame;
    const tick = ++this.frame.tick;
    const bodies = units.filter(unit => unit.alive > 0);
    const sides = { blue: bodies.filter(unit => unit.side === "blue" && active(unit)), red: bodies.filter(unit => unit.side === "red" && active(unit)) };
    const start = bodies.map(unit => ({ x: unit.x, y: unit.y }));
    const phase = (tick - 1) % Math.max(1, bodies.length);
    const turn = [...bodies.slice(phase), ...bodies.slice(0, phase)];
    for (const unit of turn) {
      const pace = this.rules[unit.kind].speed;
      unit.momentum = round(Math.max(0, unit.momentum - 0.13));
      if (unit.routing) {
        this.advanceUnit(unit, { x: unit.side === "blue" ? 2 : dimensions(this.setup.size).width - 2, y: unit.y }, pace * 1.35, bodies);
        continue;
      }
      const order = unit.orders[0];
      if (!order) continue;
      const target = order.target === undefined ? undefined : bodies.find(other => other.id === order.target && active(other));
      if (!target && order.target !== undefined) { unit.orders.shift(); continue; }
      if (!target) {
        if (this.advanceUnit(unit, order.point, order.pace ?? pace, bodies)) {
          unit.facing = order.facing ?? unit.facing;
          unit.orders.shift();
        }
        continue;
      }
      const origin = start[bodies.indexOf(target)];
      const [min, max] = this.range(unit);
      const gap = distance(unit, origin);
      if (this.pursue(unit, target, gap, max)) this.advanceUnit(unit, origin, pace, bodies);
      else if (gap < min || (min > 0 && groundAt(this.ground, unit) === "woods")) {
        const angle = heading(origin, unit);
        this.advanceUnit(unit, { x: unit.x + 4 * Math.cos(angle), y: unit.y + 4 * Math.sin(angle) }, pace, bodies);
      }
    }
    const shots = bodies.filter(active).flatMap(source => {
      const shot = this.shot(source, sides[source.side === "blue" ? "red" : "blue"]);
      return shot ? [shot] : [];
    });
    this.resolve(shots);
    this.finishTick();
    if (this.frame.result?.reason === "Crossroads secured" && this.setup.map === "orchard") this.frame.result.reason = "Orchard Vale secured";
  }
}
