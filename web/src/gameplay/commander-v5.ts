import { artillery, mounted } from "./catalog";
import { active, centerOf, clamp, dimensions, distance, type Point, type Setup, type Side } from "./field";
import type { FieldV5 } from "./field-v5";
import { commandV4 } from "./commander-v4";
import { infantryFormation, type TacticalDoctrine } from "./rules-v4";
import { coordinatedCommander, rallyCommander, type UnitV5 } from "./rules-v5";
import { groundAt } from "./terrain";

/** Archived policy for v5 recordings and challenges without a commander revision. */
function legacyCommand(field: FieldV5, side: Side, doctrineChoice?: TacticalDoctrine) {
  commandV4(field, side, doctrineChoice);
  if (field.frame.tick % 30 || field.frame.phase !== "battle") return;
  const doctrine = doctrineChoice ?? field.setup.doctrine ?? "balanced";
  const { height: fieldHeight, width: fieldWidth } = dimensions(field.setup.size);
  for (const gun of field.frame.units.filter(unit => unit.side === side && active(unit) && artillery(unit.kind))) {
    const goal = gun.orders[0]?.point;
    if (goal && groundAt(field.ground, goal) === "woods") {
      const options = [-10, 10, -18, 18].map(offset => ({ x: goal.x, y: Math.max(2, Math.min(fieldHeight - 2, goal.y + offset)) }));
      const open = options.find(point => groundAt(field.ground, point) !== "woods");
      if (open) gun.orders = [{ point: open }];
    }
  }
  if (doctrine === "defensive" && (field.frame.defenseBudget?.[side] ?? 0) > 0) {
    const guard = field.frame.units.find(unit => unit.side === side && active(unit) &&
      (unit.kind === "field" || unit.kind === "pike" || unit.kind === "line") && !unit.orders.length &&
      Math.abs(unit.x - fieldWidth / 2) < fieldWidth * .28);
    if (guard) field.commandEarthworks(side, [guard.id]);
  }
  if (!field.setup.mode || field.setup.mode === "classic") return;
  const units = field.frame.units.filter(unit => unit.side === side && active(unit) && !artillery(unit.kind));
  const enemies = field.frame.units.filter(unit => unit.side !== side && active(unit));
  const center = centerOf(field.setup.size), { height } = dimensions(field.setup.size);
  for (const [index, unit] of units.entries()) {
    const soldier = field.unit(unit.id)!;
    if (soldier.chargeApproach || soldier.bayonetUntil > field.frame.tick || soldier.chargeUntil > field.frame.tick || soldier.withdrawalActive) continue;
    const nearest = enemies.reduce<typeof unit | undefined>((best, enemy) =>
      !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, undefined);
    if (field.setup.mode === "elimination" && nearest) {
      if (distance(unit, nearest) > 4 && (soldier.orders[0]?.target !== nearest.id ||
          distance(soldier.orders[0]?.point ?? soldier, nearest) > 5))
        soldier.orders = [{ point: { x: nearest.x, y: nearest.y }, target: nearest.id }];
      continue;
    }
    const lane = index % 3;
    const goal = { x: center.x, y: center.y + height * (lane - 1) * .22 };
    const defended = enemies.some(enemy => distance(enemy, goal) < 10);
    if (!defended && distance(unit, goal) > 5 && distance(soldier.orders[0]?.point ?? soldier, goal) > 4)
      soldier.orders = [{ point: goal }];
  }
}

/**
 * coordinated-v2 only: rally every routed regiment of `side` that has not rallied yet and is clear of the enemy.
 * The safety rule is the same as a player's rally. Once rallied, a regiment has no orders, so the coordinated
 * logic below sends it back to its place in the line (regroup).
 */
function rallyRouted(field: FieldV5, side: Side) {
  const routed = field.frame.units.filter(unit => unit.side === side && unit.alive > 0 && unit.routing && !unit.rallied);
  if (routed.length) field.commandRally(side, routed.map(unit => unit.id));
}

/**
 * Scripted commander for v5/v6 fields. `revision` defaults to the recorded `setup.commander`, which is what
 * recordings and replays use. Analysis code may pass a revision per side to compare revisions head to head.
 */
export function commandV5(field: FieldV5, side: Side, doctrineChoice?: TacticalDoctrine,
  revision: Setup["commander"] = field.setup.commander) {
  if (revision !== coordinatedCommander && revision !== rallyCommander) return legacyCommand(field, side, doctrineChoice);
  const { frame, setup } = field;
  if (frame.phase !== "battle" || frame.tick % 10) return;
  if (revision === rallyCommander) rallyRouted(field, side);
  const doctrine = doctrineChoice ?? setup.doctrine ?? "balanced";
  const direction = side === "blue" ? 1 : -1;
  const facing = side === "blue" ? 0 : Math.PI;
  const center = centerOf(setup.size);
  const { width, height } = dimensions(setup.size);
  const bounds = (x: number, y: number) => ({ x: clamp(x, 3, width - 3), y: clamp(y, 3, height - 3) });
  const army = (frame.units as UnitV5[]).filter(unit => unit.side === side);
  const enemies = (frame.units as UnitV5[]).filter(unit => unit.side !== side && active(unit));
  const infantry = army.filter(unit => !mounted(unit.kind) && !artillery(unit.kind));
  const cavalry = army.filter(unit => mounted(unit.kind));
  const guns = army.filter(unit => artillery(unit.kind));
  const nearest = (point: Point, units: UnitV5[]) => units.reduce<UnitV5 | undefined>((best, unit) =>
    !best || distance(point, unit) < distance(point, best) ? unit : best, undefined);
  const openGunPosition = (point: Point) => [0, -4, 4, -8, 8, -12, 12]
    .map(offset => bounds(point.x, point.y + offset))
    .find(candidate => !["woods", "marsh"].includes(groundAt(field.ground, candidate))) ?? point;
  const push = doctrine === "aggressive" ? 2 : doctrine === "defensive" ? -4 : -1;
  const pace = Math.min(...infantry.map(unit => field.rules[unit.kind].speed)) * .92;

  function move(unit: UnitV5, goal: Point, speed?: number) {
    // A settled unit can fire or countercharge. A valid march stays intact until arrival.
    if (unit.orders.length || distance(unit, goal) <= 3.2) return;
    unit.orders = [{ point: goal, pace: speed, facing }];
    field.emit("order", unit);
  }

  for (const unit of army) {
    if (!active(unit) || unit.chargeApproach || unit.chargeUntil > frame.tick ||
        unit.bayonetUntil > frame.tick || unit.withdrawalActive || unit.entrenched || unit.entrenchUntil > frame.tick) continue;
    const enemy = nearest(unit, enemies);
    const danger = enemy ? distance(unit, enemy) : Infinity;
    if (guns.includes(unit)) {
      const slot = guns.indexOf(unit) - (guns.length - 1) / 2;
      const goal = openGunPosition(bounds(center.x - direction * 17, center.y + slot * 9));
      if (danger < 7 && !unit.orders.length && enemy && distance(enemy, goal) < 10) {
        field.commandWithdrawal(side, [unit.id], bounds(unit.x - direction * 7, unit.y + slot * 2));
      } else if (danger > 12) move(unit, goal);
      continue;
    }

    const isMounted = mounted(unit.kind);
    const index = isMounted ? cavalry.indexOf(unit) : infantry.indexOf(unit);
    const count = isMounted ? cavalry.length : infantry.length;
    const lane = setup.mode === "multiple" ? ((index % 3) - 1) * height * .22 : 0;
    const rank = setup.mode === "multiple" ? Math.floor(index / 3) - (Math.ceil(count / 3) - 1) / 2 : index - (count - 1) / 2;
    const offset = isMounted ? (index % 2 ? 1 : -1) * (8 + Math.floor(index / 2) * 3.4) : rank * 3.5;
    const goal = bounds(center.x + direction * (push - (isMounted ? 2 : unit.kind === "archer" ? 4 : 0)),
      center.y + lane + (setup.mode === "multiple" && isMounted ? offset * .5 : offset));
    const horse = infantryFormation(unit) ? nearest(unit, enemies.filter(other => mounted(other.kind))) : undefined;
    if (infantryFormation(unit) && !unit.pendingFormation) {
      const horseGap = horse ? distance(unit, horse) : Infinity;
      if (horseGap < 7 && unit.formation !== "square") field.commandFormation(side, [unit.id], "square");
      else if ((unit.formation === "square" && horseGap > 11) || (unit.formation === "column" && (danger < 15 || distance(unit, goal) < 8)))
        field.commandFormation(side, [unit.id], "line");
      else if (unit.formation === "line" && danger > 22 && distance(unit, goal) > 17)
        field.commandFormation(side, [unit.id], "column");
    }

    const existing = unit.orders[0];
    const target = existing?.target === undefined ? undefined : field.unit(existing.target);
    if (target && active(target) && (setup.mode === "elimination" || distance(target, goal) < 19)) continue;
    if (existing?.target !== undefined) unit.orders.shift();
    const local = enemies.filter(other => setup.mode === "elimination" || distance(other, goal) < 16);
    const opponent = nearest(unit, local);
    const gap = opponent ? distance(unit, opponent) : Infinity;
    if (opponent && isMounted && opponent.kind !== "pike" && opponent.formation !== "square" &&
        gap > 3 && gap < 17 && !["woods", "marsh"].includes(groundAt(field.ground, unit)) &&
        field.commandCharge(side, [unit.id], opponent.id)) continue;
    if (opponent && infantryFormation(unit) && unit.formation === "line" && !unit.pendingFormation &&
        gap < (doctrine === "aggressive" ? 11 : 7) && (doctrine === "aggressive" || opponent.morale < 65) &&
        field.commandBayonet(side, [unit.id], opponent.id)) continue;

    if (setup.mode === "elimination" && !unit.orders.length && distance(unit, goal) < 4 && enemy) {
      unit.orders = [{ point: { x: enemy.x, y: enemy.y }, target: enemy.id }];
      field.emit("order", unit, enemy);
    } else if (doctrine === "defensive" && !unit.orders.length && distance(unit, goal) < 4 && danger >= 5 &&
        (unit.kind === "pike" || unit.kind === "line")) {
      field.commandEarthworks(side, [unit.id]);
    } else if (danger > 5 && !(unit.formation === "square" && danger < 11)) {
      move(unit, goal, isMounted ? undefined : pace);
    }
  }
}
