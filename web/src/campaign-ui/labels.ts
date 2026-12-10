// Wording and draft-order bookkeeping for the campaign map. Legality always comes from the core
// validator (validateOrders / pathProblem / recruitProblem / diplomacyProblem); this file only
// turns its reason codes into sentences and keeps one order per army or diplomatic target.
import { catalog, type UnitKind } from "../gameplay/catalog";
import type { CampaignState, NationId, Order, ProvinceId } from "../campaign";
import { scenarioById } from "../campaign";

const reasons: Record<string, string> = {
  "malformed": "The order is incomplete.",
  "unknown-province": "That province is not on the map.",
  "not-adjacent": "Each step must cross into a neighbouring province.",
  "no-passage": "Neutral land is closed: march only through your own, allied or enemy land.",
  "insufficient-movement": "The army lacks the movement points for this route.",
  "must-stop": "The army must halt when it meets enemy land or enemy troops.",
  "unknown-unit": "Unknown regiment type.",
  "not-owner": "You do not command that.",
  "no-city": "Regiments can only be raised in a province with a city.",
  "besieged": "The city is under siege.",
  "enemy-present": "Enemy troops hold the province.",
  "unknown-army": "That army no longer exists.",
  "duplicate-army-order": "That army already has an order this turn.",
  "insufficient-funds": "The treasury cannot pay for this.",
  "duplicate-diplomacy": "Only one diplomatic order per nation each turn.",
  "unknown-nation": "That nation is not in the campaign.",
  "self-target": "A nation cannot treat with itself.",
  "truce-active": "A truce is in force.",
  "allied": "You are allied; break the alliance first.",
  "already-at-war": "You are already at war.",
  "not-at-war": "You are not at war.",
  "at-war": "You are at war; make peace first.",
  "already-allied": "You are already allied.",
  "not-allied": "You are not allied.",
  "too-many-orders": "Too many orders this turn.",
  "unknown-order": "Unknown order.",
};
export const reasonText = (code: string) => reasons[code] ?? code;

export const unitName = (kind: UnitKind) => catalog[kind].name;

export function nationName(state: CampaignState, id: NationId) {
  return scenarioById(state.scenarioId).nations.find(n => n.id === id)?.name ?? id;
}
export function provinceName(state: CampaignState, id: ProvinceId) {
  return scenarioById(state.scenarioId).provinces.find(p => p.id === id)?.name ?? id;
}

export function describeOrder(state: CampaignState, order: Order): string {
  switch (order.type) {
    case "move": return `Army ${order.army} marches to ${provinceName(state, order.path[order.path.length - 1])}` +
      (order.path.length > 1 ? ` via ${order.path.slice(0, -1).map(id => provinceName(state, id)).join(", ")}` : "");
    case "recruit": return `Raise ${unitName(order.kind)} at ${provinceName(state, order.province)} (${catalog[order.kind].cost} gold)`;
    case "disband": return `Disband army ${order.army}`;
    case "declareWar": return `Declare war on ${nationName(state, order.target)}`;
    case "proposePeace": return `Offer peace to ${nationName(state, order.target)}`;
    case "proposeAlliance": return `Propose an alliance to ${nationName(state, order.target)}`;
    case "breakAlliance": return `Break the alliance with ${nationName(state, order.target)}`;
  }
}

/** Adds an order to the draft, replacing any earlier order for the same army or diplomatic target. */
export function upsertOrder(draft: Order[], order: Order): Order[] {
  const sameSlot = (other: Order) => {
    if ("army" in order && "army" in other) return order.army === other.army;
    if ("target" in order && "target" in other) return order.target === other.target;
    return false;
  };
  return [...draft.filter(other => !sameSlot(other)), order];
}
