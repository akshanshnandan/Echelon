import { artillery, mounted } from "./catalog";
import { active, centerOf, clamp, dimensions, distance, type Side, type Unit } from "./field";
import type { FieldV4 } from "./field-v4";
import { engagementSector, infantryFormation, type TacticalDoctrine, type UnitV4 } from "./rules-v4";

/** Objective-led experimental commander. Reconsiders orders every six simulation seconds. */
export function commandV4(field: FieldV4, side: Side, doctrineChoice?: TacticalDoctrine) {
  const { frame, setup } = field;
  if (frame.tick % 30 || frame.phase !== "battle") return;
  const center = centerOf(setup.size);
  const { width, height } = dimensions(setup.size);
  const direction = side === "blue" ? 1 : -1;
  const doctrine: TacticalDoctrine = doctrineChoice ?? setup.doctrine ?? "balanced";
  const army = frame.units.filter(unit => unit.side === side && active(unit)) as UnitV4[];
  const enemies = frame.units.filter(unit => unit.side !== side && active(unit));
  const guns = army.filter(unit => artillery(unit.kind) && unit.ammo > 0);
  const guard = guns.length ? army.find(unit => unit.kind === "pike") ?? army.find(unit => infantryFormation(unit)) : undefined;
  const reach = doctrine === "aggressive" ? 24 : doctrine === "defensive" ? 12 : 17;
  const push = doctrine === "aggressive" ? 5 : doctrine === "defensive" ? -4 : 0;

  for (const unit of army) {
    if (unit.chargeUntil > frame.tick || unit.bayonetUntil > frame.tick || unit.withdrawalActive) continue;
    const nearest = enemies.reduce<Unit | undefined>((best, enemy) => !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, undefined);
    const danger = nearest ? distance(unit, nearest) : Infinity;
    const nearCenter = (enemy: Unit) => distance(enemy, center) < reach;
    const objectiveThreats = enemies.filter(enemy => nearCenter(enemy) ||
      (unit === guard && guns.some(gun => distance(enemy, gun) < 12)));

    if (infantryFormation(unit)) {
      const desired = nearest && mounted(nearest.kind) && danger < 9 ? "square"
        : danger > 18 && distance(unit, center) > 16 ? "column" : "line";
      if (!unit.pendingFormation && unit.formation !== desired) field.commandFormation(side, [unit.id], desired);
    }
    if (artillery(unit.kind)) {
      if (danger < 8 && !unit.withdrawalActive) {
        field.commandWithdrawal(side, [unit.id], { x: clamp(unit.x - direction * 8, 2, width - 2), y: unit.y });
        continue;
      }
      const gunPoint = { x: center.x - direction * 16, y: clamp(center.y + (unit.id % 3 - 1) * 8, 2, height - 2) };
      if (danger > 10 && distance(unit, gunPoint) > 4 && (!unit.orders.length || distance(unit.orders[0].point, gunPoint) > 4))
        unit.orders = [{ point: gunPoint, facing: direction > 0 ? 0 : Math.PI }];
      continue;
    }

    if (unit === guard && guns.length) {
      const gun = guns.reduce((best, candidate) => distance(unit, candidate) < distance(unit, best) ? candidate : best);
      const threat = enemies.find(enemy => distance(enemy, gun) < 12);
      const screen = { x: clamp(gun.x + direction * 5, 2, width - 2), y: gun.y };
      if (threat && distance(unit, threat) < 8) unit.orders = [{ point: screen, target: threat.id }];
      else if (distance(unit, screen) > 3 && (!unit.orders.length || distance(unit.orders[0].point, screen) > 3))
        unit.orders = [{ point: screen, facing: direction > 0 ? 0 : Math.PI }];
      continue;
    }

    const target = objectiveThreats.reduce<Unit | undefined>((best, enemy) => {
      const score = (candidate: Unit) => distance(unit, candidate) + distance(candidate, center) * 0.35
        - (artillery(candidate.kind) && mounted(unit.kind) ? 7 : 0)
        - (engagementSector(candidate, unit) !== "front" && mounted(unit.kind) ? 3 : 0);
      return !best || score(enemy) < score(best) ? enemy : best;
    }, undefined);
    if (infantryFormation(unit) && target && unit.formation !== "square" && !unit.pendingFormation &&
        danger <= (doctrine === "aggressive" ? 9 : doctrine === "balanced" ? 6 : 4) &&
        (doctrine === "aggressive" || target.morale < 65 || artillery(target.kind)) &&
        field.commandBayonet(side, [unit.id], target.id)) continue;
    if (mounted(unit.kind) && target && danger > 3 && danger < 10 &&
        target.kind !== "pike" && field.commandCharge(side, [unit.id], target.id)) continue;

    const index = side === "blue" ? unit.id : unit.id - setup.blue.length;
    const lane = clamp(center.y + (index % 5 - 2) * 3.4, 3, height - 3);
    const goal = { x: clamp(center.x + direction * push, 3, width - 3), y: lane };
    const existing = unit.orders[0];
    const validTarget = existing?.target !== undefined && enemies.some(enemy => enemy.id === existing.target && nearCenter(enemy));
    if (validTarget && frame.tick % 90 !== 0) continue;
    if (mounted(unit.kind) && target && distance(unit, center) < 27) {
      const sideAngle = target.facing + (index % 2 ? Math.PI / 2 : -Math.PI / 2);
      const flank = { x: clamp(target.x + Math.cos(sideAngle) * 5, 2, width - 2),
        y: clamp(target.y + Math.sin(sideAngle) * 5, 2, height - 2) };
      if (!existing || distance(existing.point, flank) > 5 || frame.tick % 90 === 0)
        unit.orders = [{ point: flank }, { point: { x: target.x, y: target.y }, target: target.id }];
    } else if (!existing || distance(existing.point, goal) > 5 || (existing.target !== undefined && !validTarget)) {
      unit.orders = [{ point: goal, target: target && distance(unit, target) < 9 ? target.id : undefined,
        facing: direction > 0 ? 0 : Math.PI }];
    }
  }
}
