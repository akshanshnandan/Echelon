/**
 * Runs a learned general against a handcrafted Arena general for spectators (lazily imported). The match
 * follows the Phase 38C research protocol the policy was evaluated with (OnlineMatch rules, no deployment,
 * one decision per side every 10 ticks, both sides deciding on the same frame and the learned side's command
 * applied first). Commands pass through the online decoder, and the result is an ordinary
 * `field-v5-online-v1` MatchRecording: any server or client can verify it with `verifyOnline` without the
 * model. If the policy cannot load or decide, the match fails; it never silently swaps in another general.
 */
import { createGeneral } from "../arena-v2/general";
import { draft, budgetFor, type Size } from "../gameplay/catalog";
import { battleLimitSeconds, dimensions, stepSeconds, type Setup, type Side } from "../gameplay/field";
import { FieldV5 } from "../gameplay/field-v5";
import { stableMovement } from "../gameplay/rules-v5";
import { agentProtocol } from "../arena-v2/general";
import { onlineRulesets, type MatchRecording } from "../multiplayer/protocol";
import { learnedArenaRequest, type LearnedArenaRequest } from "./arena-menu";
import { policyCadence } from "./battle";
import { percentile } from "./commander";
import { pointsOf } from "./headless";
import { decodeOnlineCommand } from "./online-command";
import { browserLoader, type Loader } from "./play";
import { findPolicy } from "./registry";
import { createPolicyCommander } from "./runtime";

export type LearnedArenaMatch = {
  recording: MatchRecording;
  request: LearnedArenaRequest;
  policy: { id: string; label: string; side: Side; encoding: string; modelSha256: string };
  stats: { decisions: number; commands: number; passes: number; rejected: number; opponentRejected: number;
    latencyMs: { p50: number | null; p95: number | null } };
};

const opposite = (side: Side): Side => side === "blue" ? "red" : "blue";

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** The research-match setup (as `researchSetup`), with both sides fielding the policy's training army. */
export function learnedArenaSetup(request: LearnedArenaRequest): Setup {
  const entry = findPolicy(request.policyId);
  if (!entry) throw Error("Unknown learned general");
  const size = request.size as Size;
  const army = draft(entry.army, size);
  return { size, budget: budgetFor(size), difficulty: "Officer", movement: stableMovement,
    map: request.map as Setup["map"], mode: "classic", blue: army, red: [...army] };
}

export async function playLearnedArenaMatch(request: LearnedArenaRequest,
  options: { loader?: Loader; onProgress?: (fraction: number) => void } = {}): Promise<LearnedArenaMatch> {
  const checked = learnedArenaRequest({ [request.policySide]: `learned:${request.policyId}`,
    [opposite(request.policySide)]: request.opponent, seed: request.seed, size: request.size, map: request.map } as
    { blue: string; red: string; seed: number; size: number; map: string });
  if (!checked?.request) throw Error(checked?.problem ?? "Not a learned-general match");
  const entry = findPolicy(request.policyId)!;
  const network = await (options.loader ?? browserLoader)(entry);
  const setup = learnedArenaSetup(request);
  const commander = createPolicyCommander(network, setup, request.policySide);
  const enemy = opposite(request.policySide);
  const general = createGeneral(request.opponent, request.seed * 2 + 1);

  // As OnlineMatch: a v5 field begun at construction; commands decoded, capped at 4000 and logged on acceptance.
  const field = new FieldV5(setup);
  if (!field.dispatch({ type: "begin" })) throw Error("Battle did not begin");
  const commands: MatchRecording["commands"] = [];
  const submit = (side: Side, input: unknown) => {
    const action = decodeOnlineCommand(field, side, input);
    if (!action || commands.length >= 4000 || !field.dispatch(action, side)) return false;
    commands.push({ tick: field.frame.tick, side, action });
    return true;
  };
  const { width, height } = dimensions(setup.size);
  const points = pointsOf(field);
  const max = battleLimitSeconds(setup.size) / stepSeconds;
  const start = field.frame.tick;
  let opponentRejected = 0;
  while (field.frame.phase === "battle" && field.frame.tick < max) {
    const tick = field.frame.tick;
    if ((tick - start) % policyCadence === 0) {
      const planned = general.decide({ protocol: agentProtocol, side: enemy, size: setup.size, width, height, points,
        frame: structuredClone(field.frame) });
      const decision = await commander.decide(field.frame);
      if (decision.command && !submit(request.policySide, decision.command)) commander.noteRejected();
      if (planned && !submit(enemy, planned)) opponentRejected++;
      if ((tick - start) % (policyCadence * 20) === 0) options.onProgress?.(tick / max);
    }
    field.step();
  }
  if (!field.frame.result) throw Error("Match did not finish");
  // Same body, key order and digest input as OnlineMatch.recording().
  const body = { version: onlineRulesets.v5, setup: field.setup, commands, final: field.frame };
  const digest = await sha256Hex(JSON.stringify({ ...body, events: field.events }));
  const { stats } = commander;
  options.onProgress?.(1);
  return { recording: structuredClone({ ...body, digest }), request: checked.request,
    policy: { id: entry.id, label: entry.label, side: request.policySide, encoding: entry.encoding, modelSha256: entry.onnx.sha256 },
    stats: { decisions: stats.decisions, commands: stats.commands, passes: stats.passes, rejected: stats.rejected, opponentRejected,
      latencyMs: { p50: percentile(stats.latenciesMs, .5), p95: percentile(stats.latenciesMs, .95) } } };
}
