import { artillery, mounted } from "./catalog";
import { active, centerOf, distance, type Side, type Unit } from "./field";
import type { FieldV2 } from "./field-v2";
import { groundAt } from "./terrain";
import type { UnitV3 } from "./rules-v3";

export const doctrine = {
  Cadet: "Advances in a visible line and holds its ground. Uses the same combat rules as you.",
  Officer: "Screens guns, pursues nearby threats, and sends cavalry around the line.",
  Veteran: "Reassesses faster and concentrates fire on exposed or wavering formations.",
};

export function commandV2(field: FieldV2, side: Side) {
  const { frame, setup } = field;
  const cadet = setup.difficulty === "Cadet";
  const veteran = setup.difficulty === "Veteran";
  if (frame.tick % (cadet ? 35 : veteran ? 12 : 20)) return;
  const center = centerOf(setup.size);
  const direction = side === "blue" ? 1 : -1;
  const army = frame.units.filter(unit => unit.side === side && active(unit));
  const enemy = frame.units.filter(unit => unit.side !== side && active(unit));
  const assignments = new Map<number, number>();
  for (const unit of army) {
    if ((unit as UnitV3).chargeUntil > frame.tick || (unit as UnitV3).withdrawalActive) continue;
    const index = unit.side === "blue" ? unit.id : unit.id - setup.blue.length;
    const mountedWing = mounted(unit.kind) && !cadet;
    const lane = mountedWing ? (index % 2 ? -1 : 1) * (12 + Math.floor(index / 2) * 3)
      : (index % 5 - (Math.min(5, setup.size) - 1) / 2) * 4;
    const depth = Math.floor(index / 5) * 4;
    const gun = artillery(unit.kind) && unit.ammo > 0;
    const holds = { x: center.x - direction * (gun ? 16 + depth : cadet ? 5 + depth : depth), y: center.y + lane };
    if (gun && groundAt(field.ground, holds) === "woods") holds.y = center.y + lane * 0.5;
    if (!cadet && gun && groundAt(field.ground, unit) !== "woods" && enemy.some(target => {
      const gap = distance(unit, target);
      return gap >= (unit.kind === "siege" ? 9 : 6) && gap <= field.rules[unit.kind].range * 0.91;
    })) {
      unit.orders = [];
      continue;
    }
    let best: Unit | undefined;
    let bestScore = Infinity;
    if (!cadet && !gun) for (const target of enemy) {
      const gap = distance(target, unit);
      if (gap > (mountedWing ? 16 : 23)) continue;
      if (mountedWing && target.kind === "pike" && gap > 3.5) continue;
      const value = gap + (assignments.get(target.id) ?? 0) * (veteran ? 2 : 5)
        - (mountedWing && (artillery(target.kind) || target.kind === "archer") ? 8 : 0)
        - (unit.kind === "pike" && mounted(target.kind) ? 8 : 0)
        + (veteran ? target.morale * 0.13 : 0);
      if (value < bestScore) { best = target; bestScore = value; }
    }
    if (best) assignments.set(best.id, (assignments.get(best.id) ?? 0) + 1);
    unit.orders = [{ point: holds, target: best?.id, facing: direction > 0 ? 0 : Math.PI }];
  }
}
