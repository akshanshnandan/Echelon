import { describe, expect, it } from "vitest";
import { draft, budgetFor, type Size } from "./catalog";
import { centerOf, distance, type Setup } from "./field";
import { FieldV3 } from "./field-v3";
import { FieldV4 } from "./field-v4";
import { commandV4 } from "./commander-v4";
import { advance, readRecording, snapshot, verify } from "./recording";
import { engagementSector, turnToward, version4 } from "./rules-v4";

const setup = (blue: Setup["blue"], red: Setup["red"], size: Size = 4): Setup => ({
  size, budget: budgetFor(size), blue, red, difficulty: "Officer", map: "crossroads", doctrine: "balanced",
});

describe("experimental Field Command v4", () => {
  it("classifies front, flank and rear and turns by a bounded angle", () => {
    const target = { x: 10, y: 10, facing: 0 };
    expect(engagementSector(target, { x: 15, y: 10 })).toBe("front");
    expect(engagementSector(target, { x: 10, y: 15 })).toBe("flank");
    expect(engagementSector(target, { x: 5, y: 10 })).toBe("rear");
    expect(turnToward(0, Math.PI, 0.13)).toBeCloseTo(0.13);
    const field = new FieldV4(setup(["line"], ["archer"]));
    field.dispatch({ type: "begin" });
    const unit = field.unit(0)!;
    const before = { x: unit.x, y: unit.y };
    field.dispatch({ type: "order", ids: [0], point: { x: 3, y: unit.y } });
    field.step();
    expect(distance(unit, before)).toBe(0);
    expect(Math.abs(unit.facing)).toBeLessThan(0.2);
    for (let i = 0; i < 25; i++) field.step();
    expect(unit.x).toBeLessThan(before.x);
  });

  it("makes rear and flank attacks progressively more damaging without changing v3", () => {
    const hit = (facing: number, experimental = true) => {
      const field = experimental ? new FieldV4(setup(["line"], ["archer"])) : new FieldV3(setup(["line"], ["archer"]));
      field.dispatch({ type: "begin" });
      const source = field.frame.units[0], target = field.frame.units[1];
      Object.assign(target, { x: source.x + 8, y: source.y, facing, ready: 100 });
      field.step();
      return { losses: target.killed + target.wounded, morale: target.morale };
    };
    const front = hit(Math.PI), flank = hit(Math.PI / 2), rear = hit(0);
    expect(front.losses).toBeLessThan(flank.losses);
    expect(flank.losses).toBeLessThan(rear.losses);
    expect(front.morale).toBeGreaterThan(flank.morale);
    expect(flank.morale).toBeGreaterThan(rear.morale);
    expect(hit(Math.PI, false).losses).toBeGreaterThan(0);
    expect(new FieldV3(setup(["line"], ["archer"])) .frame.units[0]).not.toHaveProperty("formation");
  });

  it("transitions line, column and square with different mobility and protection", () => {
    const field = new FieldV4(setup(["line"], ["light"]));
    field.dispatch({ type: "begin" });
    const infantry = field.unit(0)!;
    expect(field.dispatch({ type: "formation", ids: [0], formation: "column" })).toBe(true);
    expect(field.dispatch({ type: "formation", ids: [0], formation: "square" })).toBe(false);
    for (let i = 0; i < 8; i++) field.step();
    expect(infantry.formation).toBe("column");
    expect(infantry.pendingFormation).toBeNull();
    expect(field.dispatch({ type: "formation", ids: [0], formation: "square" })).toBe(true);
    for (let i = 0; i < 14; i++) field.step();
    expect(infantry.formation).toBe("square");
    const before = { x: infantry.x, y: infantry.y };
    field.dispatch({ type: "order", ids: [0], point: { x: 25, y: infantry.y } });
    for (let i = 0; i < 8; i++) field.step();
    expect(distance(infantry, before)).toBe(0);
    expect(field.dispatch({ type: "formation", ids: [0], formation: "line" })).toBe(true);
    for (let i = 0; i < 14; i++) field.step();
    expect(infantry.formation).toBe("line");
    expect(field.events.filter(event => event.type === "formation_ready")).toHaveLength(3);
  });

  it("makes square resist mounted shock and column vulnerable to volleys", () => {
    const incoming = (enemy: "heavy" | "line", formation: "line" | "column" | "square") => {
      const field = new FieldV4(setup(["line"], [enemy]));
      field.dispatch({ type: "begin" });
      const defender = field.unit(0)!, attacker = field.unit(1)!;
      if (formation !== "line") {
        expect(field.dispatch({ type: "formation", ids: [0], formation })).toBe(true);
        for (let i = 0; i < (formation === "square" ? 14 : 8); i++) field.step();
      }
      Object.assign(attacker, { x: defender.x + (enemy === "heavy" ? 2.8 : 8), y: defender.y,
        facing: Math.PI, ready: 0 });
      defender.ready = 100;
      if (enemy === "heavy") expect(field.commandCharge("red", [1], 0)).toBe(true);
      field.step();
      return defender.killed + defender.wounded;
    };
    expect(incoming("heavy", "square")).toBeLessThan(incoming("heavy", "line"));
    expect(incoming("line", "column")).toBeGreaterThan(incoming("line", "line"));
  });

  it("gives bayonets a single melee hit, energy cost and cooldown, with pike counterplay", () => {
    const charge = (enemyKind: "archer" | "pike") => {
      const field = new FieldV4(setup(["line"], [enemyKind]));
      field.dispatch({ type: "begin" });
      const infantry = field.unit(0)!, target = field.unit(1)!;
      Object.assign(target, { x: infantry.x + 2.7, y: infantry.y, facing: Math.PI, ready: 100 });
      const ammo = infantry.ammo;
      expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(true);
      expect(infantry.energy).toBe(65);
      expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(false);
      field.step();
      expect(field.events.filter(event => event.type === "bayonet_hit")).toHaveLength(1);
      expect(infantry.ammo).toBe(ammo);
      expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(false);
      return target.killed + target.wounded;
    };
    expect(charge("archer")).toBeGreaterThan(charge("pike"));
    const field = new FieldV4(setup(["line"], ["archer"]));
    field.dispatch({ type: "begin" });
    expect(field.dispatch({ type: "formation", ids: [0], formation: "square" })).toBe(true);
    expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(false);
  });

  it("rejects mixed or malformed formation groups without a partial change", () => {
    const field = new FieldV4(setup(["line", "pike"], ["archer"]));
    field.dispatch({ type: "begin" });
    const before = structuredClone(field.frame);
    expect(field.dispatch({ type: "formation", ids: [0, 1], formation: "square" })).toBe(false);
    expect(field.dispatch({ type: "formation", ids: [0, 0], formation: "column" })).toBe(false);
    expect(field.frame).toEqual(before);
  });

  it("limits local route shock so one routed neighbor cannot cause another route", () => {
    const field = new FieldV4(setup(["archer", "line"], ["line"]));
    field.dispatch({ type: "begin" });
    const victim = field.unit(0)!, friend = field.unit(1)!, attacker = field.unit(2)!;
    Object.assign(victim, { x: attacker.x - 8, y: attacker.y, facing: 0, morale: 25, ready: 100 });
    Object.assign(friend, { x: victim.x, y: victim.y + 5, morale: 29, ready: 100 });
    attacker.facing = Math.PI;
    field.step();
    expect(victim.routing).toBe(true);
    expect(friend.morale).toBeGreaterThanOrEqual(27);
    expect(friend.routing).toBe(false);
  });

  it("prioritizes the objective over distant cavalry and retains stable orders", () => {
    const field = new FieldV4(setup(["light"], ["line", "pike", "field"]));
    field.dispatch({ type: "begin" });
    const cavalry = field.unit(0)!, infantry = field.unit(1)!;
    cavalry.y = 3;
    commandV4(field, "red");
    expect(infantry.orders[0].target).toBeUndefined();
    expect(infantry.pendingFormation).toBe("column");
    expect(distance(infantry.orders[0].point, centerOf(4))).toBeLessThan(15);
    const first = structuredClone(infantry.orders);
    field.frame.tick = 30;
    commandV4(field, "red");
    expect(infantry.orders).toEqual(first);
    const gun = field.unit(3)!;
    expect(gun.orders.length).toBeGreaterThan(0);
  });

  it("uses distinct aggressive, balanced and defensive center positions", () => {
    const positions = (["aggressive", "balanced", "defensive"] as const).map(doctrine => {
      const field = new FieldV4({ ...setup(["archer"], ["line"]), doctrine });
      field.dispatch({ type: "begin" });
      commandV4(field, "red");
      return field.unit(1)!.orders[0].point.x;
    });
    expect(positions[0]).toBeLessThan(positions[1]);
    expect(positions[1]).toBeLessThan(positions[2]);
  });

  it.each([4, 8, 15] as const)("replays a complete %iv%i experimental match deterministically", (size) => {
    const config = setup(draft("Vanguard", size), draft("Bulwark", size), size);
    const field = new FieldV4(config);
    field.dispatch({ type: "begin" });
    const frames = [snapshot(field.frame)];
    while (field.frame.phase === "battle") {
      advance(field);
      frames.push(snapshot(field.frame));
    }
    expect(verify(config, field.actions, frames, field.events, version4)).toBe(true);
    if (size === 4) expect(readRecording(JSON.stringify({ version: version4, setup: config, actions: field.actions,
      frames, events: field.events })).version).toBe(version4);
  }, 30_000);
});
