import { describe, expect, it } from "vitest";
import { battleLimitSeconds, stepSeconds } from "../gameplay/field";
import { verifyOnline } from "../multiplayer/match";
import { candidateCount, candidateObservationSize, CandidateMatch } from "./candidates";
import { onlineRecordingView } from "./recording-view";
import { ResearchMatch, type ResearchScenario } from "./learning";

const scenario: ResearchScenario = { seed: 71001, size: 4, map: "crossroads", mode: "classic", cadence: 10,
  side: "blue", roster: "Vanguard", opponentRoster: "Vanguard", opponent: "aggressive" };

describe("structured training candidates", () => {
  it("offers actionable choices with stable slot ownership and no opponent order leakage", () => {
    const episode = new CandidateMatch(scenario);
    const initial = episode.observe();
    expect(initial.observation).toHaveLength(candidateObservationSize);
    expect(initial.mask).toHaveLength(candidateCount);
    expect(initial.mask[0]).toBe(true);
    expect(initial.mask.slice(1 + 4 * 8).some(Boolean)).toBe(false);
    expect(initial.mask.filter(Boolean).length).toBeLessThan(new ResearchMatch(scenario).observe().mask.filter(Boolean).length);

    const enemy = episode.match.field.frame.units.find(unit => unit.side === "red")!;
    enemy.orders.push({ point: { x: 2, y: 2 } });
    enemy.ready = 9999;
    expect(episode.observe()).toEqual(initial);

    const slot = Math.floor((initial.heuristic - 1) / 8);
    episode.advance(initial.heuristic);
    const units = episode.match.field.frame.units.filter(unit => unit.side === "blue");
    expect(units[slot].orders).toHaveLength(1);
    expect(units.filter(unit => unit.orders.length)).toHaveLength(1);
    episode.advance(candidateCount);
    expect(episode.metrics.masked).toBe(1);
  });

  it("keeps the same encoding at larger roster sizes and in multi-point battles", () => {
    for (const size of [8, 15] as const) {
      const episode = new CandidateMatch({ ...scenario, size, map: "river", mode: "multiple" });
      for (let i = 0; i < 12 && !episode.match.field.frame.result; i++) {
        const { heuristic, mask, observation } = episode.observe();
        expect(observation).toHaveLength(candidateObservationSize);
        expect(mask).toHaveLength(candidateCount);
        expect(mask[heuristic]).toBe(true);
        episode.advance(heuristic);
      }
      expect(episode.metrics.rejected.blue).toBe(0);
    }
  });

  it("reproduces masked actions, material shaping and authoritative termination on both seats", { timeout: 30_000 }, () => {
    for (const side of ["blue", "red"] as const) {
      const run = (shaping: boolean) => {
        const episode = new CandidateMatch({ ...scenario, side, map: "forest" }, shaping, "heuristic");
        let terminated = false;
        let reward = 0;
        while (!terminated) {
          const { mask, heuristic, observation } = episode.observe();
          expect(mask[heuristic]).toBe(true);
          expect(observation.every(Number.isFinite)).toBe(true);
          const next = episode.advance(heuristic);
          expect(next.reward).toBeCloseTo(next.terminal + next.objective + next.strength);
          reward += next.reward;
          terminated = next.terminated;
        }
        const summary = episode.summary();
        expect(summary.rejected[side]).toBe(0);
        expect(summary.tick).toBeLessThanOrEqual(battleLimitSeconds(scenario.size) / stepSeconds);
        const { terminal, objective, strength } = summary.rewardComponents;
        expect(reward).toBeCloseTo(terminal + objective + strength);
        if (!shaping) expect(strength).toBe(0);
        const recording = episode.match.recording();
        expect(verifyOnline(recording).digest).toBe(summary.digest);
        if (!shaping) {
          const view = onlineRecordingView(recording);
          expect(view.frames.at(-1)).toEqual(recording.final);
          expect(view.events.at(-1)?.type).toBe("result");
        }
        return summary;
      };
      const shaped = run(true);
      const baseline = run(false);
      expect(shaped.digest).toBe(baseline.digest);
      expect(shaped.rewardComponents.terminal).toBe(baseline.rewardComponents.terminal);
      expect(shaped.rewardComponents.objective).toBe(baseline.rewardComponents.objective);
    }
  });
});
