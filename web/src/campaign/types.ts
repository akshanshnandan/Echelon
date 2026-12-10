// Grand Campaign core types (M-D1). Headless, deterministic, independent of the UI and the battle engine.
// Every number stored in a CampaignState is an integer so saves and digests are platform independent.
import type { UnitKind } from "../gameplay/catalog";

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

export type TurnRecord = { turn: number; orders: OrderSet; events: CampaignEvent[]; digest: string };
