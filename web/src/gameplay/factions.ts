import { catalog, type UnitKind } from "./catalog";
import type { Setup } from "./field";

export const factions = {
  neutral: { name: "Neutral classic", sign: "NC", color: "#b8c2b4", identity: "Unmodified classic roster.",
    advantage: "Flexible common roster", drawback: "No faction drill bonus", special: null },
  france: { name: "France", sign: "FR", color: "#4f75ad", identity: "Offensive maneuver and veteran reserves.",
    advantage: "Faster bayonet approach", drawback: "Bayonet movement costs more energy", special: "guard" },
  britain: { name: "Britain", sign: "GB", color: "#bc614d", identity: "Disciplined defensive fire.",
    advantage: "Stronger volleys while holding", drawback: "Slower marching pace", special: "rifles" },
  prussia: { name: "Prussia", sign: "PR", color: "#343e58", identity: "Organized drill and broad recruitment.",
    advantage: "Quicker formation changes", drawback: "Slightly weaker volleys", special: "landwehr" },
} as const;
export type FactionId = keyof typeof factions;

export const specialRegiments = {
  guard: { faction: "france", base: "elite", name: "Imperial Guard", role: "Steadfast assault reserve",
    cost: 165, people: 100, morale: 120, range: 11, ammo: 17,
    strength: "Resists morale pressure and sustains assaults.", weakness: "Expensive and smaller than line infantry." },
  rifles: { faction: "britain", base: "archer", name: "Rifle infantry", role: "Long-range aimed fire",
    cost: 105, people: 90, morale: 88, range: 21, ammo: 19,
    strength: "Longer effective range.", weakness: "Less ammunition and a higher recruitment cost." },
  landwehr: { faction: "prussia", base: "line", name: "Landwehr", role: "Numerous citizen infantry",
    cost: 100, people: 140, morale: 86, range: 12, ammo: 17,
    strength: "More personnel per formation.", weakness: "Lower morale, ammunition and volley strength." },
} as const;
export type SpecialRegimentId = keyof typeof specialRegiments;

export function variantCost(kind: UnitKind, special?: SpecialRegimentId | null) {
  return special ? specialRegiments[special].cost : catalog[kind].cost;
}

export function validFactions(setup: Setup) {
  const blueFaction = setup.blueFaction ?? "neutral", redFaction = setup.redFaction ?? "neutral";
  if (!Object.hasOwn(factions, blueFaction) || !Object.hasOwn(factions, redFaction)) return false;
  for (const side of ["blue", "red"] as const) {
    const faction = side === "blue" ? blueFaction : redFaction;
    const army = setup[side], specials = setup[`${side}Special`];
    if (specials && (!Array.isArray(specials) || specials.length > army.length)) return false;
    if (army.some((kind, index) => {
      const special = specials?.[index];
      return special !== undefined && special !== null &&
        (!Object.hasOwn(specialRegiments, special) || specialRegiments[special].faction !== faction ||
          specialRegiments[special].base !== kind);
    })) return false;
    if (army.reduce((total, kind, index) => total + variantCost(kind, specials?.[index]), 0) > setup.budget) return false;
  }
  return true;
}

export function automaticSpecial(army: readonly UnitKind[], faction: FactionId, budget = Infinity): (SpecialRegimentId | null)[] {
  const special = factions[faction].special;
  if (!special) return [];
  const index = army.indexOf(specialRegiments[special].base);
  if (index < 0 || army.reduce((sum, kind) => sum + catalog[kind].cost, 0) +
      specialRegiments[special].cost - catalog[specialRegiments[special].base].cost > budget) return [];
  return army.map((_, slot) => slot === index ? special : null);
}
