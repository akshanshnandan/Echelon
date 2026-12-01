import { artillery, mounted } from "./catalog";
import { active, dimensions, distance, type Side } from "./field";
import { commandV2 } from "./commander-v2";
import type { FieldV3 } from "./field-v3";

/** Deterministic v3 tactical choices; both sides use the same charge/withdraw rules. */
export function commandV3(field: FieldV3, side: Side) {
  commandV2(field, side);
  if (field.frame.tick % 10) return;
  const { width } = dimensions(field.setup.size);
  const friends = field.frame.units.filter(unit => unit.side === side && active(unit));
  const enemies = field.frame.units.filter(unit => unit.side !== side && active(unit));
  for (const unit of friends) {
    const nearest = enemies.reduce<typeof unit | undefined>((best, enemy) =>
      !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, undefined);
    if (!nearest) continue;
    const gap = distance(unit, nearest);
    if (artillery(unit.kind) && gap < 9 && !field.unit(unit.id)!.withdrawalActive) {
      field.commandWithdrawal(side, [unit.id], { x: side === "blue" ? 4 : width - 4, y: unit.y });
    } else if (mounted(unit.kind) && gap >= 3 && gap <= 11 &&
        nearest.kind !== "pike" && field.unit(unit.id)!.energy >= 50) {
      field.commandCharge(side, [unit.id], nearest.id);
    }
  }
}
