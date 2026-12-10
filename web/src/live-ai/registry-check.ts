import { actionLength, encodingVersion, observationLength } from "./observation";
import { policyArmies, type PolicyRegistry } from "./registry";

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
