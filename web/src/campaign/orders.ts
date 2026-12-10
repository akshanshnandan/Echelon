// Order validation. Orders are checked against the state at the start of the turn; illegal orders are
// rejected one by one with a reason, and the nation's legal orders still execute.
import { diplomacyProblem, diplomaticTypes, type DiplomaticOrder } from "./diplomacy";
import {
  armyMovement, atWar, besieged, friendly, hostileArmiesAt, liveNation, maxRegimentsPerArmy, ownerOf,
  provinceDef, provinceState, recruitCost, scenarioOf, terrainCost, unitKinds,
} from "./world";
import type { Army, CampaignState, NationId, Order, OrderSet, ProvinceId, Rejection } from "./types";

export const maxPathLength = 6;
export const maxOrdersPerNation = 64;
export type AcceptedOrder = { nation: NationId; index: number; order: Order };

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Checks a move path. Returns null when legal. */
export function pathProblem(state: CampaignState, army: Army, path: unknown): string | null {
  if (!Array.isArray(path) || path.length === 0 || path.length > maxPathLength || path.some(step => typeof step !== "string"))
    return "malformed";
  const ids = new Set(scenarioOf(state).provinces.map(p => p.id));
  let here = army.location, spent = 0;
  const points = armyMovement(army);
  for (let i = 0; i < path.length; i++) {
    const step = path[i] as ProvinceId;
    if (!ids.has(step)) return "unknown-province";
    if (!provinceDef(state, here).adjacent.includes(step)) return "not-adjacent";
    const owner = ownerOf(state, step)!;
    if (!friendly(state, army.owner, owner) && !atWar(state, army.owner, owner)) return "no-passage";
    spent += terrainCost[provinceDef(state, step).terrain];
    // The first step is always allowed, so slow armies can still enter rough terrain.
    if (i > 0 && spent > points) return "insufficient-movement";
    const contact = atWar(state, army.owner, owner) || hostileArmiesAt(state, step, army.owner).length > 0;
    if (contact && i < path.length - 1) return "must-stop";
    here = step;
  }
  return null;
}

export function recruitProblem(state: CampaignState, nation: NationId, province: unknown, kind: unknown): string | null {
  if (typeof kind !== "string" || !unitKinds.includes(kind as never)) return "unknown-unit";
  if (typeof province !== "string" || !provinceState(state, province)) return "unknown-province";
  if (ownerOf(state, province) !== nation) return "not-owner";
  if (!provinceDef(state, province).city) return "no-city";
  if (besieged(state, province)) return "besieged";
  if (hostileArmiesAt(state, province, nation).length) return "enemy-present";
  return null;
}

/** Validates every nation's orders. The result is independent of the key order of `orders`. */
export function validateOrders(state: CampaignState, orders: OrderSet) {
  const accepted: AcceptedOrder[] = [];
  const rejected: Rejection[] = [];
  const submitted = isObject(orders) ? orders : {};
  for (const nation of Object.keys(submitted).sort()) {
    const list = submitted[nation];
    const reject = (index: number, order: unknown, reason: string) => rejected.push({ nation, index, order, reason });
    if (!liveNation(state, nation)) {
      if (Array.isArray(list)) list.forEach((order, index) => reject(index, order, "unknown-nation"));
      else reject(-1, list, "unknown-nation");
      continue;
    }
    if (!Array.isArray(list)) { reject(-1, list, "malformed"); continue; }
    const ordered = new Set<number>();
    const diplomacy = new Set<string>();
    let spending = 0;
    const treasury = state.nations.find(n => n.id === nation)!.treasury;
    list.forEach((order: unknown, index) => {
      if (index >= maxOrdersPerNation) return reject(index, order, "too-many-orders");
      if (!isObject(order) || typeof order.type !== "string") return reject(index, order, "malformed");
      const accept = () => accepted.push({ nation, index, order: structuredClone(order) as Order });
      if (order.type === "move" || order.type === "disband") {
        const army = state.armies.find(a => a.id === order.army);
        if (!army) return reject(index, order, "unknown-army");
        if (army.owner !== nation) return reject(index, order, "not-owner");
        if (ordered.has(army.id)) return reject(index, order, "duplicate-army-order");
        const problem = order.type === "move" ? pathProblem(state, army, order.path) : null;
        if (problem) return reject(index, order, problem);
        ordered.add(army.id);
        return accept();
      }
      if (order.type === "recruit") {
        const problem = recruitProblem(state, nation, order.province, order.kind);
        if (problem) return reject(index, order, problem);
        const cost = recruitCost(order.kind as never);
        if (spending + cost > treasury) return reject(index, order, "insufficient-funds");
        spending += cost;
        return accept();
      }
      if ((diplomaticTypes as readonly string[]).includes(order.type)) {
        const problem = diplomacyProblem(state, nation, order as DiplomaticOrder);
        if (problem) return reject(index, order, problem);
        if (diplomacy.has(order.target as string)) return reject(index, order, "duplicate-diplomacy");
        diplomacy.add(order.target as string);
        return accept();
      }
      return reject(index, order, "unknown-order");
    });
  }
  return { accepted, rejected };
}

/** Where a recruit appears: the nation's first non-full army in the province, or a new army. */
export const joinableArmy = (state: CampaignState, nation: NationId, province: ProvinceId) =>
  state.armies.find(a => a.owner === nation && a.location === province && a.regiments.length < maxRegimentsPerArmy);
