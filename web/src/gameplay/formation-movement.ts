import { mounted } from "./catalog";
import { clamp, dimensions, distance, heading, type Order, type Point, type Setup, type Unit } from "./field";
import { turnToward } from "./rules-v4";
import type { UnitV5 } from "./rules-v5";
import type { groundAt } from "./terrain";

const arrivalRadius = .22;
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const angleBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
export const spacingBetween = (a: Unit, b: Unit) => a.side === b.side ? 2.35 : 2.52;

type Course = { order: Order | undefined; tick: number; speed: number; waypoint?: Point; plannedAt?: number };

function segmentGap(from: Point, to: Point, obstacle: Point) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const squared = dx * dx + dy * dy;
  if (!squared) return distance(from, obstacle);
  const part = clamp(((obstacle.x - from.x) * dx + (obstacle.y - from.y) * dy) / squared, 0, 1);
  return Math.hypot(from.x + part * dx - obstacle.x, from.y + part * dy - obstacle.y);
}

export class FormationMovement {
  private readonly courses = new WeakMap<Unit, Course>();
  private readonly engagements = new WeakMap<Unit, { target: Unit; lastInRange: number }>();

  controlsFacing(unit: Unit, tick: number) { return this.courses.get(unit)?.tick === tick; }

  pursue(unit: UnitV5, target: Unit, gap: number, reach: number, tick: number) {
    if (unit.chargeApproach || unit.chargeUntil > tick || unit.bayonetUntil > tick) return gap > reach;
    if (gap <= reach) {
      this.engagements.set(unit, { target, lastInRange: tick });
      return false;
    }
    const previous = this.engagements.get(unit);
    return previous?.target !== target || tick - previous.lastInRange > 4 || gap > reach + Math.min(.36, reach * .09);
  }

  step(unit: UnitV5, goal: Point, stride: number, bodies: readonly Unit[], terrain: ReturnType<typeof groundAt>,
    size: Setup["size"], tick: number) {
    const order = unit.routing ? undefined : unit.orders[0];
    const previous = this.courses.get(unit);
    const state = previous?.order === order && previous?.tick === tick - 1 ? previous : undefined;
    const course: Course = state ?? { order, tick, speed: 0 };
    course.tick = tick;
    this.courses.set(unit, course);
    const turn = mounted(unit.kind) ? .23 : unit.formation === "column" ? .18 : .13;
    const gap = distance(unit, goal);
    const positional = !unit.routing && order?.target === undefined;
    const near = bodies.filter(other => other !== unit && distance(unit, other) < 8);
    const goalOccupied = positional && gap < 2.9 && near.some(other =>
      tick - other.lastMove > 2 && distance(other, goal) < spacingBetween(unit, other));
    if (positional && (gap <= arrivalRadius || goalOccupied)) {
      if (order?.facing !== undefined) unit.facing = turnToward(unit.facing, order.facing, turn);
      return order?.facing === undefined || angleBetween(unit.facing, order.facing) < .05;
    }
    if (course.waypoint && distance(unit, course.waypoint) < .44) course.waypoint = undefined;
    const { width, height } = dimensions(size);
    const point = (x: number, y: number) => ({ x: round(clamp(x, 2, width - 2)), y: round(clamp(y, 2, height - 2)) });
    const pathTo = (destination: Point, ignored?: number) => near.find(other => {
      if (other.id === ignored) return false;
      const separation = spacingBetween(unit, other);
      const start = distance(unit, other);
      const bottom = Math.min(separation, start);
      return segmentGap(unit, destination, other) < bottom - .000002 ||
        (start < separation && distance(destination, other) < start - .000002);
    });
    if (!course.waypoint && (course.plannedAt === undefined || tick - course.plannedAt >= 5)) {
      const toward = heading(unit, goal);
      const lookAhead = Math.min(gap, 4.6);
      const blocker = pathTo(point(unit.x + Math.cos(toward) * lookAhead, unit.y + Math.sin(toward) * lookAhead), order?.target);
      if (blocker) {
        course.plannedAt = tick;
        for (const width of [3.2, 4.5, 5.8]) {
          const sign = unit.side === "blue" ? 1 : -1;
          for (const side of [sign, -sign]) {
            const candidate = point(blocker.x + Math.cos(toward) * 1.1 - Math.sin(toward) * width * side,
              blocker.y + Math.sin(toward) * 1.1 + Math.cos(toward) * width * side);
            if (distance(unit, candidate) < .4 || pathTo(candidate)) continue;
            course.waypoint = candidate;
            break;
          }
          if (course.waypoint) break;
        }
      }
    }
    const destination = course.waypoint ?? goal;
    const desired = heading(unit, destination);
    if (!unit.routing) {
      unit.facing = turnToward(unit.facing, desired, turn);
      if (angleBetween(unit.facing, desired) > .35) {
        course.speed = 0;
        return false;
      }
    }

    const bursting = unit.chargeUntil > tick || unit.bayonetUntil > tick || unit.routing;
    course.speed = bursting ? 1 : Math.min(1, course.speed + .34);
    const braking = positional && !course.waypoint ? clamp(gap / 1.4, .38, 1) : 1;
    const target = near.find(other => other.id === order?.target);
    const toContact = target && !course.waypoint && distance(goal, target) < 1
      ? Math.max(0, distance(unit, target) - spacingBetween(unit, target) - .002) : Infinity;
    const travel = Math.min(distance(unit, destination), stride * course.speed * braking, toContact);
    const next = point(unit.x + Math.cos(desired) * travel, unit.y + Math.sin(desired) * travel);
    if (pathTo(next)) {
      // Keep the chosen side through brief traffic. Replan if the passage remains blocked.
      if (course.waypoint && course.plannedAt !== undefined && tick - course.plannedAt > 18) course.waypoint = undefined;
      course.speed = 0;
      return false;
    }
    const moved = distance(unit, next);
    if (moved < .005) return false;
    if (unit.routing) unit.facing = desired;
    Object.assign(unit, next);
    unit.lastMove = tick;
    if (mounted(unit.kind) && !unit.routing && terrain !== "marsh" && terrain !== "woods")
      unit.momentum = round(Math.min(7, unit.momentum + moved));
    return false;
  }
}
