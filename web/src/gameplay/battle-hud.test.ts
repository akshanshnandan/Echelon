import { describe, expect, it } from "vitest";
import { battleNotices, casualties, clock, keyMoments, regimentState, survival } from "./battle-hud";
import type { Event, Unit } from "./field";

const unit = (id: number, side: "blue" | "red", patch: Partial<Unit> = {}): Unit => ({
  id, side, kind: "line", x: 0, y: 0, facing: 0, alive: 100, killed: 0, wounded: 0, inflictedKilled: 0,
  inflictedWounded: 0, morale: 90, ammo: 20, ready: 0, routing: false, rallied: 0, routed: 0, momentum: 0,
  lastMove: -10, orders: [], ...patch,
});
const battle = { tick: 100, phase: "battle" as const };
const name = (u: Unit) => `Line ${u.id}`;
const event = (id: number, tick: number, type: string, unitId?: number): Event => ({ id, tick, type, unit: unitId });

describe("battle HUD regiment state", () => {
  it("formats battle time as minutes and seconds", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(5 * 75)).toBe("1:15");
  });

  it("reports the most urgent state first", () => {
    expect(regimentState(unit(0, "blue", { alive: 0, routing: true }), battle, "routing").label).toBe("Destroyed");
    expect(regimentState(unit(0, "blue", { routing: true, morale: 10 }), battle, "charging").label).toBe("Routing");
    expect(regimentState(unit(0, "blue", { morale: 30 }), { tick: 0, phase: "deploy" }).label).toBe("Deploying");
    expect(regimentState(unit(0, "blue", { morale: 40 }), battle, "charging")).toEqual({ label: "Wavering", tone: "warning" });
    expect(regimentState(unit(0, "blue"), battle, "charging").label).toBe("Charging");
    expect(regimentState(unit(0, "blue"), battle, "withdrawing").label).toBe("Withdrawing");
    expect(regimentState(unit(0, "blue"), battle, "reloading")).toEqual({ label: "Engaged", tone: "engaged" });
    expect(regimentState(unit(0, "blue"), battle, "exhausted").label).toBe("Exhausted");
  });

  it("distinguishes moving from holding", () => {
    expect(regimentState(unit(0, "blue", { lastMove: 99 }), battle, null).label).toBe("Moving");
    expect(regimentState(unit(0, "blue", { orders: [{ x: 4, y: 4 } as never] }), battle, null).label).toBe("Moving");
    expect(regimentState(unit(0, "blue", { lastMove: 50 }), battle, "holding")).toEqual({ label: "Holding", tone: "steady" });
  });
});

describe("battle notices", () => {
  const units = [unit(0, "blue"), unit(1, "red")];

  it("words events from the player's side", () => {
    const events = [event(1, 95, "route", 0), event(2, 96, "route", 1), event(3, 97, "rally", 0)];
    expect(battleNotices(events, units, 100, name, 4, 5)).toEqual([
      { id: 3, tick: 97, text: "Your Line 0 rallied", tone: "good" },
      { id: 2, tick: 96, text: "Enemy Line 1 routed", tone: "good" },
      { id: 1, tick: 95, text: "Your Line 0 are routing", tone: "bad" },
    ]);
  });

  it("only shows recent past events, newest first, up to the limit", () => {
    const events = [event(1, 70, "route", 1), event(2, 90, "wavering", 0), event(3, 92, "destroyed", 1),
      event(4, 94, "order", 0), event(5, 98, "charge_hit", 0), event(6, 120, "route", 0)];
    const notices = battleNotices(events, units, 100, name, 4, 2);
    expect(notices.map(n => n.id)).toEqual([5, 3]);
    expect(battleNotices(events, units, 100, name).map(n => n.id)).toEqual([5, 3, 2]);
  });

  it("only announces the player's own earthworks", () => {
    const events = [event(1, 99, "earthwork_ready", 1), event(2, 99, "earthwork_ready", 0)];
    expect(battleNotices(events, units, 100, name).map(n => n.text)).toEqual(["Earthworks ready: Line 0"]);
  });
});

describe("after-action key moments", () => {
  const units = [unit(0, "blue"), unit(1, "red")];

  it("lists the opening, decisive events and outcome", () => {
    const events = [event(1, 0, "begin"), event(2, 10, "order", 0), event(3, 50, "route", 1), event(4, 400, "result")];
    const { moments, more } = keyMoments(events, units, name, { winner: "blue", reason: "rout" });
    expect(more).toBe(0);
    expect(moments.map(m => [m.time, m.text, m.tone])).toEqual([
      ["0:00", "Battle joined", "info"], ["0:10", "Enemy Line 1 routed", "good"], ["1:20", "Victory", "good"]]);
    expect(keyMoments(events, units, name, { winner: "red", reason: "rout" }).moments.at(-1)?.text).toBe("Defeat");
    expect(keyMoments(events, units, name, { winner: null, reason: "time" }).moments.at(-1)?.text).toBe("Battle ended");
  });

  it("caps long battles while keeping the first and last moments", () => {
    const events = [event(0, 0, "begin"), ...Array.from({ length: 12 }, (_, i) => event(i + 1, 10 + i, "route", i % 2)),
      event(99, 300, "result")];
    const { moments, more } = keyMoments(events, units, name, { winner: "blue", reason: "rout" }, 6);
    expect(moments).toHaveLength(6);
    expect(more).toBe(8);
    expect(moments[0].text).toBe("Battle joined");
    expect(moments.at(-1)?.text).toBe("Victory");
    expect(moments.slice(1, -1).map(m => m.id)).toEqual([9, 10, 11, 12]);
  });
});

describe("army outcome", () => {
  it("summarises casualties and survival", () => {
    const army = { starting: 400, survivors: 300, killed: 60, wounded: 40 };
    expect(casualties(army)).toBe(100);
    expect(survival(army)).toBe(75);
    expect(survival({ starting: 0, survivors: 0, killed: 0, wounded: 0 })).toBe(0);
  });
});
