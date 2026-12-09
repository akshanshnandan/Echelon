// @vitest-environment node
import { describe, expect, it } from "vitest";
import { RoomError, Rooms } from "./rooms";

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
const reject = (run: () => unknown) => { try { run(); } catch (error) { return error as RoomError; } throw Error("accepted"); };

describe("multiplayer command feedback", () => {
  it("acknowledges accepted commands with the tick and the regiments that obey", () => {
    const { rooms, blue } = battle();
    const frame = rooms.view(blue.code, blue.token).match!.frame;
    const own = frame.units.filter(unit => unit.side === "blue");
    const ack = rooms.act(blue.code, blue.token, { type: "command", match: 1,
      action: { type: "order", ids: own.map(unit => unit.id), point: { x: 50, y: 40 } } });
    expect(ack).toEqual({ tick: frame.tick, accepted: own.map(unit => unit.id), ignored: [] });
  });

  it("explains rejections with a reason code, the refused regiments and a readable sentence", () => {
    const { rooms, blue } = battle();
    const frame = rooms.view(blue.code, blue.token).match!.frame;
    const own = frame.units.filter(unit => unit.side === "blue");
    const enemy = frame.units.find(unit => unit.side === "red")!;
    const error = reject(() => rooms.act(blue.code, blue.token, { type: "command", match: 1,
      action: { type: "charge", ids: own.map(unit => unit.id), target: enemy.id } }));
    expect(error.status).toBe(422);
    const body = error.body() as { error: string; reason: string; refused: { id: number; reason: string }[] };
    expect(body.reason).toBe("not_cavalry");
    expect(body.refused.map(item => item.id)).toEqual(own.filter(unit => unit.kind !== "heavy" && unit.kind !== "light").map(unit => unit.id));
    expect(body.error).toMatch(/^Order rejected by the battlefield: Charge: \d of 8 regiments\. \d are not cavalry\.$/);
    const malformed = reject(() => rooms.act(blue.code, blue.token, { type: "command", match: 1, action: { type: "teleport", ids: [0] } }));
    expect(malformed.body()).toEqual({ error: "Order rejected by the battlefield", reason: "invalid_command", refused: [] });
  });
});
