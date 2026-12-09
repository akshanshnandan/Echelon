import { describe, expect, it } from "vitest";
import type { RoomView, Seat } from "./protocol";
import { resultReason } from "./OnlineBattle";
import { seatState, startBlock } from "./OnlineLobby";

const seat = (ready: boolean, connected = true): Seat => ({ army: ["line"], ready, connected });
const room = (seats: RoomView["seats"]): RoomView => ({ code: "ABC123", side: "blue",
  settings: { size: 4, map: "crossroads" }, seats, match: null });

describe("multiplayer lobby state", () => {
  it("names each seat in plain language", () => {
    expect(seatState(undefined)).toBe("Waiting for player");
    expect(seatState(seat(false, false))).toBe("Disconnected");
    expect(seatState(seat(true, false))).toBe("Disconnected");
    expect(seatState(seat(true))).toBe("Ready");
    expect(seatState(seat(false))).toBe("Recruiting");
  });

  it("explains exactly why the host cannot start yet", () => {
    expect(startBlock(room({ blue: seat(true) }))).toMatch(/opponent to join/);
    expect(startBlock(room({ blue: seat(true), red: seat(true, false) }))).toMatch(/disconnected/);
    expect(startBlock(room({ blue: seat(false), red: seat(false) }))).toBe("Both players must be ready.");
    expect(startBlock(room({ blue: seat(false), red: seat(true) }))).toMatch(/Mark your army ready/);
    expect(startBlock(room({ blue: seat(true), red: seat(false) }))).toMatch(/opponent to be ready/);
    expect(startBlock(room({ blue: seat(true), red: seat(true) }))).toBe("");
  });
});

describe("multiplayer result explanation", () => {
  it("speaks from the viewer's side for every engine result", () => {
    // FieldV5 (the multiplayer engine) reports these three reasons.
    expect(resultReason({ winner: "blue", reason: "Army broken" }, "blue")).toMatch(/^The opposing army broke/);
    expect(resultReason({ winner: "blue", reason: "Army broken" }, "red")).toMatch(/^Your army broke/);
    expect(resultReason({ winner: null, reason: "Army broken" }, "red")).toBe("Both armies broke.");
    expect(resultReason({ winner: "red", reason: "Strategic points secured" }, "red")).toMatch(/^Your army held the central objective/);
    expect(resultReason({ winner: "red", reason: "Strategic points secured" }, "blue")).toMatch(/^Your opponent held/);
    expect(resultReason({ winner: "blue", reason: "Time limit" }, "blue")).toMatch(/Time ran out\. Your army won/);
    expect(resultReason({ winner: null, reason: "Time limit" }, "blue")).toMatch(/tied/);
    expect(resultReason({ winner: "blue", reason: "Something new" }, "blue")).toBe("Something new");
  });
});
