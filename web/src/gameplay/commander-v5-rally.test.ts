import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { budgetFor, draft } from "./catalog";
import { commandV5 } from "./commander-v5";
import type { Setup } from "./field";
import { FieldV5 } from "./field-v5";
import { FieldV6 } from "./field-v6";
import { advance, snapshot, verify } from "./recording";
import { validSetupForVersion } from "./rules-v3";
import { coordinatedCommander, rallyCommander, stableMovement, version5, type CommanderRevision } from "./rules-v5";
import { version6 } from "./rules-v6";

const setup: Setup = { size: 8, budget: budgetFor(8), blue: draft("Vanguard", 8), red: draft("Bulwark", 8),
  difficulty: "Officer", doctrine: "balanced", generated: { seed: 34021, archetype: "river" }, mode: "multiple" };

function play(config: Setup, Kind: typeof FieldV5 = FieldV5) {
  const field = new Kind(config);
  field.dispatch({ type: "begin" });
  const frames = [snapshot(field.frame)];
  while (field.frame.phase === "battle") {
    advance(field);
    frames.push(snapshot(field.frame));
  }
  const digest = createHash("sha256").update(JSON.stringify({ frames, events: field.events, actions: field.actions })).digest("hex");
  return { field, frames, digest };
}

/** Puts a red regiment in rout, far from every blue regiment, during the battle phase. */
function routedRed(commander: CommanderRevision) {
  const field = new FieldV5({ ...setup, commander });
  field.dispatch({ type: "begin" });
  const unit = field.frame.units.find(other => other.side === "red")!;
  Object.assign(unit, { x: 120, y: 40, routing: true, morale: 10, orders: [] });
  for (const enemy of field.frame.units.filter(other => other.side === "blue")) Object.assign(enemy, { x: 10 });
  return { field, unit };
}

describe("coordinated-v2 (rally) scripted commander", () => {
  // Pinned before coordinated-v2 existed (at b1473af). coordinated-v1 battles must stay bit-identical.
  it("leaves coordinated-v1 battles bit-identical", { timeout: 60_000 }, () => {
    const { field, frames, digest } = play({ ...setup, commander: coordinatedCommander });
    expect(verify({ ...setup, commander: coordinatedCommander }, field.actions, frames, field.events, version5)).toBe(true);
    expect(digest).toBe("5955f540db0142c88344a62f158bfa85f3420a3eacec41673aa936e909e76497");
  });

  it("is a valid setup under v5 and v6, and unknown revisions are still rejected", () => {
    for (const ruleset of [version5, version6] as const) {
      expect(validSetupForVersion({ ...setup, commander: rallyCommander }, ruleset)).toBe(true);
      expect(validSetupForVersion({ ...setup, commander: coordinatedCommander }, ruleset)).toBe(true);
      expect(validSetupForVersion({ ...setup, commander: "coordinated-v3" as CommanderRevision }, ruleset)).toBe(false);
    }
  });

  it("commandRally follows the player's rally rule and is not logged", () => {
    const { field, unit } = routedRed(coordinatedCommander);
    const logged = field.actions.length;
    expect(field.commandRally("blue", [unit.id])).toBe(false);
    expect(field.commandRally("red", [unit.id, unit.id])).toBe(false);
    expect(field.commandRally("red", [unit.id])).toBe(true);
    expect(unit).toMatchObject({ routing: false, morale: 45, rallied: 1 });
    expect(field.events.at(-1)).toMatchObject({ type: "rally", unit: unit.id });
    expect(field.actions.length).toBe(logged);
    unit.routing = true;
    expect(field.commandRally("red", [unit.id])).toBe(false);

    const threatened = routedRed(coordinatedCommander);
    const enemy = threatened.field.frame.units.find(other => other.side === "blue")!;
    Object.assign(enemy, { x: threatened.unit.x - 12, y: threatened.unit.y });
    expect(threatened.field.commandRally("red", [threatened.unit.id])).toBe(false);
    expect(threatened.unit.routing).toBe(true);
  });

  it("rallies a safe routed regiment on a decision tick and sends it back to the line; coordinated-v1 does not", () => {
    const revised = routedRed(rallyCommander);
    revised.field.frame.tick = 11;
    commandV5(revised.field, "red");
    expect(revised.unit.routing).toBe(true);
    revised.field.frame.tick = 20;
    commandV5(revised.field, "red");
    expect(revised.unit.routing).toBe(false);
    expect(revised.unit.orders.length).toBe(1);
    expect(revised.unit.orders[0].point.x).toBeLessThan(revised.unit.x);

    const original = routedRed(coordinatedCommander);
    original.field.frame.tick = 20;
    commandV5(original.field, "red");
    expect(original.unit.routing).toBe(true);
    expect(original.unit.rallied).toBe(0);
  });

  it("records reproducibly under v5 and v6", { timeout: 120_000 }, () => {
    for (const [Kind, ruleset] of [[FieldV5, version5], [FieldV6, version6]] as const) {
      const config = { ...setup, commander: rallyCommander, movement: stableMovement } satisfies Setup;
      const revised = play(config, Kind);
      expect(verify(config, revised.field.actions, revised.frames, revised.field.events, ruleset)).toBe(true);
    }
  });

  it("rallies in a head-to-head battle where coordinated-v1 leaves v5 regiments routing", { timeout: 60_000 }, () => {
    function battle(blue: CommanderRevision, red: CommanderRevision) {
      const field = new FieldV5({ ...setup, size: 4, budget: budgetFor(4), blue: draft("Vanguard", 4), red: draft("Vanguard", 4),
        mode: "classic", commander: coordinatedCommander, movement: stableMovement, generated: { seed: 34021, archetype: "countryside" } });
      field.dispatch({ type: "begin" });
      while (field.frame.phase === "battle") {
        commandV5(field, "blue", undefined, blue);
        commandV5(field, "red", undefined, red);
        field.step();
      }
      const rallies = (side: "blue" | "red") => field.events.filter(event => event.type === "rally" &&
        field.frame.units.find(unit => unit.id === event.unit)!.side === side).length;
      return { blue: rallies("blue"), red: rallies("red"), events: field.events.length, tick: field.frame.tick };
    }
    const mirror = battle(coordinatedCommander, coordinatedCommander);
    expect(mirror.blue + mirror.red).toBe(0);
    const mixed = battle(rallyCommander, coordinatedCommander);
    expect(mixed.blue).toBeGreaterThan(0);
    expect(mixed.red).toBe(0);
  });
});
