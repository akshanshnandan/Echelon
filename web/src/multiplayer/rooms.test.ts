// @vitest-environment node
import { describe, it, expect } from "vitest";
import { Rooms } from "./rooms";
import { OnlineMatch, verifyOnline } from "./match";
import { stableMovement } from "../gameplay/rules-v5";

function readyRoom(rooms: Rooms) {
  const blue = rooms.create(), red = rooms.join(blue.code);
  rooms.act(blue.code, blue.token, { type: "ready", ready: true });
  rooms.act(red.code, red.token, { type: "ready", ready: true });
  return { blue, red };
}

describe("private multiplayer", () => {
  it("isolates rooms and reserves the two seats", () => {
    const rooms = new Rooms();
    const { blue, red } = readyRoom(rooms);
    const stranger = rooms.create();
    expect(blue.code).not.toBe(stranger.code);
    expect(() => rooms.view(blue.code, stranger.token)).toThrow(/does not hold a seat/);
    expect(() => rooms.join(blue.code)).toThrow(/reserved/);
    expect(JSON.stringify(rooms.view(blue.code, blue.token))).not.toContain(red.token);
    expect(() => rooms.act(red.code, red.token, { type: "start" })).toThrow(/Only the host/);
    expect(() => rooms.act(blue.code, blue.token, { type: "army", army: ["siege", "field"] })).toThrow(/limit/);
    rooms.act(blue.code, blue.token, { type: "settings", map: "orchard", size: 8 });
    expect(rooms.view(red.code, red.token).settings).toEqual({ map: "orchard", size: 8 });
    expect(() => rooms.act(blue.code, blue.token, { type: "start" })).toThrow(/connected and ready/);
  });

  it("applies both seats' commands, detects disconnects and finishes with a verified replay", () => {
    let now = 0;
    const rooms = new Rooms(() => now);
    const { blue, red } = readyRoom(rooms);
    rooms.act(blue.code, blue.token, { type: "start" });
    const before = rooms.view(blue.code, blue.token);
    const cmd = (ids: number[], x: number, y: number) => ({ type: "command", match: 1,
      action: { type: "order", ids, point: { x, y } } });
    expect(() => rooms.act(red.code, red.token, cmd([0], 60, 32))).toThrow(/Order rejected/);
    expect(() => rooms.act(red.code, red.token, cmd([4, 0], 60, 32))).toThrow(/Order rejected/);
    rooms.act(red.code, red.token, cmd([4], 71, 51));
    rooms.act(blue.code, blue.token, cmd([0], 54, 32));
    expect(before.match?.frame.units[0].orders).toHaveLength(0);
    for (let i = 0; i < 51; i++) { now += 200; rooms.pump(); }
    expect(rooms.view(blue.code, blue.token).seats.red?.connected).toBe(false);
    expect(rooms.view(red.code, red.token).side).toBe("red");
    expect(rooms.view(blue.code, blue.token).seats.red?.connected).toBe(true);
    for (let i = 51; i < 875; i++) {
      now += 200; rooms.pump();
      if (i % 5 === 0) rooms.view(blue.code, blue.token);
    }
    const archived = rooms.replay(blue.code, blue.token);
    expect(new Set(archived.commands.map(command => command.side))).toEqual(new Set(["blue", "red"]));
    expect(archived.final).toEqual(rooms.view(red.code, red.token).match?.frame);
    expect(verifyOnline(archived).digest).toBe(archived.digest);
    expect(() => verifyOnline({ ...archived, digest: "x" })).toThrow(/mismatch/);
    rooms.act(blue.code, blue.token, { type: "lobby" });
    expect(rooms.view(red.code, red.token).match).toBeNull();
    expect(rooms.view(red.code, red.token).seats.red?.ready).toBe(false);
    rooms.act(blue.code, blue.token, { type: "ready", ready: true });
    rooms.act(red.code, red.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    expect(rooms.view(blue.code, blue.token).match?.id).toBe(2);
    expect(() => rooms.act(blue.code, blue.token, cmd([0], 54, 32))).toThrow(/no longer active/);
  }, 120_000);

  it("rejects invalid coordinates and attempts to target allies and dispatches red tactical abilities", () => {
    const match = new OnlineMatch({ size: 4, budget: 460, difficulty: "Officer", movement: stableMovement,
      blue: ["line"], red: ["elite", "light"] });
    expect(match.submit("red", { type: "order", ids: [1], point: { x: 500, y: 32 } })).toBe(false);
    expect(match.submit("red", { type: "order", ids: [1], target: 2, point: { x: 54, y: 32 } })).toBe(false);
    expect(match.submit("red", { type: "formation", ids: [1], formation: "column" })).toBe(true);
    expect(match.field.unit(1)?.pendingFormation).toBe("column");
    expect(match.submit("red", { type: "charge", ids: [2], target: 0 })).toBe(true);
    expect(match.field.unit(2)?.chargeApproach).toBe("cavalry");
  });

  it("limits commands and expires idle rooms", () => {
    let now = 0;
    const rooms = new Rooms(() => now);
    const { blue } = readyRoom(rooms);
    rooms.act(blue.code, blue.token, { type: "start" });
    const hold = { type: "command", match: 1, action: { type: "hold", ids: [0] } };
    for (let i = 0; i < 10; i++) rooms.act(blue.code, blue.token, hold);
    expect(() => rooms.act(blue.code, blue.token, hold)).toThrow(/quickly/);
    now += 30 * 60_000 + 1;
    rooms.pump();
    expect(() => rooms.view(blue.code, blue.token)).toThrow(/expired/);
  });

  it("pauses an abandoned battle without losing the reconnecting seat", () => {
    let now = 0;
    const rooms = new Rooms(() => now);
    const { blue, red } = readyRoom(rooms);
    rooms.act(blue.code, blue.token, { type: "start" });
    now += 200;
    rooms.pump();
    const tick = rooms.view(blue.code, blue.token).match!.frame.tick;
    now += 11_000;
    rooms.pump();
    now += 60_000;
    rooms.pump();
    expect(rooms.view(blue.code, blue.token).match!.frame.tick).toBe(tick);
    now += 200;
    rooms.pump();
    expect(rooms.view(red.code, red.token).match!.frame.tick).toBe(tick + 1);
  });
});
