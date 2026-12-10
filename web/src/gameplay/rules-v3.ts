import { artillery, catalog, mounted, sizes, type Size, type UnitKind } from "./catalog";
import { stepSeconds, validSetup, type Point, type Setup, type Unit } from "./field";
import { rulesV2, version2 } from "./rules-v2";
import { version } from "./field";
import { version4 } from "./rules-v4";
import { coordinatedCommander, rallyCommander, stableMovement, version5 } from "./rules-v5";
import { version6 } from "./rules-v6";
import { validateBattlefield } from "./battlefield-generator";
import { specialRegiments, validFactions, type SpecialRegimentId } from "./factions";

export const version3 = "field-command-v3";
/** v6 is v5 plus versioned rule changes: it shares v5's unit state (factions, specials, stances, formations). */
export const v5Family = (ruleset: string) => ruleset === version5 || ruleset === version6;
export type FieldVersion = typeof version | typeof version2 | typeof version3 | typeof version4 | typeof version5 |
  typeof version6;
export type Activity = "holding" | "marching" | "engaging" | "reloading" | "charging" |
  "withdrawing" | "exhausted" | "routing";
export type TacticalAction =
  | { type: "charge"; ids: number[]; target: number }
  | { type: "withdraw"; ids: number[]; point: Point };
export type UnitV3 = Unit & {
  energy: number; activity: Activity; chargeUntil: number; chargeReady: number;
  chargeTarget: number | null; withdrawalUntil: number; withdrawalActive: boolean;
  movementModifier: number;
};

// IDs are dense array indices: Blue 0..blue.length-1, then Red through total-1.
// They never change during a battle, even when a formation is destroyed.
export function formationId(side: "blue" | "red", slot: number, blueCount: number) {
  return side === "blue" ? slot : blueCount + slot;
}

export function legalArmyV3(army: readonly UnitKind[], size: Size, budget: number): boolean {
  return Array.isArray(army) && sizes.includes(size) && army.length >= 1 && army.length <= size &&
    army.every(kind => Object.hasOwn(catalog, kind)) &&
    army.reduce((sum: number, kind: UnitKind) => sum + catalog[kind].cost, 0) <= budget &&
    army.filter(artillery).length <= Math.ceil(size / 4);
}

export function validSetupV3(setup: Setup): boolean {
  return !!setup && sizes.includes(setup.size) && Number.isInteger(setup.budget) &&
    setup.budget >= setup.size * 80 && setup.budget <= setup.size * 165 &&
    ["Cadet", "Officer", "Veteran"].includes(setup.difficulty) &&
    legalArmyV3(setup.blue, setup.size, setup.budget) &&
    legalArmyV3(setup.red, setup.size, setup.budget);
}

export function validSetupForVersion(setup: Setup, ruleset: FieldVersion): boolean {
  return ruleset === version5 || ruleset === version6 ? validSetupV5(setup) :
    ruleset === version4 ? validSetupV3(setup) &&
    [undefined, "aggressive", "balanced", "defensive"].includes(setup.doctrine)
    : ruleset === version3 ? validSetupV3(setup) : validSetup(setup);
}

export function validSetupV5(setup: Setup): boolean {
  const legal = (army: readonly UnitKind[]) => Array.isArray(army) && army.length >= 1 && army.length <= setup.size &&
    army.every(kind => Object.hasOwn(catalog, kind)) &&
    army.reduce((sum: number, kind: UnitKind) => sum + catalog[kind].cost, 0) <= setup.budget &&
    army.filter(artillery).length <= Math.ceil(setup.size / 4);
  return !!setup && [4, 8, 15, 25].includes(setup.size) && Number.isInteger(setup.budget) &&
    setup.budget >= setup.size * 80 && setup.budget <= setup.size * 165 &&
    ["Cadet", "Officer", "Veteran"].includes(setup.difficulty) && legal(setup.blue) && legal(setup.red) &&
    [undefined, "aggressive", "balanced", "defensive"].includes(setup.doctrine) &&
    [undefined, "classic", "multiple", "elimination"].includes(setup.mode) &&
    [undefined, coordinatedCommander, rallyCommander].includes(setup.commander) &&
    [undefined, stableMovement].includes(setup.movement) &&
    validFactions(setup) &&
    (!setup.generated || validateBattlefield(setup.size, setup.generated));
}

export type UnitInspection = Readonly<{
  id: number; side: "blue" | "red"; kind: UnitKind; personnel: number;
  morale: number; stamina: number | null; ammunition: number;
  minimumRange: number; maximumRange: number; movementModifier: number | null;
  reloadRemainingSeconds: number; activity: Activity | null;
  chargeReady: boolean | null; chargeActive: boolean | null;
}>;

export function inspectUnit(unit: Unit | UnitV3, ruleset: FieldVersion, tick: number): UnitInspection {
  const rules = ruleset === version ? catalog : rulesV2;
  const spec = rules[unit.kind];
  const ranged = unit.ammo > 0;
  const minimumRange = ranged && artillery(unit.kind) ? unit.kind === "siege" ? 9 : 6 : 0;
  const special = ruleset === version6 ? (unit as { special?: SpecialRegimentId | null }).special : null;
  // v6 honours a special regiment's advertised range (rifles 21); earlier rulesets use the base kind's.
  const maximumRange = special && ranged ? specialRegiments[special].range : ranged || spec.ammo === 0 ? spec.range : 2.8;
  const isV3 = ruleset === version3 || ruleset === version4 || ruleset === version5 || ruleset === version6;
  const v3 = isV3 ? unit as UnitV3 : null;
  return Object.freeze({
    id: unit.id, side: unit.side, kind: unit.kind, personnel: unit.alive,
    morale: unit.morale, stamina: v3?.energy ?? null, ammunition: unit.ammo,
    minimumRange, maximumRange,
    movementModifier: v3?.movementModifier ?? null, reloadRemainingSeconds: Math.max(0, unit.ready - tick) * stepSeconds,
    activity: v3?.activity ?? null,
    chargeReady: v3 ? mounted(unit.kind) && !unit.routing && unit.alive > 0 &&
      v3.energy >= 35 && tick >= v3.chargeReady && tick >= v3.chargeUntil : null,
    chargeActive: v3 ? tick < v3.chargeUntil : null,
  });
}
