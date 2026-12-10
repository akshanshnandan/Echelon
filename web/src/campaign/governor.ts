// Offline AI governors (M-D4). A player who is away can hand their nation to a scripted governor under a
// bounded mandate. The governor issues ordinary orders through the same validator as a player, can never
// declare war or break an alliance, and logs what it issued, what it withheld and why. It is a pure function
// of the public state and the mandate (no RNG, ties by id), so replays re-derive every report exactly.
// See docs/CAMPAIGN_DESIGN.md §9.
import { affordsRecruit, budgetDisbands, legalPrefix, recruitCycle, route } from "./ai";
import { stateDigest } from "./campaign";
import { canonicalJson } from "./digest";
import { mandateProblem } from "./mandate";
import { recruitProblem, validateOrders } from "./orders";
import { hash32 } from "./rng";
import { newSession, playTurn, type CampaignSession } from "./save";
import {
  armiesOf, armyStrength, atWar, borders, hostileArmiesAt, liveNation, nationStrength, ownerOf, provinceDef, recruitCost,
  relation, relationEntry, scenarioOf, unitKinds,
} from "./world";
import {
  governorVersion, type Army, type CampaignState, type FilteredOrder, type FoughtBattle, type GovernorReport, type Mandate, type NationId,
  type Order, type OrderSet, type ProvinceId,
} from "./types";
import type { TacticalBridge } from "./bridge";
import type { UnitKind } from "../gameplay/catalog";

type Candidate = { order: Order; note: string };

const nationName = (state: CampaignState, id: unknown) => scenarioOf(state).nations.find(n => n.id === id)?.name ?? String(id);
const provinceName = (state: CampaignState, id: unknown) => scenarioOf(state).provinces.find(p => p.id === id)?.name ?? String(id);
const capitalOf = (state: CampaignState, nation: NationId) => scenarioOf(state).nations.find(n => n.id === nation)!.capital;
const opposition = (state: CampaignState, province: ProvinceId, nation: NationId) =>
  hostileArmiesAt(state, province, nation).reduce((sum, army) => sum + armyStrength(army), 0);

/** A short plain-language description of an order, for the audit trail. */
export function describeOrder(state: CampaignState, order: Order): string {
  switch (order.type) {
    case "move": return `move army ${order.army} to ${provinceName(state, order.path[order.path.length - 1])}`;
    case "recruit": return `recruit ${order.kind} at ${provinceName(state, order.province)}`;
    case "disband": return `disband army ${order.army}`;
    case "declareWar": return `declare war on ${nationName(state, order.target)}`;
    case "proposePeace": return `offer peace to ${nationName(state, order.target)}`;
    case "proposeAlliance": return `offer an alliance to ${nationName(state, order.target)}`;
    case "breakAlliance": return `break the alliance with ${nationName(state, order.target)}`;
    default: return "unknown order";
  }
}

/**
 * Provinces a defending governor marches to: its own provinces holding or bordering an army at war with it,
 * and provinces of its starting realm now held by a nation at war with it.
 */
export function threatenedProvinces(state: CampaignState, nation: NationId): Set<ProvinceId> {
  const scenario = scenarioOf(state);
  const out = new Set<ProvinceId>();
  for (const p of state.provinces) {
    const exposed = p.owner === nation && [p.id, ...provinceDef(state, p.id).adjacent].some(id => hostileArmiesAt(state, id, nation).length);
    const lost = scenario.owners[p.id] === nation && atWar(state, nation, p.owner);
    if (exposed || lost) out.add(p.id);
  }
  return out;
}

/** The governor's raw intentions for its posture, before the mandate filter. */
function candidates(state: CampaignState, mandate: Mandate): Candidate[] {
  const { nation, posture } = mandate;
  if (!liveNation(state, nation)) return [];
  const out: Candidate[] = [];
  const live = state.nations.filter(n => !n.eliminated && n.id !== nation).map(n => n.id);
  const enemies = live.filter(other => atWar(state, nation, other));
  const mine = nationStrength(state, nation);
  const name = (id: unknown) => nationName(state, id);
  const place = (id: unknown) => provinceName(state, id);

  // Diplomacy: proposals only; acceptance stays with the target's acceptance function.
  for (const enemy of enemies) {
    const length = state.turn - relationEntry(state, nation, enemy)!.since;
    const outmatched = mine * 5 < nationStrength(state, enemy) * 4;
    if (posture !== "opportunistic") out.push({ order: { type: "proposePeace", target: enemy }, note: `Offer peace to ${name(enemy)}: the mandate is to ${posture}, not to wage war.` });
    else if (length >= 8 || outmatched) {
      out.push({ order: { type: "proposePeace", target: enemy }, note: outmatched ? `Offer peace to ${name(enemy)}, who is stronger.` : `Offer peace to ${name(enemy)} after ${length} turns of war.` });
    }
  }
  if (posture === "opportunistic" && !enemies.length && state.turn >= 3 && state.turn % 4 === hash32(nation) % 4) {
    // The scripted AI's war idea is still considered, so the audit shows the mandate withholding it.
    const target = live.filter(other => relation(state, nation, other) === "peace" && borders(state, nation, other))
      .sort((x, y) => nationStrength(state, x) - nationStrength(state, y) || (x < y ? -1 : 1))[0];
    if (target && mine * 10 >= nationStrength(state, target) * 11) out.push({ order: { type: "declareWar", target }, note: `Declare war on the weaker ${name(target)}.` });
  }
  const partner = live.find(other => relation(state, nation, other) === "peace" && enemies.some(enemy => atWar(state, other, enemy)));
  if (partner) {
    const shared = enemies.find(enemy => atWar(state, partner, enemy))!;
    out.push({ order: { type: "proposeAlliance", target: partner }, note: `Offer an alliance to ${name(partner)}, also at war with ${name(shared)}.` });
  }

  // Budget: disband what upkeep cannot carry; recruit only from surplus, capital first.
  const disbands = budgetDisbands(state, nation);
  for (const army of disbands) out.push({ order: { type: "disband", army }, note: `Disband army ${army}: upkeep would outrun income.` });
  const capital = capitalOf(state, nation);
  const kind = recruitCycle[(state.turn + armiesOf(state, nation).length) % recruitCycle.length];
  if (!disbands.length && affordsRecruit(state, nation, kind)) {
    const sites = [capital, ...state.provinces.filter(p => p.owner === nation).map(p => p.id).sort()];
    const site = sites.find(id => !recruitProblem(state, nation, id, kind));
    if (site) out.push({ order: { type: "recruit", province: site, kind }, note: `Recruit ${kind} at ${place(site)} from surplus (${recruitCost(kind)} gold).` });
  }

  // Movement. `num:den` is the least own:enemy strength ratio the governor accepts at the destination.
  const armies = armiesOf(state, nation).filter(a => !disbands.includes(a.id)).sort((x, y) => x.id - y.id);
  const moved = new Set<number>();
  const march = (army: Army, goal: (id: ProvinceId) => boolean, num: number, den: number, why: string) => {
    const path = route(state, army, goal);
    if (!path) return false;
    const legal = legalPrefix(state, army, path);
    if (!legal.length) return false;
    const last = legal[legal.length - 1];
    const against = opposition(state, last, nation);
    if (armyStrength(army) * den < against * num) return false;
    const odds = against ? `, ${armyStrength(army)} against ${against}` : "";
    const via = last === path[path.length - 1] ? "" : ` (this turn to ${place(last)})`;
    out.push({ order: { type: "move", army: army.id, path: legal }, note: `Army ${army.id} marches on ${place(path[path.length - 1])}${via}: ${why}${odds}.` });
    moved.add(army.id);
    return true;
  };
  let garrison: Army | undefined;
  if (mandate.limits.keepCapitalGarrison) {
    garrison = armies.find(a => a.location === capital);
    if (!garrison) {
      // Rally the nearest army (fewest provinces, then lowest id) to an ungarrisoned capital.
      const nearest = armies.map(army => ({ army, path: route(state, army, id => id === capital) }))
        .filter((c): c is { army: Army; path: ProvinceId[] } => !!c.path)
        .sort((x, y) => x.path.length - y.path.length || x.army.id - y.army.id);
      for (const { army } of nearest) if (march(army, id => id === capital, 1, 1, "the capital has no garrison")) { garrison = army; break; }
    }
  }
  if (posture !== "hold") {
    const threatened = posture === "defend" ? threatenedProvinces(state, nation) : null;
    for (const army of armies) {
      if (army === garrison || moved.has(army.id)) continue;
      if (threatened) {
        if (threatened.size && !threatened.has(army.location)) march(army, id => threatened.has(id), 1, 1, "defend the realm");
      } else if (enemies.length) march(army, id => enemies.includes(ownerOf(state, id)!), 3, 2, "advance on enemy land");
    }
  }
  return out;
}

/**
 * The mandate filter. Drops what lies outside the governor's authority, with a `mandate:*` reason:
 * war and breaking alliances always; peace or alliance offers, disbands and spending beyond the limits; and any
 * move or disband that would empty a garrisoned capital. Kept orders are the same objects, in order.
 */
export function applyMandate(state: CampaignState, mandate: Mandate, orders: Order[]): { kept: Order[]; filtered: FilteredOrder[] } {
  const { limits } = mandate;
  const kept: Order[] = [];
  const filtered: FilteredOrder[] = [];
  const capital = capitalOf(state, mandate.nation);
  const staying = new Set(armiesOf(state, mandate.nation).filter(a => a.location === capital).map(a => a.id));
  let spent = 0;
  for (const order of orders) {
    const drop = (reason: string) => filtered.push({ order, reason: `mandate:${reason}` });
    if (order.type === "declareWar") { drop("no-war"); continue; }
    if (order.type === "breakAlliance") { drop("no-break-alliance"); continue; }
    if (order.type === "proposePeace" && !limits.proposePeace) { drop("no-peace"); continue; }
    if (order.type === "proposeAlliance" && !limits.proposeAlliance) { drop("no-alliance"); continue; }
    if (order.type === "disband" && !limits.disband) { drop("no-disband"); continue; }
    if (order.type === "recruit") {
      const cost = unitKinds.includes(order.kind as UnitKind) ? recruitCost(order.kind) : 0;
      if (spent + cost > limits.maxSpend) { drop("spend-limit"); continue; }
      spent += cost;
    }
    if ((order.type === "move" || order.type === "disband") && limits.keepCapitalGarrison && staying.has(order.army)) {
      if (staying.size === 1) { drop("capital-garrison"); continue; }
      staying.delete(order.army);
    }
    kept.push(order);
  }
  return { kept, filtered };
}

const titleCase = (text: string) => text[0].toUpperCase() + text.slice(1);

/** What a governor does this turn under `mandate`: posture candidates, then the mandate filter, then the player's validator. */
export function governorOrders(state: CampaignState, mandate: Mandate): GovernorReport {
  const nation = mandate.nation;
  const proposed = candidates(state, mandate);
  const notes = new Map(proposed.map(c => [c.order, c.note]));
  const { kept, filtered } = applyMandate(state, mandate, proposed.map(c => c.order));
  const rejected = new Map(validateOrders(state, { [nation]: kept }).rejected.map(r => [r.index, r.reason]));
  const orders = kept.filter((_, index) => !rejected.has(index));
  for (const [index, reason] of [...rejected].sort((x, y) => x[0] - y[0])) filtered.push({ order: kept[index], reason: `validator:${reason}` });
  const rationale = [`${titleCase(mandate.posture)} mandate for ${nationName(state, nation)}, turn ${state.turn} (turns ${mandate.from} to ${mandate.until}).`];
  for (const order of orders) rationale.push(notes.get(order)!);
  for (const f of filtered) rationale.push(`Withheld: ${describeOrder(state, f.order)} (${f.reason}).`);
  if (!orders.length && !filtered.length) rationale.push("Nothing to do: the realm holds.");
  return JSON.parse(JSON.stringify({ governor: governorVersion, nation, mandate, orders, filtered, rationale })) as GovernorReport;
}

const withMandates = (session: CampaignSession, mandates: Mandate[]): CampaignSession => {
  const { mandates: _previous, ...rest } = session;
  return mandates.length ? { ...rest, mandates } : rest;
};

/** Grants (or replaces) a nation's mandate. It applies from turn `mandate.from`, which may not be in the past. */
export function delegate(session: CampaignSession, mandate: Mandate): CampaignSession {
  const { state } = session;
  const problem = mandateProblem(mandate, scenarioOf(state).nations.map(n => n.id));
  if (problem) throw new Error(`Invalid mandate: ${problem}`);
  if (!liveNation(state, mandate.nation)) throw new Error(`Invalid mandate: ${mandate.nation} is eliminated`);
  if (mandate.from < state.turn) throw new Error(`Invalid mandate: it starts at turn ${mandate.from}, but turn ${state.turn} is next`);
  const others = (session.mandates ?? []).filter(m => m.nation !== mandate.nation);
  return withMandates(session, [...others, structuredClone(mandate)].sort((x, y) => (x.nation < y.nation ? -1 : 1)));
}

/** Withdraws a nation's mandate from the next turn resolved. Resolved turns stay resolved. */
export const revoke = (session: CampaignSession, nation: NationId) =>
  withMandates(session, (session.mandates ?? []).filter(m => m.nation !== nation));

/** Mandates in force for the next turn to be resolved. */
export const activeMandates = (session: CampaignSession) =>
  (session.mandates ?? []).filter(m => m.from <= session.state.turn && session.state.turn <= m.until && liveNation(session.state, m.nation));

/**
 * The full order set `playGovernedTurn` will resolve: the submitted orders plus, for each active mandate
 * whose nation has no key in `submitted`, its governor's orders. Pure; also used to probe for hand-fought
 * battles (`pendingBattle`) before the turn is played.
 */
export function governedOrderSet(session: CampaignSession, submitted: OrderSet) {
  const plain = JSON.parse(JSON.stringify(submitted ?? {})) as OrderSet;
  const reports = activeMandates(session)
    .filter(m => !Object.prototype.hasOwnProperty.call(plain, m.nation))
    .map(m => governorOrders(session.state, m));
  const orders: OrderSet = { ...plain };
  for (const report of reports) orders[report.nation] = report.orders;
  return { orders, reports };
}

/**
 * Resolves one turn. Each active mandate whose nation has no key in `submitted` is played by its governor;
 * a nation that submitted anything, even an empty list, is played by its human. The governors' orders join the
 * submitted ones in `record.orders`, and their reports go in `record.governed`. Expired mandates and those of
 * eliminated nations are dropped afterwards (by `playTurn`). Note that `scriptedOrderSet` fills every nation's
 * key, so callers mixing scripted AIs with governors must leave the governed nations out of `submitted`.
 */
export function playGovernedTurn(session: CampaignSession, submitted: OrderSet, bridge: TacticalBridge, fought?: readonly FoughtBattle[]) {
  const { orders, reports } = governedOrderSet(session, submitted);
  // A governed nation's player is away: its battles are the governor's, so none may be fought by hand.
  const governed = fought?.find(battle => reports.some(report => report.nation === battle.nation));
  if (governed) throw new Error(`Fought battle ${governed.encounter}: ${governed.nation} is governed this turn`);
  const { session: next, result } = playTurn(session, orders, bridge, fought);
  let history = next.history;
  if (reports.length) history = [...history.slice(0, -1), { ...history[history.length - 1], governed: reports }];
  // playTurn has already dropped expired mandates and those of eliminated nations.
  return { session: { ...next, history }, result, reports };
}

/**
 * Proves the audit trail: replays the campaign and, before each governed turn, re-derives every governor
 * report from the rebuilt state and its recorded mandate. Throws on the first difference; returns the number
 * of reports checked.
 */
export function verifyGovernors(session: CampaignSession, bridge: TacticalBridge): number {
  let replay = newSession(session.state.seed, bridge, session.state.scenarioId);
  let checked = 0;
  for (const record of session.history) {
    for (const report of record.governed ?? []) {
      const { mandate } = report;
      if (record.turn < mandate.from || record.turn > mandate.until) throw new Error(`Governor for ${report.nation} acted outside its mandate at turn ${record.turn}`);
      if (canonicalJson(governorOrders(replay.state, mandate)) !== canonicalJson(report)) throw new Error(`Governor report for ${report.nation} diverged at turn ${record.turn}`);
      if (canonicalJson(record.orders[report.nation] ?? null) !== canonicalJson(report.orders)) throw new Error(`Governor orders for ${report.nation} differ from the record at turn ${record.turn}`);
      checked++;
    }
    replay = playTurn(replay, record.orders, bridge, record.battles).session;
    if (replay.history[replay.history.length - 1].digest !== record.digest) throw new Error(`Campaign replay diverged at turn ${record.turn}`);
  }
  if (stateDigest(replay.state) !== stateDigest(session.state)) throw new Error("Campaign replay diverged from the saved state");
  return checked;
}
