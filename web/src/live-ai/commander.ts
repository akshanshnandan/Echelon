import type { Frame } from "../gameplay/field";
import type { Command } from "../multiplayer/protocol";
import { maskedArgmax, type PolicyNetwork } from "./network";
import { observeCandidates, type CandidateContext } from "./observation";

export type PolicyDecision = { tick: number; index: number; command: Command | null; ms: number };

export type CommanderStats = {
  decisions: number; passes: number; commands: number;
  /** Network picked an index outside the legal mask (impossible after masking; counted to prove it). */
  illegalSelections: number;
  /** Legal candidate refused by the engine at dispatch. */
  rejected: number;
  latenciesMs: number[];
};

/**
 * A learned commander for one side. It observes a FieldV5 frame through the frozen
 * field-v5-candidates-v1 encoding, asks the network for logits, and returns the chosen candidate
 * command. It never touches the field: the caller dispatches the command and reports rejection.
 */
export class PolicyCommander {
  readonly stats: CommanderStats = { decisions: 0, passes: 0, commands: 0, illegalSelections: 0, rejected: 0, latenciesMs: [] };

  constructor(readonly network: PolicyNetwork, readonly context: CandidateContext,
    private readonly clock: () => number = () => performance.now()) {}

  async decide(frame: Frame): Promise<PolicyDecision> {
    const started = this.clock();
    const { observation, mask, choices } = observeCandidates(frame, this.context);
    const logits = await this.network.logits(observation);
    const index = maskedArgmax(logits, mask);
    const ms = this.clock() - started;
    if (!mask[index]) this.stats.illegalSelections++;
    const command = index === 0 ? null : structuredClone(choices[index]?.command ?? null);
    this.stats.decisions++;
    this.stats.latenciesMs.push(ms);
    if (command) this.stats.commands++; else this.stats.passes++;
    return { tick: frame.tick, index, command, ms };
  }

  noteRejected() { this.stats.rejected++; }
}

export function percentile(values: readonly number[], fraction: number) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1))];
}
