/**
 * Arena spectator contract for learned generals (Workstream C, M-C2). This module is light: the Arena page
 * imports it statically to list registry policies next to the handcrafted generals. Running a match imports
 * `./arena` dynamically, which loads the encoder and onnxruntime-web only then.
 *
 * Presentation belongs to the imperial UI layer; this module only supplies values, labels and honest copy.
 */
import { policyIds, type PolicyId } from "../arena-v2/general";
import type { Side } from "../gameplay/field";
import { findPolicy, policies, type PolicyEntry } from "./registry";

export const learnedPrefix = "learned:";
/** Maps a learned general may be watched on: the fixed maps it was evaluated on in the Arena rules. */
export const learnedArenaMaps = ["crossroads", "orchard"] as const;
export type LearnedArenaMap = typeof learnedArenaMaps[number];
/** Arena development seeds (the same pool the hosted V2 Arena accepts); never a reserved final-test pool. */
export const learnedArenaSeeds = { min: 1000, max: 1999 } as const;

export type LearnedArenaGeneral = {
  /** `<select>` value: `learned:<policy id>`. */
  value: string;
  policyId: string;
  label: string;
  /** Registry description: what it was trained and tested on. */
  description: string;
  /** Always true: learned generals are a research preview. */
  preview: true;
  /** The preset army it fields (its training roster); the opposing general fields the same army. */
  army: PolicyEntry["army"];
  sizes: readonly number[];
  maps: readonly LearnedArenaMap[];
  /** Headline Arena evaluation from the registry, with distinct counts and the artifact that holds it. */
  evaluation: { wins: number; games: number; distinctWins: number; distinctGames: number; seeds: number[]; artifact: string } | null;
};

export type LearnedArenaRequest = {
  policyId: string; policySide: Side; opponent: PolicyId; seed: number; size: number; map: string;
};

const arenaEvaluationId = "live-arena";

export function learnedArenaGenerals(): LearnedArenaGeneral[] {
  return policies.map(entry => {
    const evaluation = entry.evaluations.find(item => item.id === arenaEvaluationId);
    return { value: learnedPrefix + entry.id, policyId: entry.id, label: entry.label, description: entry.description,
      preview: true, army: entry.army, sizes: entry.supportedSizes, maps: learnedArenaMaps,
      evaluation: evaluation ? { wins: evaluation.wins, games: evaluation.games,
        distinctWins: evaluation.distinctWins ?? evaluation.wins, distinctGames: evaluation.distinctGames ?? evaluation.games,
        seeds: evaluation.seeds, artifact: evaluation.artifact } : null };
  });
}

/** The policy id behind a `<select>` value, or null for handcrafted generals. */
export function learnedPolicyId(value: string): string | null {
  if (!value.startsWith(learnedPrefix)) return null;
  const id = value.slice(learnedPrefix.length);
  return findPolicy(id) ? id : null;
}

/**
 * Builds a match request from the two seat choices, or explains why it cannot run. Exactly one seat must be
 * a learned general; the other must be one of the four handcrafted Arena generals.
 */
export function learnedArenaRequest(choice: { blue: string; red: string; seed: number; size: number; map: string }):
  { request: LearnedArenaRequest; problem: null } | { request: null; problem: string } | null {
  const blue = learnedPolicyId(choice.blue), red = learnedPolicyId(choice.red);
  if (!blue && !red) return null;
  const fail = (problem: string) => ({ request: null, problem });
  if (blue && red) return fail("Choose a handcrafted general for one side: learned generals cannot yet face each other here.");
  const policyId = (blue ?? red)!, policySide: Side = blue ? "blue" : "red";
  const opponent = (blue ? choice.red : choice.blue) as PolicyId;
  if (!policyIds.includes(opponent)) return fail("The other side must be one of the four handcrafted generals.");
  const entry = findPolicy(policyId)!;
  if (!entry.supportedSizes.includes(choice.size))
    return fail(`${entry.label} commands ${entry.supportedSizes.join(", ")} regiments per side only.`);
  if (!(learnedArenaMaps as readonly string[]).includes(choice.map))
    return fail(`${entry.label} can be watched on Crossroads or Orchard only.`);
  if (!Number.isInteger(choice.seed) || choice.seed < learnedArenaSeeds.min || choice.seed > learnedArenaSeeds.max)
    return fail(`Use a seed from ${learnedArenaSeeds.min} to ${learnedArenaSeeds.max}.`);
  return { request: { policyId, policySide, opponent, seed: choice.seed, size: choice.size, map: choice.map }, problem: null };
}
