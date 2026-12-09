// @vitest-environment node
import { describe, expect, it } from "vitest";
import { budgetFor, draft, type Size } from "./catalog";
import { commandV5 } from "./commander-v5";
import { active, type Side, type Unit } from "./field";
import { stableMovement } from "./rules-v5";
import { describeFeedback, destinationSlots, orderFeedback, type BattleCommand, type UnitReason } from "./order-feedback";
import { OnlineMatch } from "../multiplayer/match";

/** Deep copy that keeps class prototypes, so a cloned match dispatches exactly like the original. */
function cloneDeep<T>(value: T, seen = new Map<object, unknown>()): T {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof WeakMap || value instanceof WeakSet) return value;
  if (seen.has(value)) return seen.get(value) as T;
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    value.forEach((item, index) => { copy[index] = cloneDeep(item, seen); });
    return copy as T;
  }
  if (value instanceof Map) {
    const copy = new Map();
    seen.set(value, copy);
    for (const [key, item] of value) copy.set(cloneDeep(key, seen), cloneDeep(item, seen));
    return copy as T;
  }
  if (value instanceof Set) {
    const copy = new Set();
    seen.set(value, copy);
    for (const item of value) copy.add(cloneDeep(item, seen));
    return copy as T;
  }
  const copy = Object.create(Object.getPrototypeOf(value));
  seen.set(value, copy);
  for (const key of Reflect.ownKeys(value)) copy[key] = cloneDeep((value as Record<string | symbol, unknown>)[key], seen);
  return copy;
}

function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

function newMatch(size: Size, map: "crossroads" | "orchard", blue: string, red: string) {
  return new OnlineMatch({ size, map, budget: budgetFor(size), difficulty: "Officer", movement: stableMovement,
    blue: draft(blue, size), red: draft(red, size) });
}

const types: BattleCommand["type"][] = ["order", "advance", "defend", "withdraw", "hold", "skirmish", "entrench",
  "rally", "cancel", "formation", "charge", "bayonet"];
/** Per-unit refusals that a regiment would also get on its own (group-only reasons are excluded). */
const solitary = (reason: UnitReason) => reason !== "no_earthwork_slot";

function randomCommand(type: BattleCommand["type"], ids: number[], enemies: Unit[], random: () => number, width: number, height: number): BattleCommand {
  const point = random() < .08 ? { x: -5, y: height / 2 } : { x: 2 + random() * (width - 4), y: 2 + random() * (height - 4) };
  const target = enemies[Math.floor(random() * enemies.length)]?.id ?? 0;
  switch (type) {
    case "order": return { type, ids, point, ...(random() < .4 ? { target } : {}), ...(random() < .3 ? { queue: true } : {}),
      ...(random() < .3 ? { facing: (random() - .5) * 6 } : {}) };
    case "advance": case "defend": case "withdraw": return { type, ids, point };
    case "formation": return { type, ids, formation: (["line", "column", "square"] as const)[Math.floor(random() * 3)] };
    case "charge": case "bayonet": return { type, ids, target };
    default: return { type, ids } as BattleCommand;
  }
}

describe("order feedback mirrors FieldV5 validation", () => {
  it("never promises an order the engine refuses, and every refusal is real", { timeout: 240_000 }, () => {
    const random = rng(20261209);
    const battles: [Size, "crossroads" | "orchard", string, string][] = [
      [4, "crossroads", "Vanguard", "Bulwark"], [8, "orchard", "Outriders", "Vanguard"], [15, "crossroads", "Bulwark", "Outriders"]];
    const seen = new Map<string, number>();
    let trials = 0;
    for (const [size, map, blue, red] of battles) {
      const match = newMatch(size, map, blue, red);
      const { field } = match;
      const width = size === 4 ? 108 : size === 8 ? 128 : 152, height = size === 4 ? 64 : size === 8 ? 83 : 106;
      while (field.frame.phase === "battle" && field.frame.tick < 900) {
        if (field.frame.tick % 10 === 0) { commandV5(field, "blue"); commandV5(field, "red"); }
        match.step();
        if (field.frame.tick % 30 !== 0 || field.frame.phase !== "battle") continue;
        for (const side of ["blue", "red"] as Side[]) {
          const own = field.frame.units.filter(unit => unit.side === side).map(unit => unit.id);
          const enemies = field.frame.units.filter(unit => unit.side !== side);
          for (const type of types) for (let round = 0; round < 2; round++) {
            const ids = own.filter(() => random() < (round ? .35 : .9));
            if (!ids.length) continue;
            const command = randomCommand(type, ids, enemies, random, width, height);
            const feedback = orderFeedback(command, { frame: field.frame, side, size, ground: field.ground });
            trials++;
            for (const item of feedback.refused) seen.set(item.reason, (seen.get(item.reason) ?? 0) + 1);
            seen.set(feedback.command ? "issued:" + type : "group:" + feedback.group, (seen.get(feedback.command ? "issued:" + type : "group:" + feedback.group) ?? 0) + 1);
            const label = JSON.stringify({ tick: field.frame.tick, side, command, feedback });
            if (feedback.command) expect(cloneDeep(match).submit(side, feedback.command), label).toBe(true);
            else expect(cloneDeep(match).submit(side, command), label).toBe(false);
            for (const { id, reason } of feedback.refused) if (solitary(reason))
              expect(cloneDeep(match).submit(side, { ...command, ids: [id] }), label + " solo " + id).toBe(false);
          }
        }
      }
    }
    expect(trials).toBeGreaterThan(500);
    // The sample must exercise the interesting branches, not only trivial acceptances.
    for (const key of ["routing", "not_cavalry", "not_line_infantry", "not_archers", "same_formation", "cannot_dig",
      "issued:charge", "issued:bayonet", "issued:formation", "issued:order", "group:invalid_point"])
      expect(seen.get(key) ?? 0, key).toBeGreaterThan(0);
  });

  it("turns a select-all charge into a cavalry charge with a readable explanation", () => {
    const match = newMatch(8, "crossroads", "Vanguard", "Bulwark");
    const { field } = match;
    const own = field.frame.units.filter(unit => unit.side === "blue");
    const enemy = field.frame.units.find(unit => unit.side === "red")!;
    const command: BattleCommand = { type: "charge", ids: own.map(unit => unit.id), target: enemy.id };
    expect(match.submit("blue", command)).toBe(false);
    const feedback = orderFeedback(command, { frame: field.frame, side: "blue", size: 8, ground: field.ground });
    const cavalry = own.filter(unit => unit.kind === "heavy" || unit.kind === "light").map(unit => unit.id);
    expect(feedback.accepted).toEqual(cavalry);
    expect(feedback.refused.every(item => item.reason === "not_cavalry")).toBe(true);
    expect(describeFeedback("charge", feedback)).toBe(`Charge: ${cavalry.length} of ${own.length} regiments. ${own.length - cavalry.length} are not cavalry.`);
    expect(match.submit("blue", feedback.command)).toBe(true);
    // A distant charge only prepares an approach, so it may be re-aimed; infantry alone is refused outright.
    expect(orderFeedback(command, { frame: field.frame, side: "blue", size: 8, ground: field.ground }).accepted).toEqual(cavalry);
    const infantry = { ...command, ids: own.filter(unit => !cavalry.includes(unit.id)).map(unit => unit.id) };
    const refused = orderFeedback(infantry, { frame: field.frame, side: "blue", size: 8, ground: field.ground });
    expect(refused.command).toBeNull();
    expect(match.submit("blue", infantry)).toBe(false);
    expect(describeFeedback("charge", refused, id => "No. " + id)).toBe(`Charge refused. ${infantry.ids.length} are not cavalry.`);
  });

  it("explains group failures and foreign ids", () => {
    const match = newMatch(4, "crossroads", "Vanguard", "Bulwark");
    const { frame, ground } = match.field;
    const context = { frame, side: "blue" as Side, size: 4 as Size, ground };
    expect(orderFeedback({ type: "order", ids: [0], point: { x: 500, y: 3 } }, context).group).toBe("invalid_point");
    expect(orderFeedback({ type: "order", ids: [0], point: { x: 50, y: 30 }, target: 1 }, context).group).toBe("invalid_target");
    expect(orderFeedback({ type: "hold", ids: [] }, context).group).toBe("no_selection");
    const foreign = orderFeedback({ type: "hold", ids: [0, 4] }, context);
    expect(foreign.accepted).toEqual([0]);
    expect(foreign.refused).toEqual([{ id: 4, reason: "not_yours" }]);
    expect(describeFeedback("hold", orderFeedback({ type: "hold", ids: [0] }, context), () => "1st Line")).toBe("Hold: 1st Line.");
  });

  it("predicts the exact destination slots the engine assigns", { timeout: 60_000 }, () => {
    const random = rng(7);
    const match = newMatch(8, "orchard", "Outriders", "Vanguard");
    const { field } = match;
    let compared = 0, blocked = 0;
    while (field.frame.tick < 240 && field.frame.phase === "battle") {
      if (field.frame.tick % 10 === 0) { commandV5(field, "blue"); commandV5(field, "red"); }
      match.step();
      if (field.frame.tick % 40) continue;
      for (const side of ["blue", "red"] as Side[]) for (let trial = 0; trial < 25; trial++) {
        const ids = field.frame.units.filter(unit => unit.side === side && random() < .6).map(unit => unit.id);
        const point = { x: -10 + random() * 150, y: -10 + random() * 100 };
        const facing = random() < .5 ? (random() - .5) * 6 : undefined;
        const queue = random() < .3;
        const units = field.frame.units.filter(unit => ids.includes(unit.id) && active(unit));
        const expected = field.slots(ids, point, facing, queue, side);
        expect(destinationSlots(units, point, facing, queue, 8), JSON.stringify({ ids, point, facing, queue })).toEqual(expected);
        compared++;
        if (!expected) blocked++;
      }
    }
    expect(compared).toBeGreaterThan(200);
    expect(blocked).toBeLessThan(compared);
  });
});
