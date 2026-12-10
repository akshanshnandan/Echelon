// Campaign battle prompt flow (M-D6): which of this turn's battles the player is asked about, and what the
// prompt shows. No rules live here. Encounters, the auto-resolve forecast, the Field Command handoff and the
// fought outcome all come from the headless core (web/src/campaign/handoff.ts).
import {
  analyticBridge, detachments, outcomeOfFought, pendingBattle, playTurn, world, previewBattle, sideOf,
  type BattleEncounter, type BattleOutcome, type BattleRole, type CampaignSession, type FoughtBattle,
  type NationId, type OrderSet, type PendingBattle, type TurnResult,
} from "../campaign";
import { catalog, type UnitKind } from "../gameplay/catalog";
import { nationName, provinceName } from "./labels";

/** The turn being resolved while the player answers battle prompts. Nothing is played until all are answered. */
export type TurnInProgress = {
  /** The full order set, built once when End turn was pressed. */
  orders: OrderSet;
  /** Battles fought by hand so far this turn. */
  fought: FoughtBattle[];
  /** Encounters the player chose to auto-resolve. */
  auto: string[];
};

export const startTurn = (orders: OrderSet): TurnInProgress => ({ orders, fought: [], auto: [] });

/** The player's side in an encounter, or null when it is someone else's battle. */
export function playerRole(encounter: BattleEncounter, player: NationId): BattleRole | null {
  return sideOf(encounter, player);
}

/** The next battle of this turn the player has to decide on, or null when the turn can be played. */
export function nextBattle(session: CampaignSession, turn: TurnInProgress, player: NationId): PendingBattle | null {
  return pendingBattle(session.state, turn.orders, analyticBridge, turn.fought,
    encounter => (turn.auto.includes(encounter.id) ? null : playerRole(encounter, player)));
}

/** Plays the turn with every fought battle; auto-resolved and other battles go through the analytic bridge. */
export function finishTurn(session: CampaignSession, turn: TurnInProgress): { session: CampaignSession; result: TurnResult } {
  return playTurn(session, turn.orders, analyticBridge, turn.fought.length ? turn.fought : undefined);
}

export type RegimentLine = { kind: UnitKind; name: string; strength: number; fielded: boolean };
export type SideSummary = {
  role: BattleRole;
  nation: NationId;
  name: string;
  you: boolean;
  regiments: RegimentLine[];
  strength: number;
  fielded: number;
  reserve: number;
  /** Total strength after the auto-resolve forecast. */
  forecast: number;
};
export type BattleSummary = {
  id: string;
  province: string;
  terrain: string;
  fortress: string | null;
  map: "Crossroads" | "Orchard";
  size: number;
  attacker: SideSummary;
  defender: SideSummary;
  forecast: { winner: BattleRole; resolver: string };
  /** What fighting it by hand does and does not model. Shown so the choice is honest. */
  limits: string[];
  /**
   * Fielded regiments below full strength, per side. Field Command fields them at full establishment, so a
   * worn side fights harder by hand than in auto-resolve (verifier-2 #517.2). The prompt says so plainly.
   */
  worn: Record<BattleRole, number>;
};

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Everything the prompt shows, derived from the encounter, the handoff and the analytic preview. */
export function battleSummary(pending: PendingBattle, player: NationId, session: CampaignSession): BattleSummary {
  const { encounter, handoff } = pending;
  const { state } = session;
  const split = detachments(encounter);
  const preview = previewBattle(encounter);
  const side = (role: BattleRole): SideSummary => {
    const s = encounter[role];
    const picked = new Set(split[role].picked);
    const regiments = s.regiments.map((r, i) => ({ kind: r.kind, name: catalog[r.kind].name, strength: r.strength, fielded: picked.has(i) }));
    return {
      role, nation: s.nation, name: nationName(state, s.nation), you: s.nation === player, regiments,
      strength: sum(s.regiments.map(r => r.strength)), fielded: picked.size, reserve: s.regiments.length - picked.size,
      forecast: sum(preview[role]),
    };
  };
  const fortress = encounter.fortress ? `${encounter.fortress === 2 ? "Strong fortress" : "Fortress"}${encounter.defenderHoldsFortress ? ", held by the defender" : ""}` : null;
  const limits = [
    "In Field Command every fielded regiment fights at full establishment; survivors are scaled back to campaign strength.",
    "Terrain and fortifications count in auto-resolve only, not on the Field Command map.",
  ];
  const reserves = side("attacker").reserve + side("defender").reserve;
  if (reserves) limits.push(`Regiments beyond the size-${handoff.setup.size} battle stay in reserve and take no losses.`);
  const worn = (role: BattleRole) => split[role].picked.filter(i => encounter[role].regiments[i].strength < world.fullStrength(encounter[role].regiments[i].kind)).length;
  return {
    id: encounter.id,
    province: provinceName(state, encounter.province),
    terrain: capital(encounter.terrain),
    fortress,
    map: handoff.setup.map === "crossroads" ? "Crossroads" : "Orchard",
    size: handoff.setup.size,
    attacker: side("attacker"),
    defender: side("defender"),
    forecast: { winner: preview.winner, resolver: preview.resolver },
    limits,
    worn: { attacker: worn("attacker"), defender: worn("defender") },
  };
}

export type BattleReport = {
  id: string; province: string; winner: BattleRole; you: BattleRole;
  names: Record<BattleRole, string>; before: Record<BattleRole, number>; after: Record<BattleRole, number>;
};

/** The campaign result of a battle fought by hand, from the core's re-fight (nothing reported is trusted). */
export function battleReport(pending: PendingBattle, fought: FoughtBattle, session: CampaignSession): BattleReport {
  const { encounter } = pending;
  const outcome: BattleOutcome = outcomeOfFought(encounter, fought);
  const total = (role: BattleRole) => sum(encounter[role].regiments.map(r => r.strength));
  return {
    id: encounter.id,
    province: provinceName(session.state, encounter.province),
    winner: outcome.winner,
    you: pending.role,
    names: { attacker: nationName(session.state, encounter.attacker.nation), defender: nationName(session.state, encounter.defender.nation) },
    before: { attacker: total("attacker"), defender: total("defender") },
    after: { attacker: sum(outcome.attacker), defender: sum(outcome.defender) },
  };
}
