import { describe, expect, it } from "vitest";
import { CandidateMatch } from "../arena-v2/candidates";
import type { ResearchScenario } from "../arena-v2/learning";
import { actionLength, candidateContext, observationLength, observeCandidates } from "./observation";

// Development-split style scenarios only (no reserved or held-out seeds).
const base: ResearchScenario = { seed: 71001, size: 4, map: "crossroads", mode: "classic", cadence: 10,
  side: "blue", roster: "Vanguard", opponentRoster: "Vanguard", opponent: "balanced" };
const scenarios: ResearchScenario[] = [
  base,
  { ...base, side: "red", map: "orchard", opponent: "aggressive" },
  { ...base, seed: 71002, side: "red", mode: "multiple", opponent: "maneuver", opponentRoster: "Outriders" },
  { ...base, seed: 71002, size: 8, roster: "Bulwark", opponent: "defensive", mode: "elimination" },
];

describe("live candidate observation", () => {
  for (const scenario of scenarios) {
    it(`matches CandidateMatch.observe value-for-value (${scenario.map} ${scenario.size} ${scenario.mode} ${scenario.side})`, () => {
      const match = new CandidateMatch(scenario);
      const context = candidateContext(match.match.field.setup, scenario.side, scenario.cadence);
      let decisions = 0;
      for (;;) {
        const reference = match.observe();
        const live = observeCandidates(match.match.field.frame, context);
        expect(live.observation).toHaveLength(observationLength);
        expect(live.mask).toHaveLength(actionLength);
        expect(Array.from(live.observation)).toEqual(Array.from(Float32Array.from(reference.observation)));
        expect(live.mask).toEqual(reference.mask);
        decisions++;
        // Follow the heuristic so units manoeuvre, fight and rout across the match.
        if (match.advance(reference.heuristic).terminated) break;
      }
      expect(decisions).toBeGreaterThan(20);
    }, 60_000);
  }

  it("does not mutate the frame", () => {
    const match = new CandidateMatch(base);
    const frame = match.match.field.frame;
    const before = JSON.stringify(frame);
    observeCandidates(frame, candidateContext(match.match.field.setup, "blue"));
    expect(JSON.stringify(frame)).toBe(before);
  });
});
