// Diplomacy foundations: war, peace, alliance and truce, plus a deterministic acceptance function.
import { armiesOf, borders, liveNation, nationStrength, relation, relationEntry, truceTurns } from "./world";
import type { CampaignState, NationId, Order, RelationState } from "./types";

export type DiplomaticOrder = Extract<Order, { type: "declareWar" | "proposePeace" | "proposeAlliance" | "breakAlliance" }>;
export const diplomaticTypes = ["declareWar", "proposePeace", "proposeAlliance", "breakAlliance"] as const;

/**
 * Allowed transitions (peace is the default state of every pair):
 *   peace    --declareWar-->               war
 *   war      --proposePeace (accepted)-->  truce (lasts `truceTurns` turns)
 *   truce    --expiry-->                   peace
 *   peace    --proposeAlliance (accepted)-> alliance
 *   alliance --breakAlliance-->            peace
 * Everything else is rejected with a reason.
 */
export function diplomacyProblem(state: CampaignState, nation: NationId, order: DiplomaticOrder): string | null {
  if (typeof order.target !== "string" || !liveNation(state, order.target)) return "unknown-nation";
  if (order.target === nation) return "self-target";
  const current = relation(state, nation, order.target) as RelationState;
  const need: Record<DiplomaticOrder["type"], RelationState> = {
    declareWar: "peace", proposePeace: "war", proposeAlliance: "peace", breakAlliance: "alliance",
  };
  if (current === need[order.type]) return null;
  if (order.type === "declareWar") return current === "truce" ? "truce-active" : current === "alliance" ? "allied" : "already-at-war";
  if (order.type === "proposePeace") return "not-at-war";
  if (order.type === "proposeAlliance") return current === "truce" ? "truce-active" : current === "war" ? "at-war" : "already-allied";
  return "not-allied";
}

export function setRelation(state: CampaignState, x: NationId, y: NationId, next: RelationState) {
  const entry = relationEntry(state, x, y);
  if (!entry) throw new Error(`No relation between ${x} and ${y}`);
  entry.state = next;
  entry.since = state.turn;
  entry.until = next === "truce" ? state.turn + truceTurns : null;
}

const liveNations = (state: CampaignState) => state.nations.filter(n => !n.eliminated).map(n => n.id);
const enemiesOf = (state: CampaignState, nation: NationId) =>
  liveNations(state).filter(other => relation(state, nation, other) === "war");
const alliesOf = (state: CampaignState, nation: NationId) =>
  liveNations(state).filter(other => relation(state, nation, other) === "alliance");

/**
 * Peace acceptance. The target accepts when it is not clearly winning (it is at most 25% stronger than
 * the proposer), after 12 turns of war, or when it has no field army left. Integer arithmetic only.
 */
export function acceptsPeace(state: CampaignState, target: NationId, proposer: NationId): boolean {
  const entry = relationEntry(state, target, proposer);
  if (!entry || entry.state !== "war") return false;
  const mine = nationStrength(state, target), theirs = nationStrength(state, proposer);
  return mine * 4 <= theirs * 5 || state.turn - entry.since >= 12 || armiesOf(state, target).length === 0;
}

/**
 * Alliance acceptance. The target refuses if either side is at war with an ally of the other. It
 * accepts when the two share an enemy, or when both border a third nation stronger than either of them.
 */
export function acceptsAlliance(state: CampaignState, target: NationId, proposer: NationId): boolean {
  if (relation(state, target, proposer) !== "peace") return false;
  const clash = (x: NationId, y: NationId) => alliesOf(state, x).some(ally => relation(state, y, ally) === "war");
  if (clash(target, proposer) || clash(proposer, target)) return false;
  const shared = enemiesOf(state, target).some(enemy => relation(state, proposer, enemy) === "war");
  if (shared) return true;
  const limit = Math.max(nationStrength(state, target), nationStrength(state, proposer));
  return liveNations(state).some(third => third !== target && third !== proposer &&
    borders(state, target, third) && borders(state, proposer, third) && nationStrength(state, third) > limit);
}

/** Truces end after their last turn. Returns the pairs that returned to peace. */
export function expireTruces(state: CampaignState): [NationId, NationId][] {
  const ended: [NationId, NationId][] = [];
  for (const entry of state.relations) {
    if (entry.state === "truce" && entry.until !== null && entry.until < state.turn) {
      entry.state = "peace";
      entry.since = state.turn;
      entry.until = null;
      ended.push([entry.a, entry.b]);
    }
  }
  return ended;
}
