import { describe, expect, it } from "vitest";
import { budgetFor, draft } from "./catalog";
import { commandV5 } from "./commander-v5";
import { centerOf, distance, type Setup } from "./field";
import { FieldV5 } from "./field-v5";
import { advance, snapshot, verify } from "./recording";
import { validSetupForVersion } from "./rules-v3";
import { coordinatedCommander, version5 } from "./rules-v5";

const setup: Setup = { size: 8, budget: budgetFor(8), blue: draft("Vanguard", 8), red: draft("Bulwark", 8),
  difficulty: "Officer", doctrine: "balanced", generated: { seed: 34021, archetype: "river" }, mode: "multiple" };

describe("coordinated experimental commander", () => {
  it("keeps a valid approach order and separates the artillery, cavalry and infantry destinations", () => {
    const field = new FieldV5({ ...setup, commander: coordinatedCommander });
    field.dispatch({ type: "begin" });
    commandV5(field, "red");
    const red = field.frame.units.filter(unit => unit.side === "red");
    expect(red.filter(unit => unit.orders.length)).toHaveLength(8);
    expect(new Set(red.map(unit => JSON.stringify(unit.orders[0].point))).size).toBe(8);
    expect(red.find(unit => unit.kind === "field")!.orders[0].point.x).toBeGreaterThan(centerOf(8).x + 10);
    const orders = red.map(unit => unit.orders[0]);
    field.frame.tick = 10;
    commandV5(field, "red");
    red.forEach((unit, index) => expect(unit.orders[0]).toBe(orders[index]));
  });

  it("does not let objective orders overwrite charge preparation", () => {
    const field = new FieldV5({ ...setup, commander: coordinatedCommander, red: ["light", "line"] });
    field.dispatch({ type: "begin" });
    const horse = field.unit(8)!, target = field.unit(0)!;
    horse.x = 76; horse.y = 42; target.x = 62; target.y = 42;
    expect(field.commandCharge("red", [horse.id], target.id)).toBe(true);
    const order = horse.orders[0];
    commandV5(field, "red");
    expect(horse.chargeApproachTarget).toBe(target.id);
    expect(horse.orders[0]).toBe(order);
  });

  it("keeps a viable elimination target until it routes", () => {
    const field = new FieldV5({ ...setup, commander: coordinatedCommander, mode: "elimination",
      blue: ["line", "line"], red: ["pike"] });
    field.dispatch({ type: "begin" });
    const guard = field.unit(2)!, current = field.unit(0)!, challenger = field.unit(1)!;
    Object.assign(guard, { x: 65, y: 41.5 });
    Object.assign(current, { x: 50, y: 42 });
    Object.assign(challenger, { x: 60, y: 42 });
    const order = { point: { x: current.x, y: current.y }, target: current.id };
    guard.orders = [order];
    commandV5(field, "red");
    expect(guard.orders[0]).toBe(order);
    current.routing = true;
    field.frame.tick = 10;
    commandV5(field, "red");
    expect(guard.orders[0].target).toBe(challenger.id);
  });

  it("keeps both explicitly versioned and archived policy recordings reproducible", { timeout: 30_000 }, () => {
    function play(config: Setup) {
      const field = new FieldV5(config);
      field.dispatch({ type: "begin" });
      const frames = [snapshot(field.frame)];
      while (field.frame.phase === "battle") {
        advance(field);
        frames.push(snapshot(field.frame));
      }
      expect(verify(config, field.actions, frames, field.events, version5)).toBe(true);
      expect(verify({ ...config, commander: config.commander ? undefined : coordinatedCommander },
        field.actions, frames, field.events, version5)).toBe(false);
      return frames;
    }
    const legacy = play(setup);
    const revised = play({ ...setup, commander: coordinatedCommander });
    const displacements = revised[120].units.slice(8).filter((unit, i) => distance(unit, revised[0].units[i + 8]) > 10);
    expect(displacements.length).toBeGreaterThanOrEqual(7);
    expect(legacy[1]).not.toEqual(revised[1]);
    expect(validSetupForVersion({ ...setup, commander: "unknown" as typeof coordinatedCommander }, version5)).toBe(false);
  });
});
