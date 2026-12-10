// Shared fixtures for campaign tests.
import { createCampaign } from "./campaign";
import { setRelation } from "./diplomacy";
import { fullStrength } from "./world";
import type { UnitKind } from "../gameplay/catalog";
import type { CampaignState, NationId, ProvinceId, RelationState } from "./types";

export const fresh = (seed = 7) => createCampaign(seed);

export function withRelation(state: CampaignState, x: NationId, y: NationId, next: RelationState) {
  setRelation(state, x, y, next);
  return state;
}

export function placeArmy(state: CampaignState, owner: NationId, location: ProvinceId, kinds: UnitKind[]) {
  const army = { id: state.nextArmyId++, owner, location, regiments: kinds.map(kind => ({ kind, strength: fullStrength(kind) })) };
  state.armies.push(army);
  return army;
}

export const army = (state: CampaignState, id: number) => state.armies.find(a => a.id === id);
export const kindsOf = (state: CampaignState, id: number) => army(state, id)?.regiments.map(r => r.kind);
