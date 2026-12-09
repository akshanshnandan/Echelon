// @vitest-environment node
import { describe, expect, it } from "vitest";
import { playV2, reproduceV2, type Scenario } from "./runner";
import { eloDelta, summarize, tournament } from "./tournament";

const scenario: Scenario = { seed: 1001, size: 4, map: "crossroads", blue: "aggressive", red: "maneuver",
  swapped: false, cadence: 10, rosters: [["line", "pike"], ["light", "archer", "line"]] };

describe("V2 Arena", () => {
  it("runs the shared validated engine and reproduces both command streams", () => {
    const { recording, frames, metrics } = playV2(scenario, true);
    expect(recording.battle.setup.movement).toBe("stable-v1");
    expect(frames.length).toBe(recording.battle.final.tick + 1);
    const replay = reproduceV2(recording);
    expect(replay.frames).toEqual(frames);
    expect(replay.recording.battle.digest).toBe(recording.battle.digest);
    const opportunities = new Set();
    for (const { side, tick, action } of recording.battle.commands) {
      expect(tick % 10).toBe(0);
      expect(opportunities.has(side + tick)).toBe(false);
      opportunities.add(side + tick);
      for (const id of action.ids) expect(frames[0].units[id].side).toBe(side);
    }
    expect(metrics.blue.accepted).toBeGreaterThan(0);
    expect(metrics.red.accepted).toBeGreaterThan(0);
    expect(() => reproduceV2({ ...recording, scenario: { ...scenario, cadence: 11 } })).toThrow(/diverged/);
    expect(() => playV2({ ...scenario, seed: 1_000_000 })).toThrow(/development/);
    expect(() => playV2({ ...scenario, rosters: [["siege","field"],["line"]] })).toThrow(/rosters/);
  });

  it("swaps rosters and preserves the fixed comparison protocol", () => {
    const first = playV2(scenario);
    const second = playV2({ ...scenario, swapped: true });
    expect(second.recording.battle.setup.blue).toEqual(first.recording.battle.setup.red);
    expect(second.recording.battle.setup.red).toEqual(first.recording.battle.setup.blue);
    expect(second.metrics.blue.offered).toBe(second.metrics.red.offered);
  });

  it("computes Elo using pair results and completes a round-robin", () => {
    expect(eloDelta(1500, 1500, 1)).toBe(12);
    expect(eloDelta(1500, 1500, .5)).toBe(0);
    expect(eloDelta(1700, 1500, 0)).toBeLessThan(-12);
    const result = tournament([1001], [4], ["orchard"]);
    expect(result.matches).toHaveLength(12);
    expect(result.table.reduce((total, row) => total + row.elo, 0)).toBeCloseTo(6000);
    for (const row of result.table) expect(row.wins + row.losses + row.draws).toBe(6);
    expect(() => summarize(result.matches.slice(0, -1))).toThrow(/mirrored/);
  }, 30_000);
});
