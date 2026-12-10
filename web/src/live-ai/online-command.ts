import { dimensions, type Side } from "../gameplay/field";
import type { FieldV5 } from "../gameplay/field-v5";
import type { Command } from "../multiplayer/protocol";

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown): value is number => Number.isSafeInteger(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/**
 * Browser-safe copy of `OnlineMatch.decode` (multiplayer/match.ts), which cannot be bundled for the browser
 * because match.ts imports node:crypto. It turns a raw command into the exact canonical form an online
 * recording stores, or null when OnlineMatch would refuse it. online-command.test.ts checks it against
 * OnlineMatch on every command of complete matches plus malformed inputs, so a drift fails the suite.
 */
export function decodeOnlineCommand(field: FieldV5, side: Side, input: unknown): Command | null {
  if (!object(input) || (side !== "blue" && side !== "red")) return null;
  const { type, ids } = input;
  if (!Array.isArray(ids) || !ids.length || ids.length > field.setup.size ||
      new Set(ids).size !== ids.length || ids.some(id => !integer(id) || field.unit(id)?.side !== side)) return null;
  if (type === "rally" || type === "cancel" || type === "hold" || type === "skirmish" || type === "entrench")
    return { type, ids: [...ids] };
  if (type === "formation") {
    const { formation } = input;
    return formation === "line" || formation === "column" || formation === "square" ? { type, ids: [...ids], formation } : null;
  }
  const { target } = input;
  if (target !== undefined && (!integer(target) || field.unit(target)?.side !== (side === "blue" ? "red" : "blue"))) return null;
  if (type === "charge" || type === "bayonet") return integer(target) ? { type, ids: [...ids], target } : null;
  if (type !== "order" && type !== "advance" && type !== "defend" && type !== "withdraw") return null;
  const { point, facing, queue } = input;
  const { width, height } = dimensions(field.setup.size);
  if (!object(point) || !finite(point.x) || !finite(point.y) || point.x < 2 || point.x > width - 2 || point.y < 2 || point.y > height - 2)
    return null;
  const base = { ids: [...ids], point: { x: point.x, y: point.y } };
  if (type !== "order") return { ...base, type };
  if ((facing !== undefined && (!finite(facing) || Math.abs(facing) > Math.PI * 2)) ||
      (queue !== undefined && typeof queue !== "boolean")) return null;
  return { ...base, type, ...(integer(target) ? { target } : {}), ...(finite(facing) ? { facing } : {}),
    ...(typeof queue === "boolean" ? { queue } : {}) };
}
