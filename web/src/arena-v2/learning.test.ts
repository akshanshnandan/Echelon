import { describe, expect, it } from "vitest";
import { battleLimitSeconds, stepSeconds } from "../gameplay/field";
import { verifyOnline } from "../multiplayer/match";
import { actionCount, observationSize, ResearchMatch, type ResearchScenario } from "./learning";

const scenario: ResearchScenario = { seed: 4002, size: 4, map: "forest", mode: "classic",
  cadence: 10, side: "blue", roster: "Vanguard", opponentRoster: "Outriders", opponent: "aggressive" };

describe("V2 research environment", () => {
  it("masks unavailable slots, isolates ownership and rejects invalid indexes", () => {
    const episode = new ResearchMatch(scenario);
    const { observation, mask } = episode.observe();
    expect(observation).toHaveLength(observationSize);
    expect(mask).toHaveLength(actionCount);
    expect(mask[0]).toBe(true);
    expect(mask.slice(1 + 4 * 6)).toEqual(Array(11 * 6).fill(false));
    expect(episode.match.submit("blue", { type: "hold", ids: [4] })).toBe(false);
    episode.advance(actionCount);
    episode.advance("1");
    expect(episode.metrics.masked).toBe(2);
    expect(episode.metrics.accepted.blue).toBe(0);
  });

  for (const side of ["blue", "red"] as const) {
    it("reproduces a complete verified episode on " + side, () => {
      const run = () => {
        const episode = new ResearchMatch({ ...scenario, side });
        let reward = 0;
        let step;
        do {
          const { mask, observation } = episode.observe();
          expect(observation.every(Number.isFinite)).toBe(true);
          step = episode.advance(mask[2] ? 2 : 0);
          reward += step.reward;
        } while (!step.terminated);
        const record = episode.match.recording();
        expect(record.final.tick).toBeLessThanOrEqual(battleLimitSeconds(scenario.size) / stepSeconds);
        expect(record.commands.filter(command => command.side === side).length).toBeGreaterThan(0);
        expect(episode.metrics.rejected[side]).toBe(0);
        expect(verifyOnline(record).digest).toBe(record.digest);
        expect(() => episode.advance()).toThrow("Reset");
        return { digest: record.digest, reward };
      };
      expect(run()).toEqual(run());
    });
  }
});
