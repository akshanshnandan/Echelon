// Campaign rule constants and read-only queries over a CampaignState.
import { catalog, type UnitKind } from "../gameplay/catalog";
import { scenarioById } from "./map";
import type { Army, CampaignState, NationId, ProvinceDef, ProvinceId, Relation, RelationState, Scenario, Terrain } from "./types";

export const maxRegimentsPerArmy = 15;
export const truceTurns = 5;
export const unitKinds = Object.keys(catalog) as UnitKind[];

/** Movement points needed to enter a province. */
export const terrainCost: Record<Terrain, number> = { plains: 1, hills: 2, forest: 2, marsh: 2, mountains: 3 };
/** Defender bonus in percent for the analytic resolver. */
export const terrainDefence: Record<Terrain, number> = { plains: 0, hills: 20, forest: 10, marsh: 10, mountains: 35 };

/** Strategic movement points per turn. An army moves at the pace of its slowest regiment. */
export const movementPoints: Record<UnitKind, number> = {
  line: 3, elite: 3, pike: 3, archer: 3, light: 4, heavy: 3, field: 2, siege: 2,
};
/** Recruitment cost equals the battle catalog cost; upkeep per turn is a 25th of it, rounded up. */
export const recruitCost = (kind: UnitKind) => catalog[kind].cost;
export const upkeepOf = (kind: UnitKind) => Math.ceil(catalog[kind].cost / 25);
export const fullStrength = (kind: UnitKind) => catalog[kind].people;
export const isArtillery = (kind: UnitKind) => kind === "field" || kind === "siege";

export const scenarioOf = (state: CampaignState): Scenario => scenarioById(state.scenarioId);

export function provinceDef(state: CampaignState, id: ProvinceId): ProvinceDef {
  const def = scenarioOf(state).provinces.find(p => p.id === id);
  if (!def) throw new Error(`Unknown province ${id}`);
  return def;
}
export const provinceState = (state: CampaignState, id: ProvinceId) => state.provinces.find(p => p.id === id);
export const ownerOf = (state: CampaignState, id: ProvinceId) => provinceState(state, id)?.owner;
export const nationState = (state: CampaignState, id: NationId) => state.nations.find(n => n.id === id);
export const liveNation = (state: CampaignState, id: NationId) => {
  const nation = nationState(state, id);
  return !!nation && !nation.eliminated;
};

const pairKey = (x: NationId, y: NationId) => (x < y ? [x, y] : [y, x]) as [NationId, NationId];
export function relationEntry(state: CampaignState, x: NationId, y: NationId): Relation | undefined {
  const [a, b] = pairKey(x, y);
  return state.relations.find(r => r.a === a && r.b === b);
}
export function relation(state: CampaignState, x: NationId, y: NationId): RelationState | "self" {
  if (x === y) return "self";
  return relationEntry(state, x, y)?.state ?? "peace";
}
export const atWar = (state: CampaignState, x: NationId, y: NationId) => relation(state, x, y) === "war";
/** Self or allied: may share provinces, supply lines and passage. */
export const friendly = (state: CampaignState, x: NationId, y: NationId) => {
  const r = relation(state, x, y);
  return r === "self" || r === "alliance";
};

export const armiesAt = (state: CampaignState, province: ProvinceId) =>
  state.armies.filter(army => army.location === province);
export const armiesOf = (state: CampaignState, nation: NationId) => state.armies.filter(army => army.owner === nation);
export const armyStrength = (army: Army) => army.regiments.reduce((sum, r) => sum + r.strength, 0);
export const nationStrength = (state: CampaignState, nation: NationId) =>
  armiesOf(state, nation).reduce((sum, army) => sum + armyStrength(army), 0);
export const armyMovement = (army: Army) => Math.min(...army.regiments.map(r => movementPoints[r.kind]));

/** A province is besieged when its fortress is under siege; it produces no income and cannot recruit. */
export const besieged = (state: CampaignState, province: ProvinceId) => !!provinceState(state, province)?.siege;

/** Hostile armies in a province from the point of view of `nation`. */
export const hostileArmiesAt = (state: CampaignState, province: ProvinceId, nation: NationId) =>
  armiesAt(state, province).filter(army => atWar(state, army.owner, nation));

export function borders(state: CampaignState, x: NationId, y: NationId) {
  const scenario = scenarioOf(state);
  return scenario.provinces.some(p => ownerOf(state, p.id) === x && p.adjacent.some(q => ownerOf(state, q) === y));
}

/** Province income: base income plus a city bonus. Besieged provinces yield nothing. */
export function provinceIncome(state: CampaignState, id: ProvinceId) {
  if (besieged(state, id)) return 0;
  const def = provinceDef(state, id);
  return def.baseIncome + (def.city ? def.city.size * 5 : 0);
}
export const nationIncome = (state: CampaignState, nation: NationId) =>
  state.provinces.filter(p => p.owner === nation).reduce((sum, p) => sum + provinceIncome(state, p.id), 0);
export const nationUpkeep = (state: CampaignState, nation: NationId) =>
  armiesOf(state, nation).reduce((sum, army) => sum + army.regiments.reduce((s, r) => s + upkeepOf(r.kind), 0), 0) +
  state.provinces.filter(p => p.owner === nation).reduce((sum, p) => sum + provinceDef(state, p.id).fortress, 0);

/**
 * Supply network: provinces reachable from the nation's unbesieged cities and fortresses through land
 * owned by the nation or its allies. Armies inside the network, or one province beyond it (foraging
 * range), are in supply.
 */
export function supplyNetwork(state: CampaignState, nation: NationId): Set<ProvinceId> {
  const scenario = scenarioOf(state);
  const network = new Set<ProvinceId>();
  const queue = scenario.provinces
    .filter(p => ownerOf(state, p.id) === nation && (p.city || p.fortress) && !besieged(state, p.id))
    .map(p => p.id);
  while (queue.length) {
    const id = queue.shift()!;
    if (network.has(id)) continue;
    network.add(id);
    for (const next of provinceDef(state, id).adjacent) {
      const owner = ownerOf(state, next);
      if (owner && friendly(state, nation, owner) && !network.has(next)) queue.push(next);
    }
  }
  return network;
}
export function inSupply(state: CampaignState, army: Army, network = supplyNetwork(state, army.owner)) {
  return network.has(army.location) || provinceDef(state, army.location).adjacent.some(id => network.has(id));
}
