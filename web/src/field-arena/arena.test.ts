import { describe, expect, it } from "vitest";
import { battleLimitSeconds, dimensions, stepSeconds } from "../gameplay/field";
import { FieldV3 } from "../gameplay/field-v3";
import { builtin } from "./agents";
import { applyChoice, decodeChoice, legalActions, observe } from "./protocol";
import { playMatch, reproduceMatch } from "./runner";
import { developmentGrid, seedDeployment, type Scenario } from "./scenarios";
import { aggregate, markdown, tournament } from "./tournament";

const [scenario, mirrored] = developmentGrid([1000], [4]);
const entrants = [builtin("random"), builtin("utility")] as const;

describe("Field Arena protocol", () => {
  it("accepts only current legal indices for the authorized seat and keeps observations detached", () => {
    const field = new FieldV3(scenario.setup);
    expect(() => decodeChoice(field, "red", { tick: 0, side: "red", index: 0 })).toThrow(/envelope/);
    field.dispatch({ type: "begin" });
    const menu = legalActions(field, "red");
    const attack = menu.findIndex(action => action.kind === "attack");
    const before = structuredClone(field.frame);
    for (const bad of [
      null, { tick: 1, side: "red", index: attack }, { tick: 0, side: "blue", index: attack },
      { tick: 0, side: "red", index: -1 }, { tick: 0, side: "red", index: .5 },
      { tick: 0, side: "red", index: menu.length }, { tick: 0, side: "red", index: attack, unit: 0 },
    ]) expect(() => applyChoice(field, "red", bad)).toThrow();
    expect(field.frame).toEqual(before);
    expect(decodeChoice(field, "red", { tick: 0, side: "red", index: 0 })).toEqual({ kind: "pass" });
    const chosen = applyChoice(field, "red", { tick: 0, side: "red", index: attack });
    expect(chosen.kind).toBe("attack");
    expect(() => applyChoice(field, "red", { tick: 0, side: "red", index: 0 })).toThrow(/already acted/);
    if (chosen.kind !== "attack") throw new Error("Expected an attack");
    expect(field.unit(chosen.unit)?.side).toBe("red");
    expect(field.unit(chosen.target)?.side).toBe("blue");
    const reading = observe(field, "red").units[chosen.unit];
    reading.order!.point.x = -100;
    expect(field.unit(chosen.unit)?.orders[0].point.x).toBeGreaterThan(0);
    field.step();
    expect(() => decodeChoice(field, "red", { tick: 1, side: "red", index: 0 })).toThrow(/envelope/);
  });

  it("rejects incompatible or unregistered agents and keeps the reserved pool sealed", () => {
    const agent = builtin("random");
    expect(() => playMatch(scenario, [{ ...agent, compatibility: { ...agent.compatibility, rules: "command-v4" } } as unknown as typeof agent, entrants[1]])).toThrow(/incompatible/);
    expect(() => playMatch(scenario, [{ ...agent, id: "uploaded" } as unknown as typeof agent, entrants[1]])).toThrow(/Unknown/);
    expect(() => playMatch({ ...scenario, pool: "reserved", seed: 1_000_000 } as unknown as Scenario, entrants)).toThrow(/sealed/);
    expect(() => developmentGrid([1_000_000])).toThrow(/sealed/);
    expect(() => playMatch({ ...scenario, setup: { ...scenario.setup, blue: [] } }, entrants)).toThrow(/draft/);
  });
});

describe("Field Arena runner", () => {
  it("mirrors roster and seeded deployment by entrant across the two legs", () => {
    const left = new FieldV3(scenario.setup), right = new FieldV3(mirrored.setup);
    seedDeployment(left, scenario);
    seedDeployment(right, mirrored);
    const { width, height } = dimensions(4);
    const original = left.frame.units.filter(unit => unit.side === "blue");
    const reflected = right.frame.units.filter(unit => unit.side === "red");
    original.forEach((unit, i) => {
      expect(reflected[i].kind).toBe(unit.kind);
      expect(reflected[i].x).toBeCloseTo(width - unit.x, 6);
      expect(reflected[i].y).toBeCloseTo(height - unit.y, 6);
    });
    expect(right.setup.blue).toEqual(left.setup.red);
  });

  it("reproduces recorded decisions and results, rejects tampering and terminates", { timeout: 30_000 }, () => {
    const first = playMatch(scenario, entrants, true);
    const repeated = reproduceMatch(first);
    expect(repeated.digest).toBe(first.digest);
    expect(repeated.decisions).toEqual(first.decisions);
    expect(repeated.frames).toEqual(first.frames);
    expect(repeated.frames.at(-1)).toEqual(first.final);
    expect(first.final.phase).toBe("result");
    expect(first.final.tick).toBeLessThanOrEqual(battleLimitSeconds(4) / stepSeconds);
    expect(first.counts.blue.commands + first.counts.blue.passes).toBe(first.counts.blue.opportunities);
    const next = playMatch({ ...scenario, seed: 1001 }, entrants);
    expect(next.initial).not.toEqual(first.initial);
    expect(() => reproduceMatch({ ...first, decisions: [] })).toThrow(/digest/);
  });

  it("runs all formation limits and preserves casualty accounting for partial rosters", () => {
    for (const size of [4, 8, 15] as const) {
      const [preset] = developmentGrid([1001], [size]);
      const match = playMatch({ ...preset, setup: { ...preset.setup, blue: ["line"] } },
        [builtin("objective"), builtin("scripted")]);
      expect(match.armies[0].formations).toBe(1);
      expect(match.armies[1].formations).toBe(size);
      expect(match.final.result).toBeDefined();
      expect(match.decisions.some(decision => "nativeOrders" in decision)).toBe(true);
      for (const army of match.armies) expect(army.killed + army.wounded + army.survivors).toBe(army.starting);
    }
  });

  it("aggregates all round-robin legs and scores draws as half points", () => {
    const result = tournament([1000], [4]);
    expect(result.matches).toHaveLength(24);
    expect(result.standings.every(row => row.games === 12)).toBe(true);
    expect(result.standings.reduce((sum, row) => sum + row.points, 0)).toBe(24);
    expect(result.standings.reduce((sum, row) => sum + row.elo, 0)).toBeCloseTo(6000);
    expect(result.matchups.utility.random!.games).toBe(4);
    const pair = result.matches.slice(0, 2).map(row => ({ ...row, winner: null }));
    expect(aggregate(pair).standings.filter(row => row.games > 0).map(row => [row.draws, row.score, row.elo]))
      .toEqual([[2, .5, 1500], [2, .5, 1500]]);
    expect(() => aggregate(pair.reverse())).toThrow(/mirrored/);
    expect(markdown(result)).toContain("24 battles");
  });
});
