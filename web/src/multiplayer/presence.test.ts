// @vitest-environment node
import { describe, expect, it } from "vitest";
import { countdown, isSpectatorView, pauseNotice, quality, reconnectNotice, rematchState, RoundTrip, spectatorLabel, spectatorLink } from "./presence";
import { spectatorResult } from "./SpectatorBattle";
import type { RoomView, SpectatorView } from "./protocol";

const seat = (connected = true) => ({ army: [], ready: true, connected });
function finished(rematch: Partial<Record<"blue" | "red", boolean>>, red = true): RoomView {
  return { code: "ABCDEF012345", side: "blue", settings: { size: 8, map: "crossroads" }, seats: { blue: seat(), red: seat(red) },
    match: { id: 1, frame: { result: { winner: "blue", reason: "Army broken" } } as never, events: [] },
    room: { spectators: 0, spectatorDelayMs: 30_000, rematch } };
}

describe("connection quality (M-B3)", () => {
  it("classifies the round trip against the 200 ms battle step", () => {
    expect(quality(undefined, true)).toBe("offline");
    expect(quality(20, true)).toBe("offline");
    expect(quality(undefined, false)).toBe("fair");
    expect(quality(149, false)).toBe("good");
    expect(quality(150, false)).toBe("fair");
    expect(quality(399, false)).toBe("fair");
    expect(quality(400, false)).toBe("poor");
  });

  it("smooths samples so one slow poll does not flip the indicator", () => {
    const trip = new RoundTrip();
    expect(trip.ms).toBeUndefined();
    trip.add(100);
    expect(trip.ms).toBe(100);
    trip.add(900);
    expect(trip.ms).toBe(300);
    expect(quality(trip.ms, false)).toBe("fair");
    trip.add(Number.NaN); trip.add(-5);
    expect(trip.ms).toBe(300);
  });
});

describe("pause and reconnect countdowns (M-B3)", () => {
  it("formats m:ss and never shows 0:00 while time remains", () => {
    expect(countdown(90_000)).toBe("1:30");
    expect(countdown(41_001)).toBe("0:42");
    expect(countdown(1)).toBe("0:01");
    expect(countdown(0)).toBe("0:00");
    expect(countdown(-500)).toBe("0:00");
  });

  it("tells each seat and spectators who the battle is waiting for", () => {
    const room = { spectators: 0, spectatorDelayMs: 30_000, pause: { side: "red" as const, remainingMs: 42_000 } };
    expect(pauseNotice({ side: "blue", room })).toBe("Opponent disconnected. The battle is paused and resumes when they return, or in 0:42.");
    expect(pauseNotice({ side: "red", room })).toMatch(/^Your connection dropped.*0:42 of reconnection time left\.$/);
    expect(pauseNotice({ side: null, room })).toMatch(/^Red disconnected\. The battle is paused/);
    expect(pauseNotice({ side: "blue", room: { spectators: 0, spectatorDelayMs: 1 } })).toBe("");
    expect(pauseNotice({ side: "blue" })).toBe("");
  });

  it("counts the time since this browser lost the link", () => {
    expect(reconnectNotice(undefined, 5000)).toBe("");
    expect(reconnectNotice(1000, 13_500)).toBe("Connection lost 0:13 ago. Reconnecting automatically…");
  });
});

describe("rematch votes (M-B3)", () => {
  it("is unavailable on servers without seamless rooms or before a result", () => {
    const old = finished({});
    delete old.room;
    expect(rematchState(old)).toMatchObject({ available: false, text: "" });
    const running = finished({});
    running.match!.frame.result = undefined as never;
    expect(rematchState(running).text).toBe("");
  });

  it("walks through offer, accept and an absent opponent", () => {
    expect(rematchState(finished({}))).toMatchObject({ available: true, mine: false, theirs: false });
    expect(rematchState(finished({ blue: true }))).toMatchObject({ mine: true, text: "Waiting for your opponent to accept the rematch." });
    expect(rematchState(finished({ red: true }))).toMatchObject({ theirs: true, text: "Your opponent wants a rematch with the same armies." });
    expect(rematchState(finished({ blue: true, red: true })).text).toMatch(/Starting the rematch/);
    expect(rematchState(finished({ red: true }, false))).toMatchObject({ available: false, text: "Your opponent has left. A rematch needs both players." });
  });
});

describe("spectator presentation (M-B3)", () => {
  const view = { code: "ABCDEF012345", side: null, settings: { size: 8, map: "crossroads" }, seats: {}, match: null,
    spectator: { delayMs: 30_000, tick: null, behindTicks: 0, catchingUp: false } } as SpectatorView;

  it("labels the delay and the catch-up of a late joiner", () => {
    expect(isSpectatorView(view)).toBe(true);
    expect(isSpectatorView(finished({}))).toBe(false);
    expect(spectatorLabel(view)).toBe("Spectating · 30 s delay");
    expect(spectatorLabel({ ...view, spectator: { ...view.spectator, catchingUp: true } })).toBe("Spectating · catching up to 30 s behind live");
  });

  it("builds the spectator link beside the invitation page", () => {
    expect(spectatorLink("ABCDEF012345", "https://example.org/echelon/multiplayer.html?room=ABCDEF012345"))
      .toBe("https://example.org/echelon/multiplayer.html?spectate=ABCDEF012345");
  });

  it("tells the result neutrally", () => {
    expect(spectatorResult({ winner: "red", reason: "Army broken" })).toBe("Red won. Blue's army broke.");
    expect(spectatorResult({ winner: "blue", reason: "Blue secured" })).toBe("Blue won by holding the central objective.");
    expect(spectatorResult({ winner: null, reason: "Army broken" })).toBe("Both armies broke.");
    expect(spectatorResult({ winner: null, reason: "Time limit" })).toBe("The battle ended in a draw.");
  });
});
