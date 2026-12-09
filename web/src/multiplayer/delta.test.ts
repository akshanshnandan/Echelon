// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applyDelta, diffView } from "./delta";
import type { RoomView } from "./protocol";
import { Rooms } from "./rooms";

const json = (value: unknown) => JSON.parse(JSON.stringify(value));

describe("multiplayer view deltas", () => {
  it("reproduces every per-seat view exactly through lobby, battle and result", () => {
    let now = 0;
    const rooms = new Rooms(() => now);
    const blue = rooms.create();
    const views: Record<"blue" | "red", RoomView[]> = { blue: [], red: [] };
    const seats: Partial<Record<"blue" | "red", { code: string; token: string }>> = { blue };
    const snap = () => { for (const side of ["blue", "red"] as const) if (seats[side]) views[side].push(rooms.view(seats[side]!.code, seats[side]!.token)); };
    snap();
    seats.red = rooms.join(blue.code); snap();
    rooms.act(blue.code, blue.token, { type: "settings", size: 8, map: "orchard" }); snap();
    for (const seat of [blue, seats.red]) { rooms.act(seat.code, seat.token, { type: "ready", ready: true }); snap(); }
    rooms.act(blue.code, blue.token, { type: "start" }); snap();
    const frame = rooms.view(blue.code, blue.token).match!.frame;
    for (const side of ["blue", "red"] as const) {
      const ids = frame.units.filter(unit => unit.side === side).map(unit => unit.id);
      const enemy = frame.units.find(unit => unit.side !== side)!;
      rooms.act(blue.code, seats[side]!.token, { type: "command", match: 1, action: { type: "order", ids, point: { x: enemy.x, y: enemy.y } } });
    }
    snap();
    for (let i = 0; i < 2000 && rooms.view(blue.code, blue.token).match!.frame.phase !== "result"; i++) { now += 200; rooms.pump(); snap(); }
    expect(views.blue.at(-1)!.match!.frame.phase).toBe("result");
    rooms.act(blue.code, blue.token, { type: "lobby" }); snap();

    let full = 0, patched = 0;
    for (const side of ["blue", "red"] as const) {
      const list = views[side];
      let held = json(list[0]);
      for (let i = 1; i < list.length; i++) {
        const delta = diffView(held, list[i]);
        if (delta) held = applyDelta(held, json(delta));
        expect(json(held)).toEqual(json(list[i]));
        full += JSON.stringify(list[i]).length; patched += JSON.stringify(delta ?? {}).length;
      }
    }
    // Deltas are what makes push cheaper than re-sending the view every tick.
    expect(patched / full).toBeLessThan(0.5);
  }, 120_000); // a whole battle of per-seat views: ~2 s idle, 38 s on a loaded machine

  it("never carries enemy orders that the seat's own view hides", () => {
    let now = 0;
    const rooms = new Rooms(() => now);
    const blue = rooms.create(), red = rooms.join(blue.code);
    for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    for (let i = 0; i < 50 && rooms.view(red.code, red.token).match!.frame.phase !== "battle"; i++) { now += 200; rooms.pump(); }
    expect(rooms.view(red.code, red.token).match!.frame.phase).toBe("battle");
    const before = rooms.view(red.code, red.token);
    const own = before.match!.frame.units.filter(unit => unit.side === "blue").map(unit => unit.id);
    rooms.act(blue.code, blue.token, { type: "command", match: 1, action: { type: "order", ids: own, point: { x: 10, y: 10 } } });
    const delta = JSON.stringify(diffView(before, rooms.view(red.code, red.token)) ?? {});
    expect(delta).not.toContain("\"orders\":[{");
  });
});
