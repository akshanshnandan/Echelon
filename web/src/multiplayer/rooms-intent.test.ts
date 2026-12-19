// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Rooms } from "./rooms";
import type { UnitV5 } from "../gameplay/rules-v5";

function battle() {
  let now = 0;
  const rooms = new Rooms(() => now);
  const blue = rooms.create(), red = rooms.join(blue.code);
  rooms.act(blue.code, blue.token, { type: "settings", size: 8, map: "crossroads" });
  for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
  rooms.act(blue.code, blue.token, { type: "start" });
  const advance = (ms: number) => { now += ms; rooms.pump(); };
  return { rooms, blue, red, advance };
}

describe("multiplayer views hide enemy intent", () => {
  it("filters both seats' initial and reconnected snapshots and rejects opposing orders", () => {
    const { rooms, blue, red, advance } = battle();
    const first = rooms.view(blue.code, blue.token).match!.frame;
    const blueIds = first.units.filter(unit => unit.side === "blue").map(unit => unit.id);
    const redIds = first.units.filter(unit => unit.side === "red").map(unit => unit.id);
    const point = { x: 50, y: 40 };
    rooms.act(blue.code, blue.token, { type: "command", match: 1, action: { type: "order", ids: blueIds, point } });
    rooms.act(red.code, red.token, { type: "command", match: 1, action: { type: "order", ids: redIds, point } });

    const check = () => {
      for (const [seat, enemy] of [[blue, "red"], [red, "blue"]] as const) {
        const visible = rooms.view(seat.code, seat.token).match!.frame;
        expect(visible.units.filter(unit => unit.side === enemy).every(unit => unit.orders.length === 0)).toBe(true);
        expect(visible.units.filter(unit => unit.side !== enemy && unit.alive).some(unit => unit.orders.length > 0)).toBe(true);
      }
    };
    check(); // the first battle snapshot, including the HTTP action response
    expect(() => rooms.act(blue.code, blue.token,
      { type: "command", match: 1, action: { type: "order", ids: redIds, point } }))
      .toThrow("Order rejected by the battlefield");
    advance(200);
    check(); // a later poll or reconnect with the original seat credential
  });

  it("hides the opponent's orders and charge targets during the battle but not after it", () => {
    const { rooms, blue, red, advance } = battle();
    const frame = rooms.view(red.code, red.token).match!.frame;
    const redIds = frame.units.filter(unit => unit.side === "red").map(unit => unit.id);
    rooms.act(red.code, red.token, { type: "command", match: 1, action: { type: "order", ids: redIds, point: { x: 70, y: 40 } } });
    const cavalry = frame.units.find(unit => unit.side === "red" && (unit.kind === "light" || unit.kind === "heavy"))!;
    const far = frame.units.filter(unit => unit.side === "blue").sort((a, b) =>
      Math.hypot(b.x - cavalry.x, b.y - cavalry.y) - Math.hypot(a.x - cavalry.x, a.y - cavalry.y))[0];
    rooms.act(red.code, red.token, { type: "command", match: 1, action: { type: "charge", ids: [cavalry.id], target: far.id } });
    const own = rooms.view(red.code, red.token).match!.frame;
    expect(own.units.filter(unit => unit.side === "red" && unit.alive).every(unit => unit.orders.length > 0)).toBe(true);
    expect((own.units.find(unit => unit.id === cavalry.id) as UnitV5).chargeApproachTarget).toBe(far.id);
    const prepare = (events: { type: string; unit?: number }[]) => events.find(event => event.type === "charge_prepare" && event.unit === cavalry.id);
    expect(prepare(rooms.view(red.code, red.token).match!.events)).toMatchObject({ target: far.id });
    const seenMatch = rooms.view(blue.code, blue.token).match!;
    // The enemy may see that a regiment is preparing a charge, but not whom it will charge.
    expect(prepare(seenMatch.events)).toBeDefined();
    expect(seenMatch.events.filter(event => event.type === "charge_prepare" && event.unit !== undefined && redIds.includes(event.unit))
      .every(event => event.target === undefined)).toBe(true);
    const seen = seenMatch.frame;
    expect(seen.units.filter(unit => unit.side === "red").every(unit => unit.orders.length === 0)).toBe(true);
    expect((seen.units.find(unit => unit.id === cavalry.id) as UnitV5).chargeApproachTarget).toBeNull();
    // Positions, strength and visible activity are shared; the server itself still holds the true orders.
    expect(seen.units.map(unit => [unit.x, unit.y, unit.alive, unit.facing])).toEqual(own.units.map(unit => [unit.x, unit.y, unit.alive, unit.facing]));
    expect(rooms.view(red.code, red.token).match!.frame.units.filter(unit => unit.side === "red" && unit.alive)
      .every(unit => unit.orders.length > 0)).toBe(true);
    for (let i = 0; i < 1500 && rooms.view(blue.code, blue.token).match!.frame.phase === "battle"; i++) {
      advance(200);
      if (i % 20 === 0) rooms.view(red.code, red.token);
    }
    // After the result both seats see the full frame, identical to the verified replay.
    const result = rooms.view(blue.code, blue.token).match!.frame;
    expect(result.phase).toBe("result");
    expect(result).toEqual(rooms.replay(blue.code, blue.token).final);
  }, 30_000);
});
