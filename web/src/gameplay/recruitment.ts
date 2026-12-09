// Pure recruitment helpers for the army composer. Nothing here touches the
// simulation: these functions only describe and assemble armies that the
// existing rule validators (legalArmyV3 / validSetupForVersion) still check.
import { artillery, catalog, type Size, type UnitKind } from "./catalog";
import type { GeneratedBattlefield } from "./battlefield-generator";
import { patches, type MapId } from "./terrain";
import type { SpecialRegimentId } from "./factions";

export type RecruitClass = "Infantry" | "Ranged" | "Cavalry" | "Artillery";
export const unitClass: Record<UnitKind, RecruitClass> = {
  line: "Infantry", elite: "Infantry", pike: "Infantry", archer: "Ranged",
  light: "Cavalry", heavy: "Cavalry", field: "Artillery", siege: "Artillery",
};

/** Plain-language role, strength and weakness for each regiment, shown on recruitment cards. */
export const regimentGuide: Record<UnitKind, { role: string; strength: string; weakness: string }> = {
  line: { role: "Hold the front line", strength: "Fires volleys at approaching troops.", weakness: "Archers can shoot from farther away." },
  elite: { role: "Hold under pressure", strength: "Tougher than line infantry and starts with higher morale.", weakness: "Costs more and fires at a shorter range." },
  pike: { role: "Stop cavalry charges", strength: "Pikes are most effective when facing charging cavalry.", weakness: "Has to get close to fight." },
  archer: { role: "Shoot from behind your line", strength: "Outranges infantry volleys.", weakness: "Vulnerable when enemies close the distance." },
  light: { role: "Reach exposed sides quickly", strength: "The fastest regiment can swing around a slow line.", weakness: "Pikemen are dangerous from the front." },
  heavy: { role: "Charge exposed troops", strength: "Hits hard and has more staying power than light cavalry.", weakness: "Expensive, and frontal charges struggle against pikes." },
  field: { role: "Support the line with cannon fire", strength: "Moves and reloads faster than heavy artillery.", weakness: "Cannot fire on targets that are too close or from inside woods." },
  siege: { role: "Fire on distant formations", strength: "The longest attack range and the hardest cannon hit.", weakness: "Slow to move and reload, with a wide gap at close range." },
};

export type Block = { code: "full" | "crowns" | "artillery" | "locked"; short: string; detail: string };

/** Explains why a regiment cannot be recruited, or returns null when it can. */
export function recruitBlock({ cost, isArtillery, replacing, filled, size, spend, budget, artilleryCount, cap }: {
  cost: number; isArtillery: boolean; replacing?: { cost: number; artillery: boolean };
  filled: number; size: number; spend: number; budget: number; artilleryCount: number; cap: number;
}): Block | null {
  if (!replacing && filled >= size) return { code: "full", short: "Army full",
    detail: "Your roster is full. Remove a regiment or select its roster slot to replace it." };
  const nextCost = spend + cost - (replacing?.cost ?? 0);
  if (nextCost > budget) return { code: "crowns", short: `Need ${nextCost - budget} more crowns`,
    detail: `You need ${nextCost - budget} more crowns for this regiment.` };
  const nextArtillery = artilleryCount + Number(isArtillery) - Number(!!replacing?.artillery);
  if (nextArtillery > cap) return { code: "artillery", short: `Artillery limit (${cap})`,
    detail: `Artillery limit reached (${cap}). Remove or replace an artillery regiment.` };
  return null;
}

// A balanced field army: roughly half foot, a quarter horse, plus support.
const targetShare: Record<RecruitClass, number> = { Infantry: .45, Ranged: .15, Cavalry: .25, Artillery: .15 };
const preference: Record<RecruitClass, UnitKind[]> = {
  Infantry: ["line", "pike", "elite"], Ranged: ["archer"], Cavalry: ["light", "heavy"], Artillery: ["field", "siege"],
};
const cheapest = Math.min(...Object.values(catalog).map(unit => unit.cost));

/**
 * Fills the open slots of an army without touching existing regiments.
 * Each pick keeps enough crowns for the cheapest regiment in every slot still
 * open, and never exceeds the artillery cap, so the result stays legal under
 * the same limits the validators enforce. Deterministic for a given input.
 */
export function completeArmy(army: readonly UnitKind[], size: Size, budget: number, spent: number): UnitKind[] {
  const result = [...army];
  const cap = Math.ceil(size / 4);
  let crowns = budget - spent;
  while (result.length < size) {
    const open = size - result.length - 1;
    const counts = Object.fromEntries((Object.keys(targetShare) as RecruitClass[])
      .map(name => [name, result.filter(kind => unitClass[kind] === name).length])) as Record<RecruitClass, number>;
    const order = (Object.keys(targetShare) as RecruitClass[])
      .map((name, index) => ({ name, index, deficit: targetShare[name] * (result.length + 1) - counts[name] }))
      .sort((a, b) => b.deficit - a.deficit || a.index - b.index);
    let pick: UnitKind | undefined;
    for (const { name } of order) {
      pick = preference[name].find(kind => crowns - catalog[kind].cost >= open * cheapest &&
        (!artillery(kind) || result.filter(artillery).length < cap));
      if (pick) break;
    }
    if (!pick) break;
    result.push(pick);
    crowns -= catalog[pick].cost;
  }
  return result;
}

export type ArmySnapshot = { blue: UnitKind[]; blueSpecial?: (SpecialRegimentId | null)[] };
/** Bounded undo stack for roster edits. */
export function pushHistory(history: readonly ArmySnapshot[], snapshot: ArmySnapshot, limit = 30): ArmySnapshot[] {
  return [...history, { blue: [...snapshot.blue], blueSpecial: snapshot.blueSpecial?.slice() }].slice(-limit);
}

export type TerrainFeature = { kind: "woods" | "marsh" | "road"; count: number; label: string; effect: string };
const effects: Record<TerrainFeature["kind"], string> = {
  woods: "Cover from fire; slows horse; no cannon fire from inside",
  marsh: "Slow going; breaks charges",
  road: "Faster marching",
};
/** Summarises the authoritative terrain patches for a battlefield card. */
export function terrainFeatures(size: Size, map: MapId, generated?: GeneratedBattlefield): TerrainFeature[] {
  const ground = patches(size, map, generated);
  return (["woods", "marsh", "road"] as const).flatMap(kind => {
    const count = ground.filter(patch => patch.kind === kind).length;
    if (!count) return [];
    const noun = kind === "woods" ? (count === 1 ? "wood" : "woods") : kind === "marsh" ? (count === 1 ? "marsh" : "marshes")
      : count === 1 ? "road" : "roads";
    return [{ kind, count, label: `${count} ${noun}`, effect: effects[kind] }];
  });
}
