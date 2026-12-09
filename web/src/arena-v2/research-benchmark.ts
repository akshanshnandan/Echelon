import { policyIds } from "./general";
import { ResearchMatch, type ResearchScenario } from "./learning";

const reference = { size: 8, map: "crossroads", mode: "classic", cadence: 10,
  roster: "Vanguard", opponentRoster: "Vanguard" } as const;
const probes: Record<string, Partial<ResearchScenario>> = {
  reference: {}, orchard: { map: "orchard" }, forest: { map: "forest" }, river: { map: "river" },
  threePoints: { mode: "multiple" }, elimination: { mode: "elimination" },
  faster: { cadence: 5 }, slower: { cadence: 20 }, small: { size: 4 }, large: { size: 15 },
  outriders: { roster: "Outriders", opponentRoster: "Bulwark" },
  bulwark: { roster: "Bulwark", opponentRoster: "Outriders" },
};

export function benchmark(split: string) {
  if (split !== "development" && split !== "held-out") throw Error("Select development or held-out");
  const seeds = split === "development" ? [2001, 2002, 2003] : [51001, 51002, 51003, 51004];
  const started = performance.now();
  const matches = [];
  for (const [probe, overrides] of Object.entries(probes)) {
    for (const seed of seeds) {
      for (const opponent of policyIds.filter(id => id !== "aggressive")) {
        for (const side of ["blue", "red"] as const) {
          const episode = new ResearchMatch({ ...reference, ...overrides, seed, side, opponent }, "aggressive");
          while (!episode.advance().terminated) { /* driven by the authoritative tick limit */ }
          matches.push({ probe, ...episode.summary(true) });
        }
      }
    }
  }
  return { split, seeds, elapsedMs: performance.now() - started, matches };
}
