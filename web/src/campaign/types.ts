// Grand Campaign core types (M-D1). Headless, deterministic, independent of the UI and the battle engine.
// Every number stored in a CampaignState is an integer so saves and digests are platform independent.
import type { UnitKind } from "../gameplay/catalog";
import type { Action } from "../gameplay/field";

export const campaignVersion = 1 as const;
export const campaignRules = "campaign-rules-v1" as const;

export type NationId = string;
export type ProvinceId = string;
export type ArmyId = number;
export type Terrain = "plains" | "hills" | "forest" | "marsh" | "mountains";

/** Static scenario data. Never stored in a save: saves reference it by `scenarioId`. */
export type NationDef = { id: NationId; name: string; adjective: string; capital: ProvinceId };
export type ProvinceDef = {
  id: ProvinceId; name: string; terrain: Terrain;
  /** Abstract map position (0–100) for the later parchment map; it has no rules effect. */
  x: number; y: number;
  baseIncome: number;
  city: { name: string; size: 1 | 2 | 3 } | null;
  /** 0 = none, 1 = fort, 2 = fortress. */
  fortress: 0 | 1 | 2;
  adjacent: ProvinceId[];
};
export type StartingArmy = { owner: NationId; location: ProvinceId; regiments: UnitKind[] };
export type Scenario = {
  id: string; name: string;
  nations: NationDef[];
  provinces: ProvinceDef[];
  /** Initial province owners. */
  owners: Record<ProvinceId, NationId>;
  startingTreasury: number;
  startingArmies: StartingArmy[];
  /** Initial non-peace relations, if any. */
  startingRelations?: { a: NationId; b: NationId; state: RelationState }[];
};

/** Mutable state. */
export type Regiment = { kind: UnitKind; strength: number };
export type Army = { id: ArmyId; owner: NationId; location: ProvinceId; regiments: Regiment[] };
export type Siege = { by: NationId; progress: number };
export type ProvinceState = { id: ProvinceId; owner: NationId; siege: Siege | null };
export type Ledger = { start: number; income: number; recruitment: number; upkeepDue: number; upkeepPaid: number; end: number };
export type NationState = { id: NationId; treasury: number; eliminated: boolean; ledger: Ledger | null };
export type RelationState = "peace" | "war" | "alliance" | "truce";
/** One entry per unordered nation pair, with a < b. `until` is the last turn of a truce. */
export type Relation = { a: NationId; b: NationId; state: RelationState; since: number; until: number | null };

export type CampaignState = {
  campaignVersion: typeof campaignVersion;
  rules: typeof campaignRules;
  scenarioId: string;
  seed: number;
  /** The next turn to be resolved; starts at 1. */
  turn: number;
  nextArmyId: number;
  nations: NationState[];
  provinces: ProvinceState[];
  armies: Army[];
  relations: Relation[];
};

export type Order =
  | { type: "move"; army: ArmyId; path: ProvinceId[] }
  | { type: "recruit"; province: ProvinceId; kind: UnitKind }
  | { type: "disband"; army: ArmyId }
  | { type: "declareWar"; target: NationId }
  | { type: "proposePeace"; target: NationId }
  | { type: "proposeAlliance"; target: NationId }
  | { type: "breakAlliance"; target: NationId };

/** Orders are submitted per nation and resolved simultaneously. */
export type OrderSet = Record<NationId, Order[]>;

export type Rejection = { nation: NationId; index: number; order: unknown; reason: string };

export type CampaignEvent = { turn: number; type: string; text: string; nation?: NationId; province?: ProvinceId; digest?: string };

/**
 * A turn as resolved. `governed` (M-D4) is present only on turns where an offline governor acted for at
 * least one nation; its orders are also in `orders`, so replay does not need it. `battles` (M-D5) is
 * present only on turns where a player fought a battle by hand; replay needs it to re-fight them.
 */
export type TurnRecord = {
  turn: number; orders: OrderSet; events: CampaignEvent[]; digest: string; governed?: GovernorReport[]; battles?: FoughtBattle[];
};

/** The side a player commands in a battle fought by hand (M-D5). */
export type BattleRole = "attacker" | "defender";
/**
 * A battle fought by hand in Field Command (M-D5): the player's timed actions only. The battle setup is
 * re-derived from the encounter and the outcome from re-simulating, so nothing here is trusted.
 */
export type FoughtBattle = {
  encounter: string;
  /** The nation whose player fought the battle. It must be the encounter's `role` side (M-D5 integrity). */
  nation: NationId;
  role: BattleRole;
  actions: { tick: number; action: Action }[];
};

/** Offline AI governors (M-D4). See docs/CAMPAIGN_DESIGN.md §9. */
export const governorVersion = "governor-v1" as const;
export type Posture = "hold" | "defend" | "opportunistic";
export type MandateLimits = {
  /** May offer peace to nations at war with it. */
  proposePeace: boolean;
  /** May offer alliances. */
  proposeAlliance: boolean;
  /** Gold the governor may spend on recruits per turn (0 = none). */
  maxSpend: number;
  /** May disband armies to balance the budget. */
  disband: boolean;
  /** At least one army stays in a garrisoned capital, and an ungarrisoned capital is reinforced. */
  keepCapitalGarrison: boolean;
};
/** Bounded authority over one nation for turns `from`..`until` inclusive. Never covers war or breaking alliances. */
export type Mandate = { nation: NationId; posture: Posture; from: number; until: number; limits: MandateLimits };
export type FilteredOrder = { order: Order; reason: string };
/** The audit trail of one governed turn for one nation. */
export type GovernorReport = {
  governor: typeof governorVersion;
  nation: NationId;
  mandate: Mandate;
  /** Orders issued (all accepted by the validator). */
  orders: Order[];
  /** Orders the governor considered but withheld: `mandate:*` (outside its authority) or `validator:*`. */
  filtered: FilteredOrder[];
  rationale: string[];
};
