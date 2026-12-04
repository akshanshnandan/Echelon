import { describe, expect, it } from "vitest";
import { budgetFor } from "./catalog";
import { FieldV5 } from "./field-v5";
import { advance, snapshot, verify } from "./recording";
import { version5 } from "./rules-v5";
import { generateBattlefield } from "./battlefield-generator";
import { validSetupForVersion } from "./rules-v3";

const setup = (blue: ("line" | "heavy" | "elite" | "archer")[], red: ("archer" | "line")[]) => ({
  size: 4 as const, budget: budgetFor(4), blue, red, difficulty: "Officer" as const,
  map: "crossroads" as const, doctrine: "balanced" as const,
});

describe("experimental charge approach", () => {
  it("prepares a distant column bayonet charge without spending energy, then hits a stationary target", () => {
    const config = setup(["line"], ["archer"]);
    const field = new FieldV5(config);
    field.dispatch({ type: "begin" });
    const infantry = field.unit(0)!, enemy = field.unit(1)!;
    enemy.x = infantry.x + 13;
    enemy.y = infantry.y;
    enemy.ready = 100;
    expect(field.dispatch({ type: "formation", ids: [0], formation: "column" })).toBe(true);
    for (let i = 0; i < 8; i++) field.step();
    expect(infantry.formation).toBe("column");
    const energy = infantry.energy;
    expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(true);
    expect(infantry.chargeApproach).toBe("bayonet");
    expect(infantry.energy).toBe(energy);
    expect(infantry.bayonetReady).toBe(0);
    for (let i = 0; i < 140 && !field.events.some(event => event.type === "bayonet_hit"); i++) field.step();
    expect(field.events.some(event => event.type === "bayonet")).toBe(true);
    expect(field.events.some(event => event.type === "bayonet_hit")).toBe(true);
    expect(infantry.bayonetReady).toBeGreaterThan(0);
  });

  it("tracks a moving target and cancels preparation without a cooldown", () => {
    const field = new FieldV5(setup(["line"], ["archer"]));
    field.dispatch({ type: "begin" });
    const infantry = field.unit(0)!, enemy = field.unit(1)!;
    enemy.x = infantry.x + 16;
    enemy.y = infantry.y;
    expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(true);
    enemy.y += 6;
    field.step();
    expect(infantry.chargeApproach).toBe("bayonet");
    expect(infantry.orders[0].target).toBe(enemy.id);
    expect(field.dispatch({ type: "cancel", ids: [0] })).toBe(true);
    expect(infantry.chargeApproach).toBeNull();
    expect(infantry.bayonetReady).toBe(0);
    expect(field.events.some(event => event.type === "charge_cancel")).toBe(true);
  });

  it("activates against a moving target after the approach catches up", () => {
    const field = new FieldV5(setup(["line"], ["archer"]));
    field.dispatch({ type: "begin" });
    const infantry = field.unit(0)!, enemy = field.unit(1)!;
    Object.assign(enemy, { x: infantry.x + 13, y: infantry.y, ready: 100 });
    expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(true);
    enemy.x -= 1;
    for (let i = 0; i < 130 && !field.events.some(event => event.type === "bayonet_hit"); i++) field.step();
    expect(field.events.some(event => event.type === "bayonet_hit")).toBe(true);
  });

  it("reports a missed charge against a target that escapes during execution", () => {
    const field = new FieldV5(setup(["line"], ["archer"]));
    field.dispatch({ type: "begin" });
    const infantry = field.unit(0)!, enemy = field.unit(1)!;
    enemy.x = infantry.x + 8;
    enemy.y = infantry.y;
    enemy.ready = 100;
    expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(true);
    enemy.y += 16;
    for (let i = 0; i < 20; i++) field.step();
    expect(field.events.some(event => event.type === "charge_failed")).toBe(true);
    expect(field.events.some(event => event.type === "bayonet_hit")).toBe(false);
  });

  it("prepares cavalry at distance and rejects ineligible charges atomically", () => {
    const field = new FieldV5(setup(["heavy"], ["archer"]));
    field.dispatch({ type: "begin" });
    const cavalry = field.unit(0)!, enemy = field.unit(1)!;
    enemy.x = cavalry.x + 14;
    enemy.y = cavalry.y;
    enemy.ready = 100;
    const energy = cavalry.energy;
    expect(field.dispatch({ type: "charge", ids: [0], target: 1 })).toBe(true);
    expect(cavalry.chargeApproach).toBe("cavalry");
    expect(cavalry.energy).toBe(energy);
    expect(cavalry.chargeReady).toBe(0);
    for (let i = 0; i < 110 && !field.events.some(event => event.type === "charge_hit"); i++) field.step();
    expect(field.events.some(event => event.type === "charge")).toBe(true);
    expect(field.events.some(event => event.type === "charge_hit")).toBe(true);
    const before = structuredClone(cavalry);
    expect(field.dispatch({ type: "charge", ids: [0], target: 1 })).toBe(false);
    expect(cavalry).toEqual(before);
  });

  it("never raises morale when a nearby ally routes", () => {
    const field = new FieldV5(setup(["line", "line"], ["line"]));
    field.dispatch({ type: "begin" });
    const routed = field.unit(0)!, friend = field.unit(1)!, enemy = field.unit(2)!;
    Object.assign(routed, { x: enemy.x - 8, y: enemy.y, facing: 0, morale: 25, ready: 100 });
    Object.assign(friend, { x: routed.x, y: routed.y + 5, morale: 26, ready: 100 });
    enemy.facing = Math.PI;
    field.step();
    expect(routed.routing).toBe(true);
    expect(friend.morale).toBeLessThanOrEqual(26);
  });

  it("verifies its own replay without changing v4 replay selection", () => {
    const config = setup(["line"], ["archer"]);
    const field = new FieldV5(config);
    field.dispatch({ type: "begin" });
    const frames = [snapshot(field.frame)];
    while (field.frame.phase === "battle") { advance(field); frames.push(snapshot(field.frame)); }
    expect(verify(config, field.actions, frames, field.events, version5)).toBe(true);
  });

  it("uses a generated map in simulation and rejects invalid seeds", () => {
    const generated = { seed: 72013, archetype: "river" as const };
    const config = { ...setup(["line"], ["archer"]), generated };
    expect(validSetupForVersion(config, version5)).toBe(true);
    expect(new FieldV5(config).ground).toEqual(generateBattlefield(4, generated));
    expect(validSetupForVersion({ ...config, generated: { ...generated, seed: -1 } }, version5)).toBe(false);
  });

  it("scores three strategic points and elimination independently", () => {
    const multiple = new FieldV5({ ...setup(["line"], ["archer"]), mode: "multiple" });
    multiple.dispatch({ type: "begin" });
    multiple.frame.units[0].x = 54;
    multiple.frame.units[0].y = 32;
    multiple.frame.units[1].x = 96;
    multiple.step();
    expect(multiple.frame.objectives).toEqual([null, "blue", null]);
    expect(multiple.frame.control.blue).toBe(1);
    const elimination = new FieldV5({ ...setup(["line"], ["archer"]), mode: "elimination" });
    elimination.dispatch({ type: "begin" });
    elimination.frame.units[0].x = 54;
    elimination.step();
    expect(elimination.frame.control.blue).toBe(0);
    expect(elimination.frame.objectives).toEqual([]);
    elimination.frame.units[1].routing = true;
    elimination.step();
    expect(elimination.frame.result?.winner).toBe("blue");
  });

  it("keeps faction choice independent of doctrine and validates special regiments", () => {
    const config = { ...setup(["elite", "line"], ["archer"]), blueFaction: "france" as const,
      redFaction: "britain" as const, doctrine: "defensive" as const,
      blueSpecial: ["guard" as const, null], redSpecial: ["rifles" as const] };
    expect(validSetupForVersion(config, version5)).toBe(true);
    const field = new FieldV5(config);
    expect(field.unit(0)).toMatchObject({ faction: "france", special: "guard", alive: 100, morale: 120 });
    expect(field.unit(2)).toMatchObject({ faction: "britain", special: "rifles", ammo: 19 });
    expect(validSetupForVersion({ ...config, blueFaction: "prussia" }, version5)).toBe(false);
    expect(validSetupForVersion({ ...config, blueSpecial: ["rifles"] }, version5)).toBe(false);
  });

  it("turns gradually even when a movement order reaches its destination", () => {
    const field = new FieldV5(setup(["line"], ["archer"]));
    field.dispatch({ type: "begin" });
    const unit = field.unit(0)!;
    const facing = unit.facing;
    field.dispatch({ type: "order", ids: [0], point: { x: unit.x, y: unit.y }, facing: Math.PI });
    field.step();
    expect(Math.abs(unit.facing - facing)).toBeLessThan(.2);
    expect(unit.orders).toHaveLength(1);
  });

  it("keeps 25v25 experimental and unavailable to historical validators", () => {
    const blue = Array.from({ length: 25 }, () => "line" as const);
    const config = { ...setup(blue, blue), size: 25 as const, budget: budgetFor(25) };
    expect(validSetupForVersion(config, version5)).toBe(true);
    expect(validSetupForVersion(config, "field-command-v3")).toBe(false);
    expect(new FieldV5(config).frame.units).toHaveLength(50);
  });

  it("keeps group spacing on advance, then accepts hold and ranged skirmish", () => {
    const field = new FieldV5(setup(["line", "archer"], ["line"]));
    field.dispatch({ type: "begin" });
    const destination = { x: 50, y: 32 };
    expect(field.dispatch({ type: "advance", ids: [0, 1], point: destination })).toBe(true);
    expect(field.unit(0)!.orders[0].point).not.toEqual(field.unit(1)!.orders[0].point);
    expect(field.unit(0)!.orders[0].pace).toBe(field.unit(1)!.orders[0].pace);
    expect(field.dispatch({ type: "skirmish", ids: [0, 1] })).toBe(false);
    expect(field.unit(0)!.stance).toBe("advance");
    expect(field.dispatch({ type: "hold", ids: [0, 1] })).toBe(true);
    expect(field.unit(0)!.orders).toEqual([]);
    expect(field.unit(0)!.stance).toBe("hold");
    expect(field.dispatch({ type: "skirmish", ids: [1] })).toBe(true);
    expect(field.unit(1)!.stance).toBe("skirmish");
  });

  it("bounds earthwork preparation and loses protection on movement", () => {
    const field = new FieldV5(setup(["line", "line"], ["archer"]));
    field.dispatch({ type: "begin" });
    expect(field.dispatch({ type: "entrench", ids: [0] })).toBe(true);
    expect(field.frame.defenseBudget?.blue).toBe(0);
    const before = structuredClone(field.unit(1));
    expect(field.dispatch({ type: "entrench", ids: [1] })).toBe(false);
    expect(field.unit(1)).toEqual(before);
    for (let i = 0; i < 20; i++) field.step();
    expect(field.unit(0)!.entrenched).toBe(true);
    expect(field.dispatch({ type: "order", ids: [0], point: { x: field.unit(0)!.x + 5, y: field.unit(0)!.y } })).toBe(true);
    field.step();
    expect(field.unit(0)!.entrenched).toBe(false);
    expect(field.events.some(event => event.type === "earthwork_abandoned")).toBe(true);
  });

  it("rejects a cavalry charge from marsh without consuming stamina or cooldown", () => {
    const field = new FieldV5({ ...setup(["heavy"], ["archer"]), generated: { seed: 23, archetype: "marshland" } });
    field.dispatch({ type: "begin" });
    const cavalry = field.unit(0)!, enemy = field.unit(1)!;
    cavalry.x = field.ground.find(patch => patch.kind === "marsh")!.x;
    cavalry.y = field.ground.find(patch => patch.kind === "marsh")!.y;
    enemy.x = cavalry.x + 5;
    enemy.y = cavalry.y;
    const energy = cavalry.energy, ready = cavalry.chargeReady;
    expect(field.dispatch({ type: "charge", ids: [0], target: 1 })).toBe(false);
    expect(cavalry.energy).toBe(energy);
    expect(cavalry.chargeReady).toBe(ready);
  });

  it("cancels an active bayonet burst without refunding its spent energy or cooldown", () => {
    const field = new FieldV5(setup(["line"], ["archer"]));
    field.dispatch({ type: "begin" });
    const unit = field.unit(0)!, enemy = field.unit(1)!;
    enemy.x = unit.x + 5;
    enemy.y = unit.y;
    expect(field.dispatch({ type: "bayonet", ids: [0], target: 1 })).toBe(true);
    const spent = unit.energy, ready = unit.bayonetReady;
    expect(field.dispatch({ type: "hold", ids: [0] })).toBe(true);
    expect(unit.bayonetUntil).toBe(field.frame.tick);
    expect(unit.energy).toBe(spent);
    expect(unit.bayonetReady).toBe(ready);
    expect(field.events.some(event => event.type === "charge_cancel")).toBe(true);
  });
});
