// A trivial scripted AI for soak tests. It reads only the public state and emits ordinary orders that go
// through the same validator as a player's; it is not a strategic AI (that is M13).
import { maxPathLength, pathProblem, recruitProblem } from "./orders";
import { hash32 } from "./rng";
import {
  armiesOf, armyMovement, armyStrength, atWar, borders, friendly, hostileArmiesAt, nationIncome, nationStrength,
  nationUpkeep, ownerOf, provinceDef, provinceIncome, recruitCost, relation, relationEntry, scenarioOf, terrainCost, upkeepOf,
} from "./world";
import type { Army, ArmyId, CampaignState, NationId, Order, OrderSet, ProvinceId } from "./types";
import type { UnitKind } from "../gameplay/catalog";

export const recruitCycle: UnitKind[] = ["line", "pike", "archer", "light", "line", "field"];

/** Shortest passable path (fewest provinces, ties by province id) to any province matching `goal`. */
export function route(state: CampaignState, army: Army, goal: (id: ProvinceId) => boolean): ProvinceId[] | null {
  const parent = new Map<ProvinceId, ProvinceId | null>([[army.location, null]]);
  let frontier = [army.location];
  while (frontier.length) {
    const next: ProvinceId[] = [];
    for (const id of frontier) for (const step of provinceDef(state, id).adjacent) {
      if (parent.has(step)) continue;
      const owner = ownerOf(state, step)!;
      if (!friendly(state, army.owner, owner) && !atWar(state, army.owner, owner)) continue;
      parent.set(step, id);
      if (goal(step)) {
        const path = [step];
        for (let at = id; at !== army.location; at = parent.get(at)!) path.unshift(at);
        return path;
      }
      // Do not route through enemy land or enemy armies: movement must stop there.
      if (!atWar(state, army.owner, owner) && !hostileArmiesAt(state, step, army.owner).length) next.push(step);
    }
    frontier = next.sort();
  }
  return null;
}

/** Cuts a path to what the army can legally move this turn. */
export function legalPrefix(state: CampaignState, army: Army, path: ProvinceId[]) {
  let spent = 0;
  const out: ProvinceId[] = [];
  for (const step of path.slice(0, maxPathLength)) {
    spent += terrainCost[provinceDef(state, step).terrain];
    if (out.length && spent > armyMovement(army)) break;
    out.push(step);
    if (pathProblem(state, army, out)) { out.pop(); break; }
    const owner = ownerOf(state, step)!;
    if (atWar(state, army.owner, owner) || hostileArmiesAt(state, step, army.owner).length) break;
  }
  return out;
}

const armyUpkeep = (army: Army) => army.regiments.reduce((sum, r) => sum + upkeepOf(r.kind), 0);

/**
 * Income that could vanish during the coming turn: unbesieged provinces holding or next to an army of a
 * nation at war with us (a siege or capture there would stop their income before upkeep is paid).
 * Besieged provinces already earn nothing, so `provinceIncome` counts them as 0.
 */
function incomeAtRisk(state: CampaignState, nation: NationId) {
  return state.provinces.filter(p => p.owner === nation).reduce((sum, p) => {
    const exposed = [p.id, ...provinceDef(state, p.id).adjacent].some(id => hostileArmiesAt(state, id, nation).length);
    return sum + (exposed ? provinceIncome(state, p.id) : 0);
  }, 0);
}

/**
 * Upkeep budgeting. Unpaid upkeep makes regiments desert, so before the turn the AI disbands its weakest
 * armies (never its last one) until this turn's upkeep is covered even if every exposed province is lost.
 */
export function budgetDisbands(state: CampaignState, nation: NationId): ArmyId[] {
  const self = state.nations.find(n => n.id === nation)!;
  const income = nationIncome(state, nation) - incomeAtRisk(state, nation);
  let upkeep = nationUpkeep(state, nation);
  const armies = armiesOf(state, nation).sort((x, y) => armyStrength(x) - armyStrength(y) || x.id - y.id);
  const out: ArmyId[] = [];
  for (const army of armies) {
    if (self.treasury + income - upkeep >= 0 || out.length === armies.length - 1) break;
    out.push(army.id);
    upkeep -= armyUpkeep(army);
  }
  return out;
}

/** Recruit only from surplus: the new upkeep must fit inside income with a margin, and a reserve stays banked. */
export function affordsRecruit(state: CampaignState, nation: NationId, kind: UnitKind) {
  const self = state.nations.find(n => n.id === nation)!;
  const income = nationIncome(state, nation);
  const upkeepAfter = nationUpkeep(state, nation) + upkeepOf(kind);
  const surplus = income - incomeAtRisk(state, nation) - upkeepAfter;
  const reserve = Math.max(20, upkeepAfter * 2);
  return surplus >= Math.max(2, Math.ceil(income / 8)) && self.treasury - recruitCost(kind) >= reserve;
}

export function scriptedOrders(state: CampaignState, nation: NationId): Order[] {
  const self = state.nations.find(n => n.id === nation);
  if (!self || self.eliminated) return [];
  const orders: Order[] = [];
  const live = state.nations.filter(n => !n.eliminated && n.id !== nation).map(n => n.id);
  const enemies = live.filter(other => atWar(state, nation, other));
  const mine = nationStrength(state, nation);

  // Diplomacy.
  for (const enemy of enemies) {
    const since = relationEntry(state, nation, enemy)!.since;
    if (state.turn - since >= 8 || mine * 5 < nationStrength(state, enemy) * 4) orders.push({ type: "proposePeace", target: enemy });
  }
  if (!enemies.length && state.turn >= 3 && state.turn % 4 === hash32(nation) % 4) {
    const target = live.filter(other => relation(state, nation, other) === "peace" && borders(state, nation, other))
      .sort((x, y) => nationStrength(state, x) - nationStrength(state, y) || (x < y ? -1 : 1))[0];
    if (target && mine * 10 >= nationStrength(state, target) * 11) orders.push({ type: "declareWar", target });
  }
  const partner = live.find(other => relation(state, nation, other) === "peace" &&
    enemies.some(enemy => atWar(state, other, enemy)));
  if (partner) orders.push({ type: "proposeAlliance", target: partner });

  // Budget first: disband what cannot be paid, and recruit only from surplus.
  const disbanded = budgetDisbands(state, nation);
  for (const army of disbanded) orders.push({ type: "disband", army });
  const kind = recruitCycle[(state.turn + armiesOf(state, nation).length) % recruitCycle.length];
  if (!disbanded.length && affordsRecruit(state, nation, kind)) {
    const capital = scenarioOf(state).nations.find(n => n.id === nation)!.capital;
    const sites = [capital, ...state.provinces.filter(p => p.owner === nation).map(p => p.id).sort()];
    const site = sites.find(id => !recruitProblem(state, nation, id, kind));
    if (site) orders.push({ type: "recruit", province: site, kind });
  }

  // Movement: the first army at the capital stays as a garrison; the others march on the nearest enemy land.
  if (enemies.length) {
    const capital = scenarioOf(state).nations.find(n => n.id === nation)!.capital;
    const armies = armiesOf(state, nation).sort((x, y) => x.id - y.id);
    const garrison = armies.length > 1 ? armies.find(a => a.location === capital) : undefined;
    for (const army of armies) {
      if (army === garrison || disbanded.includes(army.id)) continue;
      const path = route(state, army, id => enemies.includes(ownerOf(state, id)!));
      if (!path) continue;
      const legal = legalPrefix(state, army, path);
      if (!legal.length) continue;
      const last = legal[legal.length - 1];
      const opposition = hostileArmiesAt(state, last, nation).reduce((s, a) => s + armyStrength(a), 0);
      if (opposition * 2 > armyStrength(army) * 3) continue; // do not attack at worse than 2:3
      orders.push({ type: "move", army: army.id, path: legal });
    }
  }
  // No filtering: the soak test asserts that the validator accepts every scripted order.
  return orders;
}

export function scriptedOrderSet(state: CampaignState): OrderSet {
  return Object.fromEntries(state.nations.filter(n => !n.eliminated).map(n => [n.id, scriptedOrders(state, n.id)]));
}
