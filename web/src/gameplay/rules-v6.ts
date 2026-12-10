import type { Engagement } from "./rules-v4";
import type { UnitV5 } from "./rules-v5";

/**
 * Third experimental revision (Workstream B, docs/workstreams/b-tactics.md §7). Every change is
 * aimed at a weakness measured in the v5 audit; v1-v5 classes and recordings are untouched.
 */
export const version6 = "field-command-v6-experimental";

/** The individual v6 changes. Recordings always use all of them; toggles exist for ablation runs. */
export type RulesV6Changes = {
  /** Routed formations clear of enemies for `regroupTicks` regroup once, at reduced morale (audit item 6). */
  autoRegroup: boolean;
  /** Artillery shot strength falls off beyond half range, to 60 % at maximum range (item 7). */
  artilleryFalloff: boolean;
  /** A formed square fires at full strength against mounted targets (item 8). */
  squareVolley: boolean;
  /** A cavalry charge strikes the sector it was launched into, even if the target turns (item 9). */
  chargeSector: boolean;
  /** Special regiments use their advertised range (rifles 21 instead of the archer 18) (item 10). */
  specialRange: boolean;
};

export const rulesV6Changes: Readonly<RulesV6Changes> = Object.freeze({
  autoRegroup: true, artilleryFalloff: true, squareVolley: true, chargeSector: true, specialRange: true,
});

/** Ticks (0.2 s) a routed formation must spend with no active enemy within `regroupClearance`. */
export const regroupTicks = 75;
/** Same safety radius as a manual rally. */
export const regroupClearance = 13;
/** Morale after an automatic regroup (a manual rally restores 45). */
export const regroupMorale = 35;
/** Fraction of full strength an artillery shot keeps at maximum range. */
export const artilleryFalloffFloor = 0.6;

export type UnitV6 = UnitV5 & {
  /** Consecutive ticks a routed formation has been clear of enemies (0 when not routing). */
  regroupClear: number;
  /** Sector of the target a running cavalry charge was launched into. */
  chargeSector: Engagement | null;
};
