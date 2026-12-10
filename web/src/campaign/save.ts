// Versioned campaign saves (campaignVersion 1). A save holds the current state and the full turn history
// (orders as submitted, events, digest after each turn), so the state can be reproduced from seed + history.
import { createCampaign, resolveTurn, stateDigest } from "./campaign";
import { canonicalize, digestOf } from "./digest";
import { scenarioById } from "./map";
import type { TacticalBridge } from "./bridge";
import { foughtProblem, handoffBridge } from "./handoff";
import { currentMandates, governedProblem, mandateProblem } from "./mandate";
import { campaignRules, campaignVersion, type CampaignState, type FoughtBattle, type Mandate, type OrderSet, type TurnRecord } from "./types";

export const saveFormat = "echelon-campaign-save" as const;
export type CampaignSave = {
  format: typeof saveFormat;
  campaignVersion: typeof campaignVersion;
  rules: typeof campaignRules;
  scenarioId: string;
  seed: number;
  /** Tactical resolver the battles in `history` were fought with. */
  bridge: string;
  state: CampaignState;
  stateDigest: string;
  history: TurnRecord[];
  /** Offline-governor mandates in force (M-D4), sorted by nation. Omitted when there are none. */
  mandates?: Mandate[];
  /** SHA-256 over the canonical JSON of every other field. */
  digest: string;
};

/**
 * A campaign in progress: state plus history, advanced one turn at a time. `mandates` (M-D4) lives outside
 * the state, so delegating to a governor never changes a state digest.
 */
export type CampaignSession = { state: CampaignState; history: TurnRecord[]; bridge: string; mandates?: Mandate[] };

export function newSession(seed: number, bridge: TacticalBridge, scenarioId?: string): CampaignSession {
  return { state: createCampaign(seed, scenarioId), history: [], bridge: bridge.id };
}

/**
 * Resolves one turn. `fought` (M-D5) lists battles the players fought by hand this turn (see `pendingBattle`);
 * each must match an encounter of the turn. They are re-fought here and stored in `record.battles`.
 */
export function playTurn(session: CampaignSession, orders: OrderSet, bridge: TacticalBridge, fought?: readonly FoughtBattle[]) {
  if (bridge.id !== session.bridge) throw new Error(`Session uses ${session.bridge}, not ${bridge.id}`);
  const plain = JSON.parse(JSON.stringify(orders ?? {})) as OrderSet;
  const battles = fought?.length ? JSON.parse(JSON.stringify(fought)) as FoughtBattle[] : [];
  const problem = battles.length ? foughtProblem(battles, session.state.turn) : null;
  if (problem) throw new Error(`Fought battles rejected: ${problem}`);
  const wrapped = handoffBridge(bridge, battles);
  const result = resolveTurn(session.state, plain, battles.length ? wrapped : bridge);
  const unused = battles.find(battle => !wrapped.used.has(battle.encounter));
  if (unused) throw new Error(`Fought battle ${unused.encounter} matches no battle this turn`);
  // `battles` is written only when present, so turns without hand-fought battles save exactly as before.
  const record: TurnRecord = {
    turn: session.state.turn, orders: plain, events: result.events, digest: result.digest, ...(battles.length ? { battles } : {}),
  };
  // Mandates (M-D4) ride along, minus those that expired or whose nation was eliminated this turn.
  const { mandates: previous, ...rest } = session;
  const mandates = currentMandates(result.state, previous);
  const next: CampaignSession = { ...rest, state: result.state, history: [...session.history, record] };
  return { session: mandates.length ? { ...next, mandates } : next, result };
}

/** Serialises to canonical, sorted-key JSON. Saving a loaded save reproduces the same bytes. */
export function saveCampaign(session: CampaignSession): string {
  const { state, history, bridge } = session;
  const mandates = currentMandates(state, session.mandates);
  // `mandates` is written only when non-empty, so saves without governors are byte-identical to pre-M-D4 saves.
  const body = {
    format: saveFormat, campaignVersion, rules: campaignRules, scenarioId: state.scenarioId, seed: state.seed,
    bridge, state, stateDigest: stateDigest(state), history, ...(mandates.length ? { mandates } : {}),
  };
  return `${JSON.stringify(canonicalize({ ...body, digest: digestOf(body) }), null, 2)}\n`;
}

const fail = (reason: string): never => { throw new Error(`Invalid campaign save: ${reason}`); };

/** Parses and checks a save. Throws on unknown versions, tampering or inconsistent state. */
export function loadCampaign(text: string): CampaignSession {
  let save: CampaignSave;
  try { save = JSON.parse(text); } catch { return fail("not JSON"); }
  if (!save || typeof save !== "object" || save.format !== saveFormat) fail("unknown format");
  if (save.campaignVersion !== campaignVersion) fail(`unsupported campaignVersion ${String(save.campaignVersion)}`);
  if (save.rules !== campaignRules) fail(`unsupported rules ${String(save.rules)}`);
  const { digest, ...body } = save;
  if (digestOf(body) !== digest) fail("digest mismatch");
  scenarioById(save.scenarioId);
  const { state, history } = save;
  if (state.campaignVersion !== campaignVersion || state.scenarioId !== save.scenarioId || state.seed !== save.seed) fail("state header mismatch");
  if (stateDigest(state) !== save.stateDigest) fail("state digest mismatch");
  if (!Array.isArray(history) || state.turn !== history.length + 1) fail("history does not match the turn");
  if (history.length && history[history.length - 1].digest !== save.stateDigest) fail("last turn digest mismatch");
  history.forEach((record, index) => { if (record.turn !== index + 1) fail(`history turn ${index + 1} out of order`); });
  const nations = scenarioById(save.scenarioId).nations.map(n => n.id);
  history.forEach(record => { const problem = governedProblem(record, nations); if (problem) fail(`turn ${record.turn}: ${problem}`); });
  history.forEach(record => {
    const problem = "battles" in record ? foughtProblem(record.battles, record.turn) : null;
    if (problem) fail(`turn ${record.turn}: ${problem}`);
    const governed = record.battles?.find(battle => record.governed?.some(report => report.nation === battle.nation));
    if (governed) fail(`turn ${record.turn}: battle ${governed.encounter} was fought for ${governed.nation}, which was governed`);
  });
  if ("mandates" in save) {
    const { mandates } = save;
    if (!Array.isArray(mandates) || !mandates.length) fail("mandates must be a non-empty list");
    mandates!.forEach((mandate, index) => {
      const problem = mandateProblem(mandate, nations);
      if (problem) fail(`mandate ${index}: ${problem}`);
      if (index && mandate.nation <= mandates![index - 1].nation) fail("mandates not sorted by nation");
      if (mandate.until < state.turn || state.nations.find(n => n.id === mandate.nation)!.eliminated) fail(`stale mandate for ${mandate.nation}`);
    });
    return { state, history, bridge: save.bridge, mandates: mandates! };
  }
  return { state, history, bridge: save.bridge };
}

/**
 * Rebuilds the campaign from its seed and the orders in its history, re-fighting every battle with the
 * given bridge (and every hand-fought battle from its recorded actions), and checks each turn's digest.
 * Returns the rebuilt session; throws on divergence.
 */
export function replayCampaign(session: CampaignSession, bridge: TacticalBridge): CampaignSession {
  let replay = newSession(session.state.seed, bridge, session.state.scenarioId);
  for (const record of session.history) {
    replay = playTurn(replay, record.orders, bridge, record.battles).session;
    const last = replay.history.length - 1;
    if (replay.history[last].digest !== record.digest) throw new Error(`Campaign replay diverged at turn ${record.turn}`);
    // A hand-fought battle's outcome digest (in its battle event) covers the player's actions, so the events
    // must match too: a swapped battle that happens to leave the same casualties is still caught.
    if (record.battles && digestOf(replay.history[last].events) !== digestOf(record.events))
      throw new Error(`Campaign replay diverged at turn ${record.turn} (battle events)`);
    // Governor reports are audit data, not inputs: carry them over (verifyGovernors re-derives them).
    if (record.governed) replay.history[last] = { ...replay.history[last], governed: record.governed };
  }
  if (stateDigest(replay.state) !== stateDigest(session.state)) throw new Error("Campaign replay diverged from the saved state");
  return session.mandates ? { ...replay, mandates: session.mandates } : replay;
}
