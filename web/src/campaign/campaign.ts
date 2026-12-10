// Campaign creation and turn resolution.
//
// Turn order (all nations' orders are simultaneous; ties are broken by seeded shuffles):
//   1. validate orders against the start-of-turn state (illegal orders are rejected and logged)
//   2. truces expire, then diplomacy in a seeded nation order
//   3. disbanding
//   4. movement in rounds of one step, armies in a seeded order; an army stops on contact, and hostile
//      armies crossing the same border in opposite directions in one round meet (the later mover halts)
//   5. field battles through the TacticalBridge, province by province; losers retreat or surrender
//   6. sieges and occupation
//   7. elimination of nations without provinces
//   8. supply and attrition
//   9. economy: income, recruitment, upkeep (unpaid upkeep causes desertion)
import { checkOutcome, type BattleEncounter, type TacticalBridge } from "./bridge";
import { acceptsAlliance, acceptsPeace, diplomacyProblem, expireTruces, setRelation, type DiplomaticOrder } from "./diplomacy";
import { digestOf } from "./digest";
import { scenarioById, validateScenario } from "./map";
import { joinableArmy, recruitProblem, validateOrders, type AcceptedOrder } from "./orders";
import { hash32, shuffled, stream } from "./rng";
import {
  armiesAt, armyStrength, atWar, friendly, fullStrength, hostileArmiesAt, inSupply, isArtillery,
  nationIncome, nationUpkeep, ownerOf, provinceDef, recruitCost, scenarioOf, supplyNetwork,
} from "./world";
import {
  campaignRules, campaignVersion, type Army, type ArmyId, type CampaignEvent, type CampaignState, type NationId,
  type OrderSet, type ProvinceId, type Rejection, type Relation,
} from "./types";

export function createCampaign(seed: number, scenarioId = "five-crowns-v1"): CampaignState {
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error("Campaign seed must be a non-negative safe integer");
  const scenario = scenarioById(scenarioId);
  const problems = validateScenario(scenario);
  if (problems.length) throw new Error(`Invalid scenario: ${problems.join("; ")}`);
  const nations = scenario.nations.map(n => n.id).sort();
  const relations: Relation[] = [];
  for (const a of nations) for (const b of nations) if (a < b) {
    const start = scenario.startingRelations?.find(r => (r.a === a && r.b === b) || (r.a === b && r.b === a));
    relations.push({ a, b, state: start?.state ?? "peace", since: 0, until: start?.state === "truce" ? 5 : null });
  }
  return {
    campaignVersion, rules: campaignRules, scenarioId, seed, turn: 1,
    nextArmyId: scenario.startingArmies.length + 1,
    nations: nations.map(id => ({ id, treasury: scenario.startingTreasury, eliminated: false, ledger: null })),
    provinces: scenario.provinces.map(p => p.id).sort().map(id => ({ id, owner: scenario.owners[id], siege: null })),
    armies: scenario.startingArmies.map((army, index) => ({
      id: index + 1, owner: army.owner, location: army.location,
      regiments: army.regiments.map(kind => ({ kind, strength: fullStrength(kind) })),
    })),
    relations,
  };
}

export const stateDigest = (state: CampaignState) => digestOf(state);

export type TurnResult = {
  state: CampaignState;
  events: CampaignEvent[];
  rejected: Rejection[];
  digest: string;
};

/** Resolves one turn. Pure: the input state is not modified. */
export function resolveTurn(input: CampaignState, orders: OrderSet, bridge: TacticalBridge): TurnResult {
  const state = structuredClone(input);
  const turn = state.turn;
  const scenario = scenarioOf(state);
  const name = (nation: NationId) => scenario.nations.find(n => n.id === nation)?.name ?? nation;
  const adjective = (nation: NationId) => scenario.nations.find(n => n.id === nation)?.adjective ?? nation;
  const place = (province: ProvinceId) => provinceDef(state, province).name;
  const events: CampaignEvent[] = [];
  const log = (type: string, text: string, extra: Partial<CampaignEvent> = {}) => events.push({ turn, type, text, ...extra });
  const men = (army: Army) => `${army.regiments.length} regiments, ${armyStrength(army)} men`;
  const logExpelled = (moved: ReturnType<typeof expel>) => {
    for (const { army, home } of moved) {
      if (home) log("withdrawn", `${adjective(army.owner)} army ${army.id} withdraws to ${place(home)} (${men(army)})`,
        { nation: army.owner, province: home });
      else log("disbanded", `${adjective(army.owner)} army ${army.id} has no home to return to and disbands`, { nation: army.owner });
    }
  };

  // 1. Validation against the start-of-turn state. Orders are normalised to plain JSON first.
  const plain = JSON.parse(JSON.stringify(orders ?? {})) as OrderSet;
  const { accepted, rejected } = validateOrders(state, plain);
  for (const r of rejected) log("rejected", `${name(r.nation)}: order ${r.index} rejected (${r.reason})`, { nation: r.nation });
  const byType = <T extends string>(type: T) => accepted.filter(a => a.order.type === type);

  // 2. Diplomacy.
  for (const [a, b] of expireTruces(state)) log("truce-expired", `The truce between ${name(a)} and ${name(b)} has ended`);
  const nationOrder = shuffled(state.nations.filter(n => !n.eliminated).map(n => n.id), stream(state.seed, turn, "diplomacy"));
  const diplomatic = accepted.filter(a => ["declareWar", "proposePeace", "proposeAlliance", "breakAlliance"].includes(a.order.type));
  const mutual = (from: NationId, to: NationId, type: string) =>
    diplomatic.some(d => d.nation === to && d.order.type === type && (d.order as DiplomaticOrder).target === from);
  for (const nation of nationOrder) {
    for (const { order } of diplomatic.filter(d => d.nation === nation)) {
      const target = (order as DiplomaticOrder).target;
      if (diplomacyProblem(state, nation, order as DiplomaticOrder)) {
        log("superseded", `${name(nation)}: ${order.type} towards ${name(target)} no longer applies`, { nation });
        continue;
      }
      if (order.type === "declareWar") {
        setRelation(state, nation, target, "war");
        log("war-declared", `${name(nation)} declares war on ${name(target)}`, { nation });
      } else if (order.type === "breakAlliance") {
        setRelation(state, nation, target, "peace");
        log("alliance-broken", `${name(nation)} breaks its alliance with ${name(target)}`, { nation });
        logExpelled(expel(state, nation, target));
      } else if (order.type === "proposePeace") {
        if (mutual(nation, target, "proposePeace") || acceptsPeace(state, target, nation)) {
          setRelation(state, nation, target, "truce");
          log("peace-signed", `${name(nation)} and ${name(target)} sign peace; truce until turn ${turn + 5}`, { nation });
          logExpelled(expel(state, nation, target));
        } else log("peace-refused", `${name(target)} refuses peace with ${name(nation)}`, { nation });
      } else if (order.type === "proposeAlliance") {
        if (mutual(nation, target, "proposeAlliance") || acceptsAlliance(state, target, nation)) {
          setRelation(state, nation, target, "alliance");
          log("alliance-formed", `${name(nation)} and ${name(target)} form an alliance`, { nation });
        } else log("alliance-refused", `${name(target)} refuses an alliance with ${name(nation)}`, { nation });
      }
    }
  }

  // 3. Disbanding.
  for (const { order } of byType("disband")) {
    const army = state.armies.find(a => a.id === (order as { army: ArmyId }).army);
    if (!army) continue;
    state.armies = state.armies.filter(a => a !== army);
    log("disbanded", `${adjective(army.owner)} army ${army.id} disbands at ${place(army.location)}`, { nation: army.owner });
  }

  // 4. Movement.
  const cameFrom = new Map<ArmyId, ProvinceId>();
  const stationary = new Set(state.armies.map(a => a.id));
  const movers = shuffled(byType("move").map(m => m.order as { army: ArmyId; path: ProvinceId[] })
    .sort((x, y) => x.army - y.army), stream(state.seed, turn, "movement"));
  const halted = new Set<ArmyId>();
  for (let step = 0; step < Math.max(0, ...movers.map(m => m.path.length)); step++) {
    // Hostile armies crossing the same border in opposite directions meet: the later mover is intercepted.
    const crossed: { army: Army; from: ProvinceId; to: ProvinceId }[] = [];
    for (const move of movers) {
      const army = state.armies.find(a => a.id === move.army);
      if (!army || halted.has(army.id) || step >= move.path.length) continue;
      const next = move.path[step];
      const owner = ownerOf(state, next)!;
      if (!friendly(state, army.owner, owner) && !atWar(state, army.owner, owner)) {
        halted.add(army.id);
        log("halted", `${adjective(army.owner)} army ${army.id} halts at the ${name(owner)} border`, { nation: army.owner });
        continue;
      }
      const meeting = crossed.find(c => c.from === next && c.to === army.location && atWar(state, c.army.owner, army.owner));
      if (meeting) {
        halted.add(army.id);
        log("intercepted", `${adjective(army.owner)} army ${army.id} is intercepted by ${adjective(meeting.army.owner)} army ` +
          `${meeting.army.id} at ${place(army.location)}`, { nation: army.owner, province: army.location });
        continue;
      }
      crossed.push({ army, from: army.location, to: next });
      cameFrom.set(army.id, army.location);
      stationary.delete(army.id);
      army.location = next;
      if (step === move.path.length - 1 || atWar(state, army.owner, owner) || hostileArmiesAt(state, next, army.owner).length) {
        halted.add(army.id);
        log("moved", `${adjective(army.owner)} army ${army.id} marches to ${place(next)}`, { nation: army.owner, province: next });
      }
    }
  }

  // 5. Field battles.
  let battleIndex = 0;
  for (const province of state.provinces.map(p => p.id)) {
    for (let round = 0; round < 32; round++) {
      const present = [...new Set(armiesAt(state, province).map(a => a.owner))].sort();
      const hostile = (x: NationId) => present.some(y => atWar(state, x, y));
      const owner = ownerOf(state, province)!;
      const still = present.filter(n => armiesAt(state, province).some(a => a.owner === n && stationary.has(a.id)));
      const defender = [...(present.includes(owner) ? [owner] : []), ...still, ...present].find(hostile);
      if (!defender) break;
      const attacker = present.find(n => atWar(state, n, defender))!;
      const side = (nation: NationId) => {
        const armies = armiesAt(state, province).filter(a => a.owner === nation).sort((x, y) => x.id - y.id);
        return { nation, armies: armies.map(a => a.id), regiments: armies.flatMap(a => a.regiments.map(r => ({ ...r }))) };
      };
      const def = provinceDef(state, province);
      const encounter: BattleEncounter = {
        id: `t${turn}-${province}-${battleIndex}`,
        seed: hash32(`${state.seed}:${turn}:battle:${province}:${battleIndex}`),
        turn, province, terrain: def.terrain, fortress: def.fortress, defenderHoldsFortress: owner === defender && def.fortress > 0,
        attacker: side(attacker), defender: side(defender),
      };
      battleIndex++;
      const outcome = checkOutcome(encounter, bridge.resolve(encounter));
      const before = { attacker: armyTotal(encounter.attacker.regiments), defender: armyTotal(encounter.defender.regiments) };
      for (const role of ["attacker", "defender"] as const) {
        let cursor = 0;
        for (const id of encounter[role].armies) {
          const army = state.armies.find(a => a.id === id)!;
          for (const regiment of army.regiments) regiment.strength = outcome[role][cursor++];
        }
      }
      const after = { attacker: outcome.attacker.reduce((s, v) => s + v, 0), defender: outcome.defender.reduce((s, v) => s + v, 0) };
      const winner = outcome.winner === "attacker" ? attacker : defender, loser = winner === attacker ? defender : attacker;
      log("battle", `Battle of ${place(province)}: ${name(winner)} defeats ${name(loser)} ` +
        `(attacker ${name(attacker)} ${before.attacker}→${after.attacker}, defender ${name(defender)} ${before.defender}→${after.defender}; ${outcome.resolver})`,
      { province, nation: winner, digest: outcome.digest });
      prune(state, log, adjective);
      for (const army of armiesAt(state, province).filter(a => a.owner === loser).sort((x, y) => x.id - y.id)) {
        const options = provinceDef(state, province).adjacent.filter(id =>
          friendly(state, loser, ownerOf(state, id)!) && !hostileArmiesAt(state, id, loser).length);
        const back = cameFrom.get(army.id);
        const destination = back && options.includes(back) ? back : options[0];
        if (destination) {
          army.location = destination;
          stationary.delete(army.id);
          log("retreat", `${adjective(loser)} army ${army.id} retreats to ${place(destination)}`, { nation: loser, province: destination });
        } else {
          state.armies = state.armies.filter(a => a !== army);
          log("surrendered", `${adjective(loser)} army ${army.id} is cut off and surrenders at ${place(province)}`, { nation: loser, province });
        }
      }
    }
  }

  // 6. Sieges and occupation.
  for (const province of state.provinces) {
    const present = [...new Set(armiesAt(state, province.id).map(a => a.owner))].sort();
    const hostiles = present.filter(n => atWar(state, n, province.owner));
    if (present.some(n => friendly(state, n, province.owner)) || !hostiles.length) {
      if (province.siege) log("siege-lifted", `The siege of ${place(province.id)} is lifted`, { province: province.id });
      province.siege = null;
      continue;
    }
    const strength = (n: NationId) => armiesAt(state, province.id).filter(a => a.owner === n).reduce((s, a) => s + armyStrength(a), 0);
    const besieger = hostiles.reduce((best, n) => strength(n) > strength(best) ? n : best, hostiles[0]);
    const fortress = provinceDef(state, province.id).fortress;
    let falls = fortress === 0;
    if (!falls) {
      if (province.siege?.by !== besieger) province.siege = { by: besieger, progress: 0 };
      const guns = armiesAt(state, province.id).some(a => a.owner === besieger && a.regiments.some(r => isArtillery(r.kind)));
      province.siege.progress += guns ? 2 : 1;
      falls = province.siege.progress >= fortress * 3;
      if (!falls) log("siege", `${name(besieger)} besieges ${place(province.id)} (${province.siege.progress}/${fortress * 3})`,
        { nation: besieger, province: province.id });
    }
    if (falls) {
      const previous = province.owner;
      province.owner = besieger;
      province.siege = null;
      log("captured", `${name(besieger)} captures ${place(province.id)} from ${name(previous)}`, { nation: besieger, province: province.id });
    }
  }

  // 7. Elimination.
  for (const nation of state.nations) {
    if (nation.eliminated || state.provinces.some(p => p.owner === nation.id)) continue;
    nation.eliminated = true;
    nation.ledger = null;
    state.armies = state.armies.filter(a => a.owner !== nation.id);
    state.relations = state.relations.map((r): Relation =>
      r.a === nation.id || r.b === nation.id ? { ...r, state: "peace", since: turn, until: null } : r);
    for (const p of state.provinces) if (p.siege?.by === nation.id) p.siege = null;
    log("eliminated", `${name(nation.id)} has fallen`, { nation: nation.id });
  }

  // 8. Supply and attrition.
  const networks = new Map<NationId, Set<ProvinceId>>();
  for (const army of state.armies) {
    if (!networks.has(army.owner)) networks.set(army.owner, supplyNetwork(state, army.owner));
    if (inSupply(state, army, networks.get(army.owner))) continue;
    const terrain = provinceDef(state, army.location).terrain;
    const percent = 10 + (terrain === "marsh" || terrain === "mountains" ? 5 : 0);
    const before = armyStrength(army);
    for (const r of army.regiments) r.strength -= Math.ceil((r.strength * percent) / 100);
    log("attrition", `${adjective(army.owner)} army ${army.id} is out of supply at ${place(army.location)} (${before}→${armyStrength(army)})`,
      { nation: army.owner, province: army.location });
  }
  prune(state, log, adjective);

  // 9. Economy.
  for (const nation of state.nations) {
    if (nation.eliminated) continue;
    const start = nation.treasury;
    const income = nationIncome(state, nation.id);
    let recruitment = 0;
    for (const { order } of byType("recruit").filter((a: AcceptedOrder) => a.nation === nation.id)) {
      const { province, kind } = order as { province: ProvinceId; kind: Army["regiments"][number]["kind"] };
      const problem = recruitProblem(state, nation.id, province, kind);
      if (problem) {
        log("recruit-cancelled", `${name(nation.id)}: recruitment at ${place(province)} cancelled (${problem})`, { nation: nation.id });
        continue;
      }
      recruitment += recruitCost(kind);
      let army = joinableArmy(state, nation.id, province);
      if (!army) {
        army = { id: state.nextArmyId++, owner: nation.id, location: province, regiments: [] };
        state.armies.push(army);
      }
      army.regiments.push({ kind, strength: fullStrength(kind) });
      log("recruited", `${name(nation.id)} raises ${kind} at ${place(province)} for ${recruitCost(kind)}`, { nation: nation.id, province });
    }
    const upkeepDue = nationUpkeep(state, nation.id);
    const available = start + income - recruitment;
    const upkeepPaid = Math.min(upkeepDue, available);
    nation.treasury = available - upkeepPaid;
    nation.ledger = { start, income, recruitment, upkeepDue, upkeepPaid, end: nation.treasury };
    if (upkeepPaid < upkeepDue) {
      for (const army of state.armies.filter(a => a.owner === nation.id))
        for (const r of army.regiments) r.strength -= Math.ceil(r.strength / 10);
      log("unpaid", `${name(nation.id)} cannot pay its armies; regiments desert`, { nation: nation.id });
    }
  }
  prune(state, log, adjective);
  state.armies.sort((x, y) => x.id - y.id);

  state.turn = turn + 1;
  const digest = stateDigest(state);
  log("turn", `Turn ${turn} resolved`, { digest });
  return { state, events, rejected, digest };
}

const armyTotal = (regiments: { strength: number }[]) => regiments.reduce((s, r) => s + r.strength, 0);

/** Removes destroyed regiments and empty armies. */
function prune(state: CampaignState, log: (type: string, text: string, extra?: Partial<CampaignEvent>) => void,
  adjective: (nation: NationId) => string) {
  for (const army of state.armies) army.regiments = army.regiments.filter(r => r.strength > 0);
  for (const army of state.armies.filter(a => !a.regiments.length))
    log("destroyed", `${adjective(army.owner)} army ${army.id} is destroyed`, { nation: army.owner });
  state.armies = state.armies.filter(a => a.regiments.length > 0);
}

/**
 * After peace or a broken alliance, armies standing in the other nation's land return to the nearest
 * province their own nation owns (graph distance, then province id). Armies with nowhere to go disband.
 */
function expel(state: CampaignState, x: NationId, y: NationId) {
  const moved: { army: Army; home: ProvinceId | undefined }[] = [];
  for (const army of state.armies) {
    const host = ownerOf(state, army.location)!;
    if (!((army.owner === x && host === y) || (army.owner === y && host === x))) continue;
    const seen = new Set([army.location]);
    let frontier = [army.location];
    let home: ProvinceId | undefined;
    while (frontier.length && !home) {
      const next = [...new Set(frontier.flatMap(id => provinceDef(state, id).adjacent))].filter(id => !seen.has(id)).sort();
      next.forEach(id => seen.add(id));
      home = next.find(id => ownerOf(state, id) === army.owner);
      frontier = next;
    }
    if (home) army.location = home;
    else army.regiments = [];
    moved.push({ army, home });
  }
  state.armies = state.armies.filter(a => a.regiments.length > 0);
  return moved;
}
