/**
 * Controlled, deterministic gameplay audit for Workstream B.
 *
 * Every scenario builds a fresh field of the selected ruleset (FieldV5, the production online
 * ruleset with stable movement, unless `runAudit`/`withRuleset` select another such as v6),
 * places formations explicitly, runs a fixed number of ticks and reports measurements. Nothing here
 * changes engine rules; it only reads the simulation so findings in docs/workstreams/b-tactics.md
 * are reproducible.
 */
import { budgetFor, catalog, draft, type Size, type UnitKind } from "../catalog";
import { commandV5 } from "../commander-v5";
import type { Action, Setup } from "../field";
import { FieldV5 } from "../field-v5";
import { FieldV6 } from "../field-v6";
import type { SpecialRegimentId } from "../factions";
import { coordinatedCommander, stableMovement, type BattleMode, type UnitV5 } from "../rules-v5";
import { engagementSector, type Formation } from "../rules-v4";
import type { RulesV6Changes } from "../rules-v6";
import { groundAt } from "../terrain";

type Placement = Partial<Pick<UnitV5, "x" | "y" | "facing" | "energy" | "morale" | "ready" | "formation">>;
type Sector = "front" | "flank" | "rear";
const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

export type AuditRuleset = { name: string; make: (setup: Setup) => FieldV5 };
export const v5Ruleset: AuditRuleset = { name: "field-command-v5-experimental + stable-v1 movement (production online ruleset)",
  make: setup => new FieldV5(setup) };
/** Experimental v6; `changes` switches individual changes for ablation (recordings always use all). */
export const v6Ruleset = (changes: Partial<RulesV6Changes> = {}): AuditRuleset => ({
  name: "field-command-v6-experimental + stable-v1 movement" + (Object.keys(changes).length ? " " + JSON.stringify(changes) : ""),
  make: setup => new FieldV6(setup, changes) });
let ruleset = v5Ruleset;

/** Runs `run` with every scenario built on `next` (synchronous, restored afterwards). */
export function withRuleset<T>(next: AuditRuleset, run: () => T): T {
  const previous = ruleset;
  ruleset = next;
  try { return run(); } finally { ruleset = previous; }
}

function field(blue: UnitKind[], red: UnitKind[], extra: Partial<Setup> = {}) {
  const setup: Setup = { size: 4, budget: budgetFor(4), blue, red, difficulty: "Officer", map: "crossroads",
    // Controlled scenarios use elimination so the classic objective timer never ends a measurement early.
    doctrine: "balanced", movement: stableMovement, mode: "elimination", ...extra };
  const instance = ruleset.make(setup);
  instance.dispatch({ type: "begin" });
  return instance;
}

function place(instance: FieldV5, id: number, placement: Placement) {
  Object.assign(instance.unit(id)!, placement);
}

/** Point at `gap` field units from `target` in the given sector relative to its facing. */
function around(target: { x: number; y: number; facing: number }, sector: Sector, gap: number) {
  const offset = sector === "front" ? 0 : sector === "flank" ? Math.PI / 2 : Math.PI;
  const angle = target.facing + offset;
  return { x: round(target.x + Math.cos(angle) * gap, 6), y: round(target.y + Math.sin(angle) * gap, 6) };
}

const losses = (unit: UnitV5) => unit.killed + unit.wounded;
const firstEvent = (instance: FieldV5, predicate: (event: FieldV5["events"][number]) => boolean) =>
  instance.events.find(predicate)?.tick ?? null;

/**
 * Red line infantry at the map centre facing west. The anchor lies on road ground (the result
 * records `ground`); every sector uses the same anchor, so the comparison is like for like.
 */
const anchor = { x: 54, y: 32, facing: Math.PI };

/** 1. Fire from one sector against a target that is free to turn and reply. */
export function directionalFire(sector: Sector, ticks = 75) {
  const instance = field(["line"], ["line"]);
  place(instance, 1, { ...anchor });
  place(instance, 0, { ...around(anchor, sector, 10), facing: 0 });
  const shooter = instance.unit(0)!, target = instance.unit(1)!;
  shooter.facing = Math.atan2(target.y - shooter.y, target.x - shooter.x);
  for (let i = 0; i < ticks; i++) instance.step();
  return { sector, ticks, targetLosses: losses(target), targetMorale: round(target.morale),
    shooterLosses: losses(shooter), targetFirstReplyTick: firstEvent(instance, event => event.unit === 1 && !!(event.killed || event.wounded)),
    targetSectorAtEnd: engagementSector(target, shooter), ground: groundAt(instance.ground, target) };
}

/** 2. Target pinned by a frontal line while a second line attacks from `sector`. */
export function pinnedAttack(sector: Sector, ticks = 300) {
  const instance = field(["line", "line"], ["line"]);
  place(instance, 2, { ...anchor });
  const front = around(anchor, "front", 9);
  place(instance, 0, { ...front, facing: 0 });
  const second = sector === "front" ? { x: front.x, y: front.y + 4 } : around(anchor, sector, 11);
  place(instance, 1, { ...second, facing: Math.atan2(anchor.y - second.y, anchor.x - second.x) });
  const target = instance.unit(2)!;
  for (let i = 0; i < ticks && target.alive && !target.routing; i++) instance.step();
  const routeTick = firstEvent(instance, event => event.type === "route" && event.unit === 2);
  return { sector, targetLosses: losses(target), targetMorale: round(target.morale), routeTick,
    routeSeconds: routeTick === null ? null : round(routeTick * 0.2, 1),
    attackerLosses: losses(instance.unit(0)!) + losses(instance.unit(1)!) };
}

/** 3. Ordered heavy cavalry charge against infantry in a given formation and sector. */
export function cavalryCharge(formation: Formation, sector: Sector, ordered = true, ticks = 60) {
  const instance = field(["heavy"], ["line"]);
  place(instance, 1, { ...anchor, formation });
  const start = around(anchor, sector, 8);
  place(instance, 0, { ...start, facing: Math.atan2(anchor.y - start.y, anchor.x - start.x) });
  const accepted = ordered ? instance.dispatch({ type: "charge", ids: [0], target: 1 })
    : instance.dispatch({ type: "order", ids: [0], point: { x: anchor.x, y: anchor.y }, target: 1 });
  const target = instance.unit(1)!, cavalry = instance.unit(0)!;
  for (let i = 0; i < ticks; i++) instance.step();
  return { formation, sector, ordered, accepted, infantryLosses: losses(target), infantryMorale: round(target.morale),
    infantryRouted: target.routing, cavalryLosses: losses(cavalry), cavalryMorale: round(cavalry.morale),
    cavalryEnergy: round(cavalry.energy), hit: instance.events.some(event => event.type === "charge_hit") };
}

/** 4. Damage output per minute against a silent, stationary line target. */
export function firepower(kind: UnitKind, gap: number, targetFormation: Formation = "line", special: SpecialRegimentId | null = null) {
  const instance = field([kind], ["line"], special ? { blueFaction: "britain", blueSpecial: [special] } : {});
  place(instance, 1, { ...anchor, ready: 1e9, formation: targetFormation });
  place(instance, 0, { ...around(anchor, "front", gap), facing: 0 });
  const target = instance.unit(1)!, shooter = instance.unit(0)!;
  for (let i = 0; i < 300; i++) instance.step();
  const shots = instance.events.filter(event => event.unit === 0 && event.target === 1).length;
  return { kind, special, gap, targetFormation, shotsPerMinute: shots, lossesPerMinute: losses(target),
    targetMorale: round(target.morale), ammoLeft: shooter.ammo, routed: target.routing };
}

/** 5. Identical line infantry duel where blue starts at a given energy level. */
export function fatigueDuel(energy: number, ticks = 900) {
  const instance = field(["line"], ["line"]);
  place(instance, 1, { ...anchor });
  place(instance, 0, { ...around(anchor, "front", 10), facing: 0, energy });
  const blue = instance.unit(0)!, red = instance.unit(1)!;
  let tick = 0;
  for (; tick < ticks && active(blue) && active(red); tick++) instance.step();
  const march = field(["line"], ["line"]);
  place(march, 0, { x: 20, y: 32, facing: 0, energy });
  march.dispatch({ type: "order", ids: [0], point: { x: 60, y: 32 } });
  for (let i = 0; i < 50; i++) march.step();
  return { energy, decidedAtTick: tick, winner: active(blue) && !active(red) ? "blue" : active(red) && !active(blue) ? "red" : null,
    blueLosses: losses(blue), redLosses: losses(red), marchDistance10s: round(march.unit(0)!.x - 20) };
}
const active = (unit: UnitV5) => unit.alive > 0 && !unit.routing;

/** 6. Highest gap at which a ranged unit opens fire (rifles advertise 21; archers 17). */
export function effectiveRange(special: SpecialRegimentId | null) {
  for (let gap = 22; gap >= 14; gap--) {
    const result = firepower("archer", gap, "line", special);
    if (result.shotsPerMinute > 0) return { special, maximumFiringGap: gap };
  }
  return { special, maximumFiringGap: null };
}

/** 6b. A routed formation with no enemy nearby: does it ever regroup without a manual rally? */
export function routRecovery(ticks = 600) {
  const instance = field(["line", "line"], ["line"]);
  place(instance, 0, { x: 40, y: 20, morale: 25 });
  place(instance, 1, { x: 30, y: 50 });
  place(instance, 2, { x: 96, y: 50, facing: Math.PI });
  const routed = instance.unit(0)!;
  routed.routing = true;
  routed.routed = 1;
  for (let i = 0; i < ticks; i++) instance.step();
  const routingAfterTicks = routed.routing;
  const autoRegroupTick = firstEvent(instance, event => event.type === "rally" && event.unit === 0);
  const moraleAfterTicks = round(routed.morale);
  const manual = instance.dispatch({ type: "rally", ids: [0] });
  return { ticks, routingAfterTicks, autoRegroupTick, moraleAfterTicks, position: { x: routed.x, y: routed.y },
    moraleBeforeManualRally: 25, manualRallyAccepted: manual, moraleAfterRally: routed.morale,
    secondRallyPossible: (() => { routed.routing = true; return instance.dispatch({ type: "rally", ids: [0] }); })() };
}

/** 7. All-or-nothing validation: one ineligible formation rejects the whole selection. */
export function selectAllCommands(preset: string, size: Size = 8) {
  const army = draft(preset, size);
  const actions: { name: string; action: (ids: number[], enemy: number) => Action }[] = [
    { name: "square", action: ids => ({ type: "formation", ids, formation: "square" }) },
    { name: "column", action: ids => ({ type: "formation", ids, formation: "column" }) },
    { name: "bayonet", action: (ids, enemy) => ({ type: "bayonet", ids, target: enemy }) },
    { name: "charge", action: (ids, enemy) => ({ type: "charge", ids, target: enemy }) },
    { name: "skirmish", action: ids => ({ type: "skirmish", ids }) },
    { name: "entrench", action: ids => ({ type: "entrench", ids }) },
    { name: "rally", action: ids => ({ type: "rally", ids }) },
  ];
  return { preset, army, results: actions.map(({ name, action }) => {
    const instance = field(army, draft("Bulwark", size), { size, budget: budgetFor(size) });
    const ids = instance.frame.units.filter(unit => unit.side === "blue").map(unit => unit.id);
    const enemy = instance.frame.units.find(unit => unit.side === "red")!.id;
    const accepted = instance.dispatch(action(ids, enemy));
    const eligible = ids.filter(id => {
      const probe = field(army, draft("Bulwark", size), { size, budget: budgetFor(size) });
      return probe.dispatch(action([id], enemy));
    });
    return { name, selectAllAccepted: accepted, individuallyEligible: eligible.length, selected: ids.length };
  }) };
}

/** 8. Mixed selections march at the slowest member's pace. */
export function groupPace() {
  const run = (blue: UnitKind[], ids: number[]) => {
    const instance = field(blue, ["line"]);
    blue.forEach((_, index) => place(instance, index, { x: 14, y: 14 + index * 6, facing: 0 }));
    instance.dispatch({ type: "order", ids, point: { x: 50, y: 20 } });
    let tick = 0;
    while (tick < 600 && instance.unit(0)!.orders.length) { instance.step(); tick++; }
    return round(tick * 0.2, 1);
  };
  return { cavalryAloneSeconds: run(["light", "line"], [0]), cavalryWithInfantrySeconds: run(["light", "line"], [0, 1]) };
}

export type BattleStats = { size: Size; blue: string; red: string; mode: BattleMode; seed: number;
  winner: string | null; reason: string; seconds: number; routes: number; rallies: number; reRoutes: number;
  charges: number; chargeHits: number; chargeFailed: number; bayonets: number; formationChanges: number;
  rangedOutOfAmmo: number; rangedUnits: number; lossesBySector: Record<Sector, number>;
  lossesByAttacker: Record<"infantry" | "ranged" | "cavalry" | "artillery", number>; routedNeverRallied: number };

const attackerClass = (kind: UnitKind) => kind === "field" || kind === "siege" ? "artillery" as const :
  kind === "light" || kind === "heavy" ? "cavalry" as const : kind === "archer" ? "ranged" as const : "infantry" as const;

/** 9. Commander-vs-commander battle (both sides use the coordinated scripted commander). */
export function commanderBattle(size: Size, blue: string, red: string, mode: BattleMode, seed: number): BattleStats {
  const archetypes = ["plains", "countryside", "forest", "river"] as const;
  const instance = field(draft(blue, size), draft(red, size), { size, budget: budgetFor(size), mode,
    commander: coordinatedCommander, generated: { seed, archetype: archetypes[seed % archetypes.length] } });
  const lossesBySector = { front: 0, flank: 0, rear: 0 };
  const lossesByAttacker = { infantry: 0, ranged: 0, cavalry: 0, artillery: 0 };
  let processed = instance.events.length;
  while (instance.frame.phase === "battle") {
    commandV5(instance, "blue");
    commandV5(instance, "red");
    instance.step();
    for (const event of instance.events.slice(processed)) {
      const amount = (event.killed ?? 0) + (event.wounded ?? 0);
      if (!amount || event.unit === undefined || event.target === undefined) continue;
      const source = instance.unit(event.unit)!, target = instance.unit(event.target)!;
      lossesBySector[engagementSector(target, source)] += amount;
      lossesByAttacker[attackerClass(source.kind)] += amount;
    }
    processed = instance.events.length;
  }
  const count = (type: string) => instance.events.filter(event => event.type === type).length;
  const units = instance.frame.units as UnitV5[];
  const ranged = units.filter(unit => catalog[unit.kind].ammo > 0);
  return { size, blue, red, mode, seed, winner: instance.frame.result?.winner ?? null, reason: instance.frame.result?.reason ?? "",
    seconds: round(instance.frame.tick * 0.2, 1), routes: count("route"), rallies: count("rally"),
    reRoutes: units.filter(unit => unit.routed > 1).length, charges: count("charge"), chargeHits: count("charge_hit"),
    chargeFailed: count("charge_failed"), bayonets: count("bayonet"), formationChanges: count("formation"),
    rangedOutOfAmmo: ranged.filter(unit => unit.ammo === 0).length, rangedUnits: ranged.length,
    lossesBySector, lossesByAttacker, routedNeverRallied: units.filter(unit => unit.routing && unit.alive > 0).length };
}

export function commanderBatch() {
  const presets = ["Vanguard", "Bulwark", "Outriders"];
  const battles: BattleStats[] = [];
  let seed = 101;
  for (const mode of ["classic", "elimination"] as const)
    for (const blue of presets) for (const red of presets) battles.push(commanderBattle(8, blue, red, mode, seed++));
  for (const blue of presets) battles.push(commanderBattle(15, blue, "Vanguard", "classic", seed++));
  const sum = (pick: (battle: BattleStats) => number) => battles.reduce((total, battle) => total + pick(battle), 0);
  const unitShareByAttacker = { infantry: 0, ranged: 0, cavalry: 0, artillery: 0 };
  for (const battle of battles) for (const kind of [...draft(battle.blue, battle.size), ...draft(battle.red, battle.size)])
    unitShareByAttacker[attackerClass(kind)]++;
  const unitTotal = Object.values(unitShareByAttacker).reduce((a, b) => a + b, 0);
  const allLosses = sum(battle => battle.lossesBySector.front + battle.lossesBySector.flank + battle.lossesBySector.rear);
  const reasons: Record<string, number> = {};
  for (const battle of battles) reasons[battle.reason] = (reasons[battle.reason] ?? 0) + 1;
  return { battles: battles.length, reasons, draws: battles.filter(battle => !battle.winner).length,
    meanSeconds: round(sum(battle => battle.seconds) / battles.length, 1),
    routesPerBattle: round(sum(battle => battle.routes) / battles.length), ralliesTotal: sum(battle => battle.rallies),
    routedUnitsLeftRouting: sum(battle => battle.routedNeverRallied),
    chargesPerBattle: round(sum(battle => battle.charges) / battles.length), chargeHitRate: round(sum(battle => battle.chargeHits) / Math.max(1, sum(battle => battle.charges))),
    bayonetsTotal: sum(battle => battle.bayonets), formationChangesTotal: sum(battle => battle.formationChanges),
    rangedOutOfAmmoShare: round(sum(battle => battle.rangedOutOfAmmo) / Math.max(1, sum(battle => battle.rangedUnits))),
    lossShareBySector: Object.fromEntries((["front", "flank", "rear"] as const).map(sector =>
      [sector, round(sum(battle => battle.lossesBySector[sector]) / allLosses)])),
    lossShareByAttacker: Object.fromEntries((["infantry", "ranged", "cavalry", "artillery"] as const).map(kind =>
      [kind, round(sum(battle => battle.lossesByAttacker[kind]) / allLosses)])),
    unitShareByAttacker: Object.fromEntries(Object.entries(unitShareByAttacker).map(([kind, count]) => [kind, round(count / unitTotal)])),
    detail: battles };
}

/** Every controlled scenario (no commander batch): fast enough for per-change tests. */
export function controlledAudit(rules: AuditRuleset = v5Ruleset) {
  return withRuleset(rules, () => ({
    ruleset: rules.name,
    directionalFire: (["front", "flank", "rear"] as const).map(sector => directionalFire(sector)),
    pinnedAttack: (["front", "flank", "rear"] as const).map(sector => pinnedAttack(sector)),
    cavalryCharge: [
      cavalryCharge("line", "front"), cavalryCharge("line", "flank"), cavalryCharge("line", "rear"),
      cavalryCharge("column", "front"), cavalryCharge("square", "front"), cavalryCharge("square", "rear"),
      cavalryCharge("line", "front", false),
    ],
    firepower: [
      firepower("line", 10), firepower("elite", 10), firepower("archer", 15), firepower("archer", 15, "line", "rifles"),
      firepower("field", 20), firepower("field", 20, "column"), firepower("field", 20, "square"), firepower("siege", 25),
    ],
    artilleryByRange: [8, 14, 20, 26].map(gap => firepower("field", gap)),
    fatigue: [100, 70, 40, 10].map(energy => fatigueDuel(energy)),
    effectiveRange: [effectiveRange(null), effectiveRange("rifles")],
    routRecovery: routRecovery(),
    selectAll: ["Vanguard", "Bulwark", "Outriders"].map(preset => selectAllCommands(preset)),
    groupPace: groupPace(),
  }));
}

export function runAudit(rules: AuditRuleset = v5Ruleset) {
  return { ...controlledAudit(rules), commanderBatch: withRuleset(rules, commanderBatch) };
}

/**
 * v5 against v6 and against v6 with one change at a time (ablation), for b-tactics.md §7. Heavy:
 * eight commander batches. Run via ECHELON_AUDIT_V6_OUT in tactics-audit.test.ts.
 */
export function compareRulesets() {
  const changes = ["autoRegroup", "artilleryFalloff", "squareVolley", "chargeSector", "specialRange"] as const;
  const only = (change: (typeof changes)[number]) =>
    v6Ruleset(Object.fromEntries(changes.map(key => [key, key === change])) as Partial<RulesV6Changes>);
  const summary = (rules: AuditRuleset) => {
    const { detail, ...batch } = withRuleset(rules, commanderBatch);
    const blueWins = detail.filter(battle => battle.winner === "blue").length;
    return { ruleset: rules.name, ...batch, blueWins };
  };
  return {
    v5: runAudit(v5Ruleset),
    v6: runAudit(v6Ruleset()),
    ablation: changes.map(change => ({ change, ...summary(only(change)) })),
    allOff: summary(v6Ruleset(Object.fromEntries(changes.map(key => [key, false])) as Partial<RulesV6Changes>)),
  };
}
