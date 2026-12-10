/**
 * Policy registry: the manifest behind the opponent picker and the Arena. Kept free of runtime imports so
 * the Play page can list learned generals without loading the encoder; validation lives in registry-check.ts.
 */
import manifest from "./policy-registry.json";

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
    map: string; size: number | number[]; roster: string; opponentRoster: string; opponents: string[]; plan: string };
  /** Regiments per side the policy may command in Play (beyond these, evaluations show it fails). */
  supportedSizes: number[];
  /** The preset army the policy fields in Play: the roster it was trained with. */
  army: PolicyArmy;
  evaluations: PolicyEvaluation[];
};

export const policyArmies = ["Vanguard", "Bulwark", "Outriders"] as const;
export type PolicyArmy = typeof policyArmies[number];

export type PolicyRegistry = { schemaVersion: 1; policies: PolicyEntry[] };

export const policyRegistry = manifest as PolicyRegistry;
export const policies: readonly PolicyEntry[] = policyRegistry.policies;
export const findPolicy = (id: string) => policies.find(entry => entry.id === id);
