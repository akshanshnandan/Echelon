import manifest from "./policy-registry.json";
import { actionLength, encodingVersion, observationLength } from "./observation";

export type PolicyEvaluation = {
  id: string; split: string; seeds: number[]; opponent: string; wins: number; games: number;
  distinctGames?: number; distinctWins?: number; artifact: string; command?: string; note?: string;
};

export type PolicyEntry = {
  id: string; label: string; description: string; kind: "onnx";
  encoding: string; observationLength: number; actionLength: number; cadence: number;
  side: "red"; rules: "field-v5";
  checkpoint: { path: string; sha256: string; format: string };
  onnx: { path: string; sha256: string; bytes: number; export: string };
  training: { algorithm: string; reward: string; steps: number; networkSeed: number; seedRanges: [number, number][];
    map: string; size: number; roster: string; opponentRoster: string; opponents: string[]; plan: string };
  /** Regiments per side the policy may command in Play (beyond these, evaluations show it fails). */
  supportedSizes: number[];
  /** The preset army the policy fields in Play: the roster it was trained with. */
  army: PolicyArmy;
  evaluations: PolicyEvaluation[];
};

export const policyArmies = ["Vanguard", "Bulwark", "Outriders"] as const;
export type PolicyArmy = typeof policyArmies[number];

export type PolicyRegistry = { schemaVersion: 1; policies: PolicyEntry[] };

const sha = /^[0-9a-f]{64}$/;

/** Rejects entries the live runtime cannot serve; returns a list of problems (empty when valid). */
export function registryProblems(registry: PolicyRegistry): string[] {
  const problems: string[] = [];
  if (registry.schemaVersion !== 1) problems.push("schemaVersion must be 1");
  const ids = new Set<string>();
  for (const entry of registry.policies) {
    const at = (text: string) => problems.push(`${entry.id}: ${text}`);
    if (ids.has(entry.id)) at("duplicate id");
    ids.add(entry.id);
    if (entry.encoding !== encodingVersion) at(`unsupported encoding ${entry.encoding}`);
    if (entry.observationLength !== observationLength) at("observation length mismatch");
    if (entry.actionLength !== actionLength) at("action length mismatch");
    if (entry.cadence !== 10) at("cadence must be 10");
    if (!sha.test(entry.checkpoint.sha256) || !sha.test(entry.onnx.sha256)) at("bad sha256");
    if (!entry.supportedSizes.length || entry.supportedSizes.some(size => size < 1 || size > 15)) at("supported sizes must be 1-15");
    if (!policyArmies.includes(entry.army)) at(`unknown army ${entry.army}`);
    for (const evaluation of entry.evaluations)
      if (evaluation.wins > evaluation.games || (evaluation.distinctWins ?? 0) > (evaluation.distinctGames ?? Infinity))
        at(`evaluation ${evaluation.id} has impossible counts`);
  }
  return problems;
}

export const policyRegistry = manifest as PolicyRegistry;
export const policies: readonly PolicyEntry[] = policyRegistry.policies;
export const findPolicy = (id: string) => policies.find(entry => entry.id === id);
