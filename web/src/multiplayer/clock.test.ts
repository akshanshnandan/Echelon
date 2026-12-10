// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clockDefaults, LagHistogram, TickClock } from "./clock";
import { Rooms, type RoomOptions } from "./rooms";
import { verifyOnline } from "./match";

describe("tick clock", () => {
  it("legacy runs at most 3 ticks per pump and drops the rest, as eb2b527 did", () => {
    const clock = new TickClock(0, clockDefaults.legacy);
    expect(clock.next).toBe(200);
    expect(clock.due(199)).toBe(0);
    expect(clock.due(200)).toBe(1);
    expect(clock.due(1000)).toBe(3);
    for (let i = 0; i < 3; i++) clock.advance(1000);
    expect(clock.next).toBe(800);
    clock.settle(1000);
    expect(clock.next).toBe(1200);
    expect(clock.droppedMs).toBe(400);
  });

  it("catchup repays a late pump over the next pumps and drops only debt beyond the cap", () => {
    const clock = new TickClock(0, clockDefaults.catchup);
    // A pump 800 ms late owes 5 ticks: 4 now, 1 on the next pump, nothing lost.
    const lags: number[] = [];
    for (let ticks = clock.due(1000); ticks > 0; ticks--) lags.push(clock.advance(1000));
    expect(lags).toEqual([800, 600, 400, 200]);
    clock.settle(1000);
    expect(clock.next).toBe(1000);
    expect(clock.due(1040)).toBe(1);
    clock.advance(1040); clock.settle(1040);
    expect(clock.next).toBe(1200);
    expect(clock.droppedMs).toBe(0);
    // A 10 s stall keeps only 2 s of debt.
    for (let ticks = clock.due(11_000); ticks > 0; ticks--) clock.advance(11_000);
    clock.settle(11_000);
    expect(clock.next).toBe(9000);
    expect(clock.droppedMs).toBe(9000 - 2000);
    // Whatever the pump budget, a room always runs as many due ticks as legacy would (at most 3).
    expect(clock.due(11_000)).toBe(4);
    expect(clock.guaranteed(11_000)).toBe(3);
    expect(clock.guaranteed(8_000)).toBe(0);
  });

  it("reports lag quantiles from a fixed histogram", () => {
    const lag = new LagHistogram();
    expect(lag.quantile(0.95)).toBe(0);
    for (let i = 0; i < 95; i++) lag.add(3);
    for (let i = 0; i < 5; i++) lag.add(420);
    expect(lag.quantile(0.5)).toBe(5);
    expect(lag.quantile(0.95)).toBe(5);
    expect(lag.quantile(0.99)).toBe(420);
    expect(lag.max).toBe(420);
    // A quantile never exceeds what was actually observed (bucket edge 425 is clamped to the max).
    lag.add(7);
    expect(lag.quantile(1)).toBe(420);
  });
});

/** A 4v4 battle where both seats keep looking, paced by `gaps` (ms between pumps, cycled). */
function play(options: RoomOptions, gaps: number[]) {
  let now = 0;
  const rooms = new Rooms(() => now, "v5", { ...options, cpuNow: () => 0 });
  const blue = rooms.create(), red = rooms.join(blue.code);
  for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
  rooms.act(blue.code, blue.token, { type: "start" });
  rooms.act(blue.code, blue.token, { type: "command", match: 1, action: { type: "order", ids: [0, 1], point: { x: 60, y: 30 } } });
  rooms.act(red.code, red.token, { type: "command", match: 1, action: { type: "advance", ids: [4, 5, 6], point: { x: 48, y: 34 } } });
  for (let pump = 0; pump < 20_000 && !rooms.view(blue.code, blue.token).match!.frame.result; pump++) {
    now += gaps[pump % gaps.length];
    rooms.view(red.code, red.token);
    rooms.pump();
  }
  return { rooms, recording: rooms.replay(blue.code, blue.token), now };
}

describe("pacing never changes the battle", () => {
  it("gives the same recording under steady, jittery and stalling pumps, with either clock", () => {
    const steady = play({}, [40]);
    const jitter = [40, 40, 130, 40, 900, 40, 40, 260, 1700, 40];
    const legacy = play({}, jitter);
    const catchup = play({ clock: "catchup" }, jitter);
    expect(steady.recording.final.result).toBeTruthy();
    for (const run of [legacy, catchup]) {
      expect(run.recording.digest).toBe(steady.recording.digest);
      expect(verifyOnline(run.recording).digest).toBe(steady.recording.digest);
    }
    // The difference is only wall-clock: the legacy clock gives time up on late pumps, catchup repays it.
    expect(legacy.rooms.stats().droppedMs).toBeGreaterThan(0);
    expect(catchup.rooms.stats().droppedMs).toBe(0);
    expect(catchup.now).toBeLessThan(legacy.now);
    expect(catchup.rooms.stats().lagP95).toBeGreaterThan(0);
  });

  it("never lets the budget hold a room below legacy's pace; only the extra catch-up tick waits, rotating", () => {
    let now = 0, cpu = 0, stall = 0;
    const rooms = new Rooms(() => now, "v5", { clock: "catchup", pumpBudgetMs: 5, cpuNow: () => cpu });
    const seats = [0, 1, 2].map(() => {
      const blue = rooms.create(), red = rooms.join(blue.code);
      for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
      rooms.act(blue.code, blue.token, { type: "start" });
      return { blue, red };
    });
    // Each tick costs 1 ms of the 5 ms budget; `stall` adds a host hiccup to the next tick.
    for (const room of (rooms as unknown as { rooms: Map<string, { match: { step(): void } }> }).rooms.values()) {
      const step = room.match.step.bind(room.match);
      room.match.step = () => { cpu += 1 + stall; stall = 0; step(); };
    }
    const ticks = () => seats.map(({ blue }) => rooms.view(blue.code, blue.token).match!.frame.tick);
    const pump = (gap: number, hiccup = 0) => {
      now += gap; stall = hiccup;
      for (const { red } of seats) rooms.view(red.code, red.token);
      rooms.pump();
    };
    // The host stalls the server for 30 ms during the first tick, which uses up the whole budget. Every
    // room still runs the tick it is due. Before the fix, the budget stepped one room and deferred the others.
    pump(200, 30);
    expect(ticks()).toEqual([1, 1, 1]);
    expect(rooms.stats().deferred).toBe(0);
    // After a 1 s stall each room owes 5 ticks. Each runs legacy's 3. The 4th, which repays debt, goes to the
    // first room in the rotation while the budget lasts and waits for the others.
    pump(1000);
    expect([...ticks()].sort((a, b) => a - b)).toEqual([4, 4, 5]);
    expect(rooms.stats().deferred).toBe(2);
    // The next pump repays the rest, so every battle is back on real time (6 ticks at 1.24 s). The legacy
    // clock would have dropped that second.
    pump(40);
    expect(ticks()).toEqual([6, 6, 6]);
    expect(rooms.stats().droppedMs).toBe(0);
  });
});
