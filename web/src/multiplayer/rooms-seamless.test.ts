// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { Rooms, type RoomOptions } from "./rooms";
import type { RoomView } from "./protocol";

function room(options: RoomOptions = { seamless: true, spectatorDelayMs: 2000 }) {
  let now = 0;
  const rooms = new Rooms(() => now, "v5", { cpuNow: () => 0, ...options });
  const blue = rooms.create(), red = rooms.join(blue.code);
  for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
  const start = () => rooms.act(blue.code, blue.token, { type: "start" });
  /** Advances the clock in 200 ms pumps; `look` lists the seats that keep polling. */
  const advance = (ms: number, look = [blue, red]) => {
    for (let t = 0; t < ms; t += 200) { now += 200; for (const seat of look) rooms.view(seat.code, seat.token); rooms.pump(); }
  };
  return { rooms, blue, red, start, advance, time: () => now };
}

const order = (match: number, ids: number[], x: number, y: number) =>
  ({ type: "command", match, action: { type: "order", ids, point: { x, y } } });

describe("seamless rooms are opt-in", () => {
  it("leaves the default server's wire format and actions exactly as before", () => {
    const { rooms, blue, red, start } = room({});
    expect(() => rooms.spectate(blue.code)).toThrow(/Unknown multiplayer endpoint/);
    expect(rooms.spectating).toBe(false);
    start();
    expect("room" in rooms.view(blue.code, blue.token)).toBe(false);
    expect(() => rooms.act(red.code, red.token, { type: "rematch", want: true })).toThrow(/Unknown room action/);
    expect(rooms.stats().clock).toBe("legacy");
  });
});

describe("spectator seat", () => {
  it("is read-only, delayed by K seconds, and hides both sides' intent", () => {
    const { rooms, blue, red, start, advance } = room();
    const watcher = rooms.spectate(blue.code);
    expect(watcher.role).toBe("spectator");
    expect(rooms.role(blue.code, watcher.token)).toBe("spectator");
    expect(() => rooms.seat(blue.code, watcher.token)).toThrow(/does not hold a seat/);
    expect(rooms.watch(blue.code, watcher.token).match).toBeNull();
    start();
    expect(() => rooms.act(blue.code, watcher.token, order(1, [0], 50, 30))).toThrow(/Spectators cannot give orders/);
    expect(() => rooms.act(blue.code, watcher.token, { type: "lobby" })).toThrow(/Spectators/);
    rooms.act(blue.code, blue.token, order(1, [0, 1], 60, 30));
    rooms.act(red.code, red.token, order(1, [4, 5], 50, 34));
    advance(6000);
    const live = rooms.view(blue.code, blue.token).match!.frame.tick;
    const seen = rooms.observe(blue.code, watcher.token) as ReturnType<Rooms["watch"]>;
    expect(seen.side).toBeNull();
    expect(seen.spectator.delayMs).toBe(2000);
    expect(seen.match!.frame.tick).toBe(live - 10);
    expect(seen.spectator.behindTicks).toBe(10);
    expect(seen.match!.frame.units.every(unit => unit.orders.length === 0)).toBe(true);
    // The seats still see their own orders; the spectator never sees the live frame.
    expect(rooms.view(blue.code, blue.token).match!.frame.units.find(unit => unit.id === 0)!.orders.length).toBeGreaterThan(0);
    expect(JSON.stringify(seen)).not.toContain(blue.token);
    expect(JSON.stringify(seen)).not.toContain(red.token);
    expect(rooms.view(blue.code, blue.token).room).toMatchObject({ spectators: 1, spectatorDelayMs: 2000 });
  });

  it("replays the exact live battle, and gets the result and replay only after its delay", () => {
    const { rooms, blue, red, start, advance } = room();
    const watcher = rooms.spectate(blue.code);
    start();
    rooms.act(blue.code, blue.token, order(1, [0, 1, 2, 3], 54, 32));
    let guard = 0;
    while (!rooms.view(blue.code, blue.token).match!.frame.result && guard++ < 2000) {
      advance(200);
      if (guard === 40) rooms.act(red.code, red.token, order(1, [4, 5, 6, 7], 54, 32));
      rooms.watch(blue.code, watcher.token);
    }
    const final = rooms.view(red.code, red.token).match!.frame;
    expect(final.result).toBeTruthy();
    const before = rooms.watch(blue.code, watcher.token);
    expect(before.match!.frame.result).toBeFalsy();
    // No spoiler: the votes and the live tick stay hidden until the delayed feed shows the result.
    expect(rooms.view(blue.code, blue.token).room?.rematch).toEqual({ blue: false, red: false });
    expect(before.room?.rematch).toBeUndefined();
    expect(before.spectator.behindTicks).toBe(10);
    expect(() => rooms.replay(blue.code, watcher.token)).toThrow(/after the battle/);
    advance(1000);
    expect(rooms.watch(blue.code, watcher.token).spectator.behindTicks).toBe(10);
    advance(1200);
    const after = rooms.watch(blue.code, watcher.token);
    const delayed = after.match!.frame;
    expect(delayed).toEqual(final);
    expect(after.room?.rematch).toEqual({ blue: false, red: false });
    expect(after.spectator.behindTicks).toBe(0);
    const replay = rooms.replay(blue.code, watcher.token);
    expect(replay.digest).toBe(rooms.replay(blue.code, blue.token).digest);
    expect(rooms.replay(blue.code, watcher.token)).toBe(replay);
  });

  it("keeps the lobby as it was when the battle started until the delayed feed shows the result", () => {
    const { rooms, blue, red, start, advance } = room();
    const watcher = rooms.spectate(blue.code);
    start();
    const army = rooms.view(red.code, red.token).seats.red!.army;
    rooms.act(blue.code, blue.token, order(1, [0, 1, 2, 3], 54, 32));
    for (let i = 0; i < 2000 && !rooms.view(blue.code, blue.token).match!.frame.result; i++) { advance(200); rooms.watch(blue.code, watcher.token); }
    rooms.act(blue.code, blue.token, { type: "lobby" });
    rooms.act(blue.code, blue.token, { type: "settings", size: 8, map: "crossroads" });
    rooms.act(red.code, red.token, { type: "army", army: ["line", "pike", "line", "light", "line", "pike", "line", "light"] });
    const during = rooms.watch(blue.code, watcher.token);
    expect(during.match!.frame.result).toBeFalsy();
    expect(during.settings.size).toBe(4);
    expect(during.seats.red).toMatchObject({ army, ready: true });
    advance(2200);
    const after = rooms.watch(blue.code, watcher.token);
    expect(after.match!.frame.result).toBeTruthy();
    expect(after.settings.size).toBe(8);
    expect(after.seats.red!.ready).toBe(false);
    expect(after.seats.red!.army).toHaveLength(8);
  });

  it("does not show a player dropping after the live result until the delayed feed shows it", () => {
    const { rooms, blue, start, advance } = room({ seamless: true, spectatorDelayMs: 15_000 });
    const watcher = rooms.spectate(blue.code);
    start();
    rooms.act(blue.code, blue.token, order(1, [0, 1, 2, 3], 54, 32));
    for (let i = 0; i < 2000 && !rooms.view(blue.code, blue.token).match!.frame.result; i++) { advance(200); rooms.watch(blue.code, watcher.token); }
    // Red closes the tab at the live result; only blue keeps polling.
    for (let t = 0; t < 11_000; t += 1000) { advance(1000, [blue]); rooms.watch(blue.code, watcher.token); }
    expect(rooms.view(blue.code, blue.token).seats.red!.connected).toBe(false);
    const during = rooms.watch(blue.code, watcher.token);
    expect(during.match!.frame.result).toBeFalsy();
    expect(during.seats.red).toMatchObject({ ready: true, connected: true });
    for (let t = 0; t < 5000; t += 1000) { advance(1000, [blue]); rooms.watch(blue.code, watcher.token); }
    const after = rooms.watch(blue.code, watcher.token);
    expect(after.match!.frame.result).toBeTruthy();
    expect(after.seats.red!.connected).toBe(false);
  });

  it("catches up when joining mid-battle, and caps the number of spectators", () => {
    const { rooms, blue, start, advance } = room({ seamless: true, spectatorDelayMs: 1000, maxSpectators: 2 });
    start();
    advance(30_000);
    const live = rooms.view(blue.code, blue.token).match!.frame.tick;
    const late = rooms.spectate(blue.code);
    expect(rooms.watch(blue.code, late.token).spectator.catchingUp).toBe(true);
    advance(1000);
    const view = rooms.watch(blue.code, late.token);
    expect(view.spectator.catchingUp).toBe(false);
    expect(view.match!.frame.tick).toBe(live + 5 - 5);
    rooms.spectate(blue.code);
    expect(() => rooms.spectate(blue.code)).toThrow(/no spectator places/);
  });

  it("drops only the spectator copy if it ever diverges, and keeps the live battle running", () => {
    const { rooms, blue, start, advance } = room();
    const watcher = rooms.spectate(blue.code);
    start();
    advance(4000);
    const live = (rooms as never as { rooms: Map<string, { match: { commandLog: unknown[] } }> }).rooms.get(blue.code)!.match;
    const shadowTick = rooms.watch(blue.code, watcher.token).match!.frame.tick;
    // Corrupt the log the copy replays: an order the engine refuses, at a tick the copy has not reached.
    (live.commandLog as unknown[]).push({ tick: shadowTick + 1, side: "blue", action: { type: "order", ids: [999], point: { x: 1, y: 1 } } });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const tick = rooms.view(blue.code, blue.token).match!.frame.tick;
    advance(1000);
    expect(errors).toHaveBeenCalledWith(expect.stringMatching(/diverged and was dropped/), expect.any(Error));
    errors.mockRestore();
    expect(rooms.stats()).toMatchObject({ shadowFailures: 1, roomFailures: 0, shadows: 0 });
    expect(rooms.watch(blue.code, watcher.token).match).toBeNull();
    expect(rooms.view(blue.code, blue.token).match!.frame.tick).toBe(tick + 5);
  });
});

describe("server robustness", () => {
  it("closes only the room that fails, and the other battles keep their pace", () => {
    const { rooms, blue, red, start, advance } = room();
    const other = rooms.create(), guest = rooms.join(other.code);
    for (const seat of [other, guest]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(other.code, other.token, { type: "start" });
    start();
    const broken = (rooms as never as { rooms: Map<string, { match: { step(): void } }> }).rooms.get(blue.code)!.match;
    broken.step = () => { throw Error("boom"); };
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    advance(1000, [blue, red, other, guest].filter(seat => seat.code === other.code));
    expect(errors).toHaveBeenCalledWith(expect.stringMatching(/failed and was closed/), expect.any(Error));
    errors.mockRestore();
    expect(() => rooms.view(blue.code, blue.token)).toThrow(/expired or does not exist/);
    expect(rooms.view(other.code, other.token).match!.frame.tick).toBe(5);
    expect(rooms.stats().roomFailures).toBe(1);
  });
});

describe("disconnect pause", () => {
  it("holds the battle for an absent seat, counts down, and resumes on return", () => {
    const { rooms, blue, red, start, advance } = room({ seamless: true, graceMs: 30_000 });
    start();
    advance(2000);
    advance(10_000, [blue]);
    const paused = rooms.view(blue.code, blue.token);
    expect(paused.room?.pause?.side).toBe("red");
    expect(paused.seats.red?.connected).toBe(false);
    const tick = paused.match!.frame.tick;
    advance(5000, [blue]);
    const later = rooms.view(blue.code, blue.token);
    expect(later.match!.frame.tick).toBe(tick);
    expect(later.room!.pause!.remainingMs).toBeLessThan(paused.room!.pause!.remainingMs);
    expect(later.room!.pause!.remainingMs).toBeGreaterThan(20_000);
    // No free planning time for the seat that stayed: its orders wait for the battle too.
    expect(() => rooms.act(blue.code, blue.token, order(1, [0], 50, 30))).toThrow(/paused while your opponent reconnects/);
    // The returning seat may order at once; the battle resumes on the next pump.
    rooms.act(red.code, red.token, order(1, [4], 50, 34));
    advance(1000);
    const back = rooms.view(red.code, red.token);
    expect(back.room?.pause).toBeUndefined();
    expect(back.match!.frame.tick).toBeGreaterThan(tick);
  });

  it("resumes after the grace runs out and does not pause that seat again", () => {
    const { rooms, blue, start, advance } = room({ seamless: true, graceMs: 4000 });
    start();
    advance(10_200, [blue]);
    const tick = (view: RoomView) => view.match!.frame.tick;
    const first = rooms.view(blue.code, blue.token);
    expect(first.room?.pause?.side).toBe("red");
    advance(4200, [blue]);
    const resumed = rooms.view(blue.code, blue.token);
    expect(resumed.room?.pause).toBeUndefined();
    advance(2000, [blue]);
    expect(tick(rooms.view(blue.code, blue.token))).toBeGreaterThan(tick(resumed));
    expect(rooms.stats().pauses).toBe(1);
  });
});

describe("rematch", () => {
  it("starts the same armies again once both seats vote after the result", () => {
    const { rooms, blue, red, start, advance } = room();
    const watcher = rooms.spectate(blue.code);
    rooms.act(red.code, red.token, { type: "ready", ready: false });
    rooms.act(red.code, red.token, { type: "army", army: ["line", "pike", "line", "light"] });
    rooms.act(red.code, red.token, { type: "ready", ready: true });
    start();
    expect(() => rooms.act(blue.code, blue.token, { type: "rematch", want: true })).toThrow(/finish first/);
    rooms.act(blue.code, blue.token, order(1, [0, 1, 2, 3], 54, 32));
    for (let i = 0; i < 2000 && !rooms.view(blue.code, blue.token).match!.frame.result; i++) { advance(200); rooms.watch(blue.code, watcher.token); }
    expect(rooms.view(blue.code, blue.token).room?.rematch).toEqual({ blue: false, red: false });
    rooms.act(red.code, red.token, { type: "rematch", want: true });
    expect(rooms.view(blue.code, blue.token).room?.rematch).toEqual({ blue: false, red: true });
    expect(() => rooms.act(red.code, red.token, { type: "rematch", want: "yes" })).toThrow(/Invalid rematch/);
    rooms.act(blue.code, blue.token, { type: "rematch", want: true });
    const next = rooms.view(red.code, red.token);
    expect(next.match?.id).toBe(2);
    expect(next.match?.frame.phase).toBe("battle");
    expect(next.seats.red?.army).toEqual(["line", "pike", "line", "light"]);
    expect(next.room?.rematch).toBeUndefined();
    expect(rooms.stats().rematches).toBe(1);
    // The spectator still sees the first battle's end (2 s behind), then its result for 5 s, then the rematch.
    expect(rooms.watch(blue.code, watcher.token).match!.id).toBe(1);
    expect(rooms.watch(blue.code, watcher.token).match!.frame.result).toBeFalsy();
    advance(2200);
    expect(rooms.watch(blue.code, watcher.token).match!.frame.result).toBeTruthy();
    expect(rooms.watch(blue.code, watcher.token).match!.id).toBe(1);
    advance(5200);
    const rematch = rooms.watch(blue.code, watcher.token);
    expect(rematch.match!.id).toBe(2);
    expect(rematch.match!.frame.phase).toBe("battle");
  });
});
