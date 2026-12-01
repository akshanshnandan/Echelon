import { artillery, catalog, mounted } from "./catalog";
import { active, centerOf, distance, type Field, type Side, type Unit } from "./field";

export function command(field: Field, side: Side) {
  const { frame, setup } = field;
  const interval = side === "red" && setup.difficulty === "Cadet" ? 30 : 15;
  if (frame.tick % interval !== 0) return;
  const center = centerOf(setup.size);
  const enemies = frame.units.filter(unit => unit.side !== side && active(unit));
  const assigned = new Map<number, number>();
  for (const unit of frame.units.filter(unit => unit.side === side && active(unit))) {
    const index = unit.id % setup.size;
    const lane = mounted(unit.kind) ? (index % 2 ? -1 : 1) * (13 + Math.floor(index / 2)) :
      (index % 5 - (Math.min(5, setup.size) - 1) / 2) * 4;
    const depth = Math.floor(index / 5) * 3.5;
    const xOffset = (artillery(unit.kind) ? 20 + depth : mounted(unit.kind) ? 0 : depth) * (side === "blue" ? -1 : 1);
    const position = { x: center.x + xOffset, y: center.y + lane };
    let best: Unit | undefined;
    let score = Infinity;
    for (const enemy of enemies) {
      const gap = distance(unit, enemy);
      if (gap > (setup.difficulty === "Cadet" ? 20 : 29)) continue;
      const guarded = mounted(unit.kind) && enemy.kind === "pike" &&
        Math.cos(Math.atan2(unit.y - enemy.y, unit.x - enemy.x) - enemy.facing) >= -0.25;
      if (guarded && gap > 4) continue;
      const value = gap + (assigned.get(enemy.id) ?? 0) * 7
        + (guarded ? 24 : 0)
        - (mounted(unit.kind) && (artillery(enemy.kind) || enemy.kind === "archer") ? 10 : 0)
        - (unit.kind === "pike" && mounted(enemy.kind) ? 9 : 0)
        + (setup.difficulty === "Veteran" ? enemy.morale * 0.12 : 0);
      if (value < score) { best = enemy; score = value; }
    }
    if (best && (!artillery(unit.kind) || !unit.ammo || distance(unit, best) >= catalog[unit.kind].range / 2)) {
      assigned.set(best.id, (assigned.get(best.id) ?? 0) + 1);
      unit.orders = [{ point: position, target: best.id }];
    } else unit.orders = [{ point: position, facing: side === "blue" ? 0 : Math.PI }];
  }
}
