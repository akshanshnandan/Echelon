import { describe, expect, it } from "vitest";
import { budgetFor, type UnitKind } from "../gameplay/catalog";
import { dimensions } from "../gameplay/field";
import { FieldV5 } from "../gameplay/field-v5";
import { stableMovement } from "../gameplay/rules-v5";
import { BattleChronicle, armReason, controlGroupKey, destinationPreview, marchNote, orderReasons, prepareCommand, recallGroup, resolveClick, type Click } from "./orders";

function battle(blue: UnitKind[], red: UnitKind[]) {
  const field = new FieldV5({ size: 4, budget: budgetFor(4), blue, red, difficulty: "Officer", map: "crossroads", movement: stableMovement });
  field.dispatch({ type: "begin" });
  return field;
}

describe("multiplayer click resolution", () => {
  const field = battle(["line", "heavy"], ["line", "pike"]);
  const [line, heavy, enemy] = field.frame.units;
  const base: Click = { button: 0, side: "blue", ids: [], point: { x: 20, y: 20 }, shift: false, queue: false, size: 4, battle: true };

  it("selects, toggles and clears your own regiments with the primary button", () => {
    expect(resolveClick({ ...base, hit: line })).toEqual({ kind: "select", ids: [line.id] });
    expect(resolveClick({ ...base, hit: heavy, ids: [line.id], shift: true })).toEqual({ kind: "select", ids: [line.id, heavy.id] });
    expect(resolveClick({ ...base, hit: line, ids: [line.id, heavy.id], shift: true })).toEqual({ kind: "select", ids: [heavy.id] });
    expect(resolveClick({ ...base, ids: [line.id] })).toEqual({ kind: "clear" });
    expect(resolveClick({ ...base, hit: enemy, ids: [line.id] })).toEqual({ kind: "inspect", id: enemy.id });
  });

  it("issues a move with a right-click and an attack when it lands on an enemy", () => {
    expect(resolveClick({ ...base, button: 2, ids: [line.id], queue: true })).toEqual({ kind: "command",
      command: { type: "order", ids: [line.id], point: { x: 20, y: 20 }, queue: true } });
    const attack = resolveClick({ ...base, button: 2, hit: enemy, ids: [line.id], point: { x: enemy.x, y: enemy.y } });
    expect(attack).toMatchObject({ kind: "command", command: { type: "order", target: enemy.id } });
  });

  it("requires an enemy for attack, charge and bayonet orders", () => {
    for (const mode of ["attack", "charge", "bayonet"] as const) {
      expect(resolveClick({ ...base, mode, ids: [heavy.id] })).toMatchObject({ kind: "none" });
    }
    expect(resolveClick({ ...base, mode: "charge", hit: enemy, ids: [heavy.id] }))
      .toEqual({ kind: "command", command: { type: "charge", ids: [heavy.id], target: enemy.id } });
    // Selecting another friendly regiment while choosing a charge target keeps the selection workflow.
    expect(resolveClick({ ...base, mode: "charge", hit: line, ids: [heavy.id] })).toEqual({ kind: "select", ids: [line.id] });
  });

  it("sends ground orders as points clamped inside the battlefield", () => {
    const { width, height } = dimensions(4);
    expect(resolveClick({ ...base, mode: "withdraw", ids: [line.id], point: { x: -9, y: height + 9 } }))
      .toEqual({ kind: "command", command: { type: "withdraw", ids: [line.id], point: { x: 2, y: height - 2 } } });
    expect(resolveClick({ ...base, mode: "advance", ids: [line.id], point: { x: width + 3, y: 1 } }))
      .toEqual({ kind: "command", command: { type: "advance", ids: [line.id], point: { x: width - 2, y: 2 } } });
    // In a ground mode a click on a friendly regiment is still a destination, not a new selection.
    expect(resolveClick({ ...base, mode: "move", hit: line, ids: [heavy.id] })).toMatchObject({ kind: "command" });
  });

  it("explains why nothing happened without a selection or after the battle", () => {
    expect(resolveClick({ ...base, button: 2 })).toEqual({ kind: "none", message: "Select one of your formations first." });
    expect(resolveClick({ ...base, button: 2, ids: [line.id], battle: false })).toMatchObject({ kind: "none" });
  });

  it("works the same for the red seat", () => {
    expect(resolveClick({ ...base, side: "red", hit: enemy })).toEqual({ kind: "select", ids: [enemy.id] });
    expect(resolveClick({ ...base, side: "red", button: 2, hit: line, ids: [enemy.id] }))
      .toMatchObject({ kind: "command", command: { type: "order", target: line.id } });
  });

  it("produces commands the authoritative battlefield accepts", () => {
    const live = battle(["line", "heavy"], ["line", "pike"]);
    const result = resolveClick({ ...base, button: 2, ids: [0, 1], point: { x: 40, y: 30 } });
    expect(result.kind).toBe("command");
    if (result.kind === "command") expect(live.dispatch(result.command, "blue")).toBe(true);
  });
});

describe("multiplayer order availability", () => {
  it("offers charges only to cavalry and bayonets only to line infantry", () => {
    const field = battle(["line", "heavy", "archer"], ["line"]);
    const frame = field.frame;
    expect(orderReasons(frame, "blue", [1], 4, "crossroads").charge).toBe("");
    expect(orderReasons(frame, "blue", [0], 4, "crossroads").charge).toBe("Select only cavalry to charge.");
    expect(orderReasons(frame, "blue", [0], 4, "crossroads").bayonet).toBe("");
    expect(orderReasons(frame, "blue", [2], 4, "crossroads").bayonet).toBe("Select line or elite infantry.");
    expect(orderReasons(frame, "blue", [], 4, "crossroads").retreat).toBe("Select one of your formations.");
  });

  it("limits earthworks to foot regiments and the remaining placement slots", () => {
    const field = battle(["line", "heavy", "archer"], ["line"]);
    const frame = field.frame;
    const slots = frame.defenseBudget?.blue ?? 0;
    expect(orderReasons(frame, "blue", [0], 4, "crossroads").entrench).toBe(slots ? "" : expect.any(String));
    expect(orderReasons(frame, "blue", [1], 4, "crossroads").entrench).toBe("Only foot regiments and guns can dig in.");
    expect(orderReasons(frame, "blue", [2], 4, "crossroads").entrench).not.toBe("");
  });

  it("reads the red seat's own regiments and rally state", () => {
    const field = battle(["line"], ["line", "heavy"]);
    const frame = structuredClone(field.frame);
    const [, redLine, redHeavy] = frame.units;
    expect(orderReasons(frame, "red", [redHeavy.id], 4, "crossroads").charge).toBe("");
    // Blue ids are ignored for the red seat.
    expect(orderReasons(frame, "red", [0], 4, "crossroads").retreat).toBe("Select one of your formations.");
    redLine.routing = true;
    redLine.x = frame.units[0].x;
    expect(orderReasons(frame, "red", [redLine.id], 4, "crossroads").rally).toBe(false);
    redLine.x = frame.units[0].x + 40;
    expect(orderReasons(frame, "red", [redLine.id], 4, "crossroads").rally).toBe(true);
  });
});

describe("battle chronicle", () => {
  it("keeps decisive moments and fallen marks across polling windows without duplicates", () => {
    const field = battle(["line"], ["line"]);
    const frame = field.frame;
    const chronicle = new BattleChronicle();
    const first = [{ id: 0, tick: 0, type: "begin" }, { id: 1, tick: 3, type: "volley", unit: 0, target: 1, killed: 9 }];
    chronicle.update(first, frame);
    chronicle.update([...first, { id: 2, tick: 6, type: "route", unit: 1 }], frame);
    expect(chronicle.moments.map(event => event.type)).toEqual(["begin", "route"]);
    expect(chronicle.fallen).toHaveLength(2);
    expect(chronicle.fallen.every(mark => mark.side === "red")).toBe(true);
    expect(Math.abs(chronicle.fallen[0].x - frame.units[1].x)).toBeLessThan(1.5);
  });
});


describe("mixed-selection order preparation", () => {
  const field = battle(["line", "heavy"], ["line", "pike"]);
  const [line, heavy, enemy] = field.frame.units;
  const frame = field.frame;

  it("trims a charge to the cavalry and says why the rest stayed", () => {
    const prepared = prepareCommand({ type: "charge", ids: [line.id, heavy.id], target: enemy.id }, frame, "blue", 4, "crossroads");
    expect(prepared.command).toEqual({ type: "charge", ids: [heavy.id], target: enemy.id });
    expect(prepared.partial).toBe(true);
    // A single refusal is named (the caller passes regiment names; the fallback is "Regiment <id>").
    expect(prepared.message).toBe(`Charge: 1 of 2 regiments. Regiment ${line.id} is not cavalry.`);
  });

  it("refuses with a reason when nobody can obey and stays silent when everyone can", () => {
    const refused = prepareCommand({ type: "charge", ids: [line.id], target: enemy.id }, frame, "blue", 4, "crossroads");
    expect(refused.command).toBeNull();
    expect(refused.message).toMatch(/^Charge refused\..*not cavalry\.$/);
    const move = { type: "order" as const, ids: [line.id], point: { x: 20, y: 20 }, queue: false };
    expect(prepareCommand(move, frame, "blue", 4, "crossroads")).toEqual({ command: move, message: "", partial: false });
    const square = prepareCommand({ type: "formation", ids: [line.id, heavy.id], formation: "square" }, frame, "blue", 4, "crossroads");
    expect(square.command).toEqual({ type: "formation", ids: [line.id], formation: "square" });
  });

  it("opens charge and bayonet buttons when at least one regiment can obey", () => {
    expect(armReason("charge", frame, "blue", [line.id, heavy.id], 4, "crossroads")).toBe("");
    expect(armReason("charge", frame, "blue", [line.id], 4, "crossroads")).toMatch(/not cavalry/);
    expect(armReason("bayonet", frame, "blue", [line.id, heavy.id], 4, "crossroads")).toBe("");
    expect(armReason("bayonet", frame, "blue", [heavy.id], 4, "crossroads")).not.toBe("");
    const setup = new FieldV5({ size: 4, budget: budgetFor(4), blue: ["heavy"], red: ["line"], difficulty: "Officer", map: "crossroads", movement: stableMovement });
    expect(armReason("charge", setup.frame, "blue", [setup.frame.units[0].id], 4, "crossroads")).toBe("The battle has ended.");
  });
});

describe("online control helpers", () => {
  const field = battle(["line", "heavy"], ["line", "pike"]);
  const [line, heavy, enemy] = field.frame.units;

  it("reads control-group keys like single player", () => {
    expect(controlGroupKey({ code: "Digit3", ctrlKey: false, shiftKey: true })).toEqual({ group: "3", assign: true });
    expect(controlGroupKey({ code: "Numpad7", ctrlKey: true, shiftKey: false })).toEqual({ group: "7", assign: true });
    expect(controlGroupKey({ code: "Digit2", ctrlKey: false, shiftKey: false })).toEqual({ group: "2", assign: false });
    expect(controlGroupKey({ code: "Digit0", ctrlKey: false, shiftKey: false })).toBeUndefined();
    expect(controlGroupKey({ code: "KeyA", ctrlKey: true, shiftKey: false })).toBeUndefined();
    expect(controlGroupKey({ code: "Digit1", ctrlKey: false, shiftKey: false, altKey: true })).toBeUndefined();
  });

  it("recalls only regiments that can still take orders", () => {
    const groups = new Map([["1", [line.id, heavy.id, enemy.id]]]);
    expect(recallGroup(groups, "1", field.frame, "blue")).toEqual([line.id, heavy.id]);
    const frame = { ...field.frame, units: field.frame.units.map(unit => unit.id === heavy.id ? { ...unit, routing: true } : unit) };
    expect(recallGroup(groups, "1", frame, "blue")).toEqual([line.id]);
    expect(recallGroup(groups, "9", field.frame, "blue")).toEqual([]);
  });

  it("previews the engine's destination slots, with facing, and marks blocked ground", () => {
    const point = { x: 40, y: 30 };
    const preview = destinationPreview(field.frame, "blue", [line.id, heavy.id], point, 4);
    expect(preview.slots).toEqual(field.slots([line.id, heavy.id], point, undefined, false, "blue")!.map(slot => slot.point));
    const turned = destinationPreview(field.frame, "blue", [line.id, heavy.id], point, 4, Math.PI / 2);
    expect(turned.slots).toEqual(field.slots([line.id, heavy.id], point, Math.PI / 2, false, "blue")!.map(slot => slot.point));
    expect(destinationPreview(field.frame, "blue", [enemy.id], point, 4)).toEqual({});
    expect(destinationPreview(field.frame, "blue", [line.id], { x: Number.NaN, y: 3 }, 4)).toEqual({ blocked: { x: Number.NaN, y: 3 } });
  });

  it("adds a dragged facing to ground moves only", () => {
    const base: Click = { button: 2, side: "blue", ids: [line.id], point: { x: 20, y: 20 }, shift: false, queue: false, size: 4, battle: true };
    expect(resolveClick({ ...base, facing: 1.5 })).toEqual({ kind: "command",
      command: { type: "order", ids: [line.id], point: { x: 20, y: 20 }, facing: 1.5, queue: false } });
    const attack = resolveClick({ ...base, facing: 1.5, hit: enemy });
    expect(attack).toMatchObject({ kind: "command", command: { target: enemy.id } });
    expect(attack.kind === "command" && "facing" in attack.command).toBe(false);
  });

  it("says when the slowest regiment sets a group's marching pace, matching the engine", () => {
    const move = { type: "order" as const, ids: [line.id, heavy.id], point: { x: 20, y: 20 } };
    expect(marchNote(move, field.frame, "blue", id => `#${id}`)).toMatch(new RegExp(`^The group keeps the pace of #${line.id}, its slowest regiment \\(\\d\\.\\d× slower than its fastest\\)\\.$`));
    expect(marchNote({ ...move, ids: [line.id] }, field.frame, "blue")).toBe("");
    expect(marchNote({ ...move, target: enemy.id }, field.frame, "blue")).toBe("");
    expect(marchNote({ type: "hold", ids: [line.id, heavy.id] }, field.frame, "blue")).toBe("");
    const fresh = battle(["line", "heavy"], ["line", "pike"]);
    expect(fresh.dispatch(move, "blue")).toBe(true);
    const paces = fresh.frame.units.filter(unit => move.ids.includes(unit.id)).map(unit => unit.orders[0]?.pace);
    expect(paces[0]).toBe(paces[1]);
    expect(paces[0]).toBe(fresh.rules[line.kind].speed);
    expect(fresh.rules[heavy.kind].speed).toBeGreaterThan(fresh.rules[line.kind].speed);
  });
});
