import { describe, expect, it } from "vitest";
import { budgetFor } from "./catalog";
import { distance, type Setup } from "./field";
import { FieldV5 } from "./field-v5";
import { advance, snapshot, verify } from "./recording";
import { stableMovement, version5 } from "./rules-v5";

const setup: Setup = { size: 4, budget: budgetFor(4), difficulty: "Officer",
  blue: ["line", "line", "line"], red: ["pike"], movement: stableMovement };

describe("stable movement revision", () => {
  it("takes a persistent bypass around friendly neighbors, then settles in its original slot", () => {
    const field = new FieldV5(setup);
    Object.assign(field.unit(0)!, { x: 23, y: 30 });
    Object.assign(field.unit(1)!, { x: 22, y: 33 });
    const moving = field.unit(2)!;
    Object.assign(moving, { x: 16, y: 31.25 });
    field.dispatch({ type: "begin" });
    const goal = { x: 31, y: 31.25 };
    expect(field.dispatch({ type: "order", ids: [2], point: goal, facing: 0 })).toBe(true);
    for (let tick = 0; tick < 120 && moving.orders.length; tick++) {
      const before = moving.facing;
      field.step();
      expect(Math.abs(Math.atan2(Math.sin(moving.facing - before), Math.cos(moving.facing - before)))).toBeLessThan(.181);
      expect(distance(moving, field.unit(0)!)).toBeGreaterThanOrEqual(2.34999);
      expect(distance(moving, field.unit(1)!)).toBeGreaterThanOrEqual(2.34999);
    }
    expect(moving.orders).toHaveLength(0);
    expect(distance(moving, goal)).toBeLessThan(.23);
    const arrived = { x: moving.x, y: moving.y };
    for (let i = 0; i < 9; i++) field.step();
    expect(distance(moving, arrived)).toBe(0);
  });

  it("allows opposing pikes to engage while maintaining additional clearance", () => {
    const field = new FieldV5({ ...setup, blue: ["pike"] });
    const a = field.unit(0)!, b = field.unit(1)!;
    Object.assign(a, { x: 50, y: 32, facing: 0 });
    Object.assign(b, { x: 57, y: 32, facing: Math.PI });
    field.dispatch({ type: "begin" });
    field.dispatch({ type: "order", ids: [0], point: b, target: b.id });
    for (let i = 0; i < 40; i++) {
      field.step();
      expect(distance(a, b)).toBeGreaterThanOrEqual(2.51999);
    }
    expect(field.events.some(event => event.type === "clash")).toBe(true);
    const contact = { x: a.x, y: a.y };
    b.x += .17;
    field.step();
    expect(distance(a, contact)).toBe(0);
    b.x += .65;
    for (let i = 0; i < 6; i++) field.step();
    expect(distance(a, contact)).toBeGreaterThan(.3);
  });

  it("reproduces the new revision and the archived solver independently", () => {
    for (const movement of [undefined, stableMovement] as const) {
      const config: Setup = { ...setup, movement };
      const field = new FieldV5(config);
      field.dispatch({ type: "begin" });
      field.dispatch({ type: "advance", ids: [0, 1, 2], point: { x: 58, y: 32 } });
      const frames = [snapshot(field.frame)];
      while (field.frame.phase === "battle") {
        advance(field);
        frames.push(snapshot(field.frame));
      }
      expect(verify(config, field.actions, frames, field.events, version5)).toBe(true);
      expect(verify({ ...config, movement: movement ? undefined : stableMovement }, field.actions, frames, field.events, version5)).toBe(false);
    }
  }, 30_000);
});
