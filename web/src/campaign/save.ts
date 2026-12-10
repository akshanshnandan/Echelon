// Versioned campaign saves (campaignVersion 1). A save holds the current state and the full turn history
// (orders as submitted, events, digest after each turn), so the state can be reproduced from seed + history.
import { createCampaign, resolveTurn, stateDigest } from "./campaign";
import { canonicalize, digestOf } from "./digest";
import { scenarioById } from "./map";
import type { TacticalBridge } from "./bridge";
import { campaignRules, campaignVersion, type CampaignState, type OrderSet, type TurnRecord } from "./types";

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
  /** SHA-256 over the canonical JSON of every other field. */
  digest: string;
};

/** A campaign in progress: state plus history, advanced one turn at a time. */
export type CampaignSession = { state: CampaignState; history: TurnRecord[]; bridge: string };

export function newSession(seed: number, bridge: TacticalBridge, scenarioId?: string): CampaignSession {
  return { state: createCampaign(seed, scenarioId), history: [], bridge: bridge.id };
}

export function playTurn(session: CampaignSession, orders: OrderSet, bridge: TacticalBridge) {
  if (bridge.id !== session.bridge) throw new Error(`Session uses ${session.bridge}, not ${bridge.id}`);
  const plain = JSON.parse(JSON.stringify(orders ?? {})) as OrderSet;
  const result = resolveTurn(session.state, plain, bridge);
  const record: TurnRecord = { turn: session.state.turn, orders: plain, events: result.events, digest: result.digest };
  return { session: { state: result.state, history: [...session.history, record], bridge: session.bridge }, result };
}

/** Serialises to canonical, sorted-key JSON. Saving a loaded save reproduces the same bytes. */
export function saveCampaign(session: CampaignSession): string {
  const { state, history, bridge } = session;
  const body = {
    format: saveFormat, campaignVersion, rules: campaignRules, scenarioId: state.scenarioId, seed: state.seed,
    bridge, state, stateDigest: stateDigest(state), history,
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
  return { state, history, bridge: save.bridge };
}

/**
 * Rebuilds the campaign from its seed and the orders in its history, re-fighting every battle with the
 * given bridge, and checks each turn's digest. Returns the rebuilt session; throws on divergence.
 */
export function replayCampaign(session: CampaignSession, bridge: TacticalBridge): CampaignSession {
  let replay = newSession(session.state.seed, bridge, session.state.scenarioId);
  for (const record of session.history) {
    replay = playTurn(replay, record.orders, bridge).session;
    if (replay.history[replay.history.length - 1].digest !== record.digest) throw new Error(`Campaign replay diverged at turn ${record.turn}`);
  }
  if (stateDigest(replay.state) !== stateDigest(session.state)) throw new Error("Campaign replay diverged from the saved state");
  return replay;
}
