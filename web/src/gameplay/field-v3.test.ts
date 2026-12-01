import { describe, expect, it } from "vitest";
import { FieldV3 } from "./field-v3";
import { inspectUnit, version3, type UnitV3 } from "./rules-v3";
import { advance, snapshot, verify } from "./recording";
import { commandV3 } from "./commander-v3";
import type { Setup } from "./field";

const setup: Setup = { size: 8, budget: 920, blue: ["light", "line"],
  red: ["pike", "field", "archer"], difficulty: "Officer", map: "crossroads" };

describe("Field Command v3", () => {
  it("deploys asymmetric armies with dense IDs and reconstructs a complete recording", () => {
    const field = new FieldV3(setup);
    expect(field.frame.units.map(unit => unit.id)).toEqual([0, 1, 2, 3, 4]);
    expect(field.frame.units.map(unit => unit.side)).toEqual(["blue", "blue", "red", "red", "red"]);
    expect(field.dispatch({ type: "begin" })).toBe(true);
    expect(field.dispatch({ type: "charge", ids: [0], target: 4 })).toBe(true);
    expect(field.dispatch({ type: "withdraw", ids: [1], point: { x: 4, y: 20 } })).toBe(true);
    const frames = [snapshot(field.frame)];
    for (let tick = 0; tick < 1050 && field.frame.phase === "battle"; tick++) {
      advance(field);
      frames.push(snapshot(field.frame));
    }
    expect(field.frame.phase).toBe("result");
    expect(verify(setup, field.actions, frames, field.events, version3)).toBe(true);
    for (const unit of field.frame.units) {
      const people = field.rules[unit.kind].people;
      expect(unit.alive + unit.killed + unit.wounded).toBe(people);
    }
  });

  it("charges only when ready and prevents spam or passive momentum bonuses", () => {
    const field = new FieldV3(setup);
    field.dispatch({ type: "begin" });
    const cavalry = field.unit(0)!;
    const target = field.unit(4)!;
    target.x = cavalry.x + 3;
    target.y = cavalry.y;
    cavalry.momentum = 7;
    expect(field.dispatch({ type: "charge", ids: [0], target: 4 })).toBe(true);
    expect(cavalry.energy).toBe(70);
    expect(field.dispatch({ type: "charge", ids: [0], target: 4 })).toBe(false);
    field.step();
    expect(field.events.some(event => event.type === "charge_hit")).toBe(true);
    expect(field.dispatch({ type: "charge", ids: [0], target: 4 })).toBe(false);
    expect(inspectUnit(cavalry, version3, field.frame.tick).chargeReady).toBe(false);
  });

  it("withdraws as a group without extending vulnerability by resending", () => {
    const field = new FieldV3(setup);
    field.dispatch({ type: "begin" });
    const order = { type: "withdraw" as const, ids: [0, 1], point: { x: 6, y: 30 } };
    expect(field.dispatch(order)).toBe(true);
    const first = (field.unit(0) as UnitV3).withdrawalUntil;
    expect(field.unit(0)?.activity).toBe("withdrawing");
    expect(field.dispatch(order)).toBe(true);
    expect(field.unit(0)?.withdrawalUntil).toBe(first);
    field.step();
    expect(field.dispatch(order)).toBe(true);
    expect(field.unit(0)?.withdrawalUntil).toBe(first);
    const gap = field.unit(1)!.orders[0].point.y - field.unit(0)!.orders[0].point.y;
    expect(gap).toBeCloseTo(field.unit(1)!.y - field.unit(0)!.y);
    for (let i = 0; i < 5; i++) field.step();
    expect(field.unit(0)!.energy).toBeLessThan(100);
  });

  it("accepts one formation per side and rejects malformed tactical orders without mutation", () => {
    const field = new FieldV3({ ...setup, blue: ["heavy"], red: ["pike"] });
    expect(field.frame.units.map(unit => unit.id)).toEqual([0, 1]);
    field.dispatch({ type: "begin" });
    const before = structuredClone(field.frame);
    expect(field.dispatch({ type: "charge", ids: [0, 0], target: 1 })).toBe(false);
    expect(field.dispatch({ type: "withdraw", ids: [0], point: { x: Number.NaN, y: 8 } })).toBe(false);
    expect(field.dispatch({ type: "withdraw", ids: [0], point: undefined as never })).toBe(false);
    expect(field.dispatch({ type: "charge", ids: [0], target: 0 })).toBe(false);
    expect(field.frame).toEqual(before);
  });

  it("rewards a valid charge once, respects frontal pikes, and recovers energy at rest", () => {
    const impact = (kind: "pike" | "archer", charged: boolean) => {
      const field = new FieldV3({ ...setup, blue: ["heavy"], red: [kind] });
      field.dispatch({ type: "begin" });
      const cavalry = field.unit(0)!;
      const enemy = field.unit(1)!;
      Object.assign(enemy, { x: cavalry.x + 2.8, y: cavalry.y, facing: Math.PI });
      if (charged) expect(field.dispatch({ type: "charge", ids: [0], target: 1 })).toBe(true);
      field.step();
      return enemy.killed + enemy.wounded;
    };
    expect(impact("archer", true)).toBeGreaterThan(impact("archer", false));
    expect(impact("pike", true)).toBeLessThan(impact("archer", true));
    const field = new FieldV3({ ...setup, blue: ["heavy"], red: ["pike"] });
    field.dispatch({ type: "begin" });
    field.unit(0)!.energy = 40;
    field.step();
    expect(field.unit(0)!.energy).toBeGreaterThan(40);
  });

  it("lets the scripted general use eligible charges", () => {
    const field = new FieldV3({ ...setup, blue: ["archer"], red: ["light"] });
    field.dispatch({ type: "begin" });
    const blue = field.unit(0)!;
    const red = field.unit(1)!;
    red.x = blue.x + 6;
    red.y = blue.y;
    commandV3(field, "red");
    expect(red.chargeReady).toBeGreaterThan(0);
    expect(field.events.some(event => event.type === "charge" && event.unit === 1)).toBe(true);
  });
});
