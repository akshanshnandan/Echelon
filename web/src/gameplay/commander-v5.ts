import { artillery } from "./catalog";
import { active, centerOf, dimensions, distance, type Side } from "./field";
import type { FieldV5 } from "./field-v5";
import { commandV4 } from "./commander-v4";
import type { TacticalDoctrine } from "./rules-v4";
import { groundAt } from "./terrain";

/** Mode-specific objectives; tactical decisions remain in the V4 commander. */
export function commandV5(field: FieldV5, side: Side, doctrineChoice?: TacticalDoctrine) {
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
