import { describe, expect, it } from "vitest";
import { builtin } from "./agents";
import { actionCapacity, localEnvironments } from "./bridge";
import { playMatch, reproduceMatch } from "./runner";
import { developmentGrid } from "./scenarios";
import { controlledTournament } from "./tournament";

describe("Phase 35B Arena", () => {
  it("reproduces recorded scores and enforces the same decision schedule in both seats", { timeout: 30_000 }, () => {
    const [scenario] = developmentGrid([1003], [4]);
    const match = playMatch(scenario, [builtin("planner"), builtin("formation")]);
    expect(match.counts.blue.opportunities).toBe(match.counts.red.opportunities);
    const keys = match.decisions.map(decision => decision.side + decision.tick);
    expect(new Set(keys).size).toBe(keys.length);
    expect(match.decisions.some(decision => "components" in decision && decision.components?.score)).toBe(true);
    expect(reproduceMatch(match, false).digest).toBe(match.digest);
    expect(() => reproduceMatch({ ...match, decisions: match.decisions.slice(1) })).toThrow(/digest/);
  });

  it("keeps mirrored equal-budget ratings and the unrestricted reference separate", () => {
    const benchmark = controlledTournament([1003], [4]);
    const [controlled, reference] = benchmark.groups;
    expect(controlled.matches).toHaveLength(40);
    expect(reference.matches).toHaveLength(4);
    expect(controlled.standings.map(row => row.id)).not.toContain("scripted");
    expect(reference.standings.map(row => row.id)).toEqual(["scripted", "hybrid"]);
    expect(Object.values(controlled.sides).reduce((sum, value) => sum + value, 0)).toBe(40);
    expect(controlled.matches.every((row, index) => row.scenario.mirrored === (index % 2 === 1))).toBe(true);
  }, 30_000);

  it("rejects invalid indexes before mutating any local environment and resets deterministically", () => {
    const bridge = localEnvironments();
    const configs = [{ size: 4, map: "crossroads", seed: 1003, mirrored: false }] as const;
    const reset = () => bridge.reset([...configs]);
    const initial = reset();
    const seat = initial.environments[0].seats[0];
    expect(seat.mask).toHaveLength(actionCapacity);
    expect(seat.mask.reduce((sum, value) => sum + value, 0)).toBe(seat.actions.length);
    expect(() => bridge.step([[0, actionCapacity]])).toThrow(/legal menu/);
    const first = bridge.step([[0, 0]]);
    expect(first.environments[0].tick).toBe(15);
    expect(reset()).toEqual(initial);
    expect(bridge.step([[0, 0]])).toEqual(first);
  });
});
