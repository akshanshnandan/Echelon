/**
 * Offline evaluation of a live policy (Workstream C). Runs complete headless battles through the same
 * PolicyBattle/PolicyCommander path the browser uses, and reports wins, distinct games (deduplicated by
 * a digest of the policy's command log and the final frame), latency and invalid actions.
 *
 * Grids here use only development seeds (71001-71002, for parity with the published Phase 38C rows) or
 * fresh evaluation seeds frozen in `liveEvaluationGrid`. Reserved final-test pools are never touched.
 */
import { createHash } from "node:crypto";
import { createGeneral, type PolicyId } from "../arena-v2/general";
import type { Size } from "../gameplay/catalog";
import type { Side } from "../gameplay/field";
import type { TacticalDoctrine } from "../gameplay/rules-v4";
import type { Archetype } from "../gameplay/battlefield-generator";
import { commandV5 } from "../gameplay/commander-v5";
import { PolicyBattle } from "./battle";
import { PolicyCommander, percentile } from "./commander";
import { beginField, generalController, playSetup, researchSetup, type Roster } from "./headless";
import type { PolicyNetwork } from "./network";
import { candidateContext } from "./observation";

export type MapChoice = "crossroads" | "orchard" | Archetype;

/** The policy against one of the four Arena (handcrafted) generals, research-match rules. */
export type ArenaGame = { kind: "arena"; seed: number; size: Size; map: MapChoice; side: Side; opponent: PolicyId;
  roster: Roster; opponentRoster: Roster };
/** The policy (or, as a baseline, the scripted commander) against Play's scripted commander. */
export type ScriptedGame = { kind: "scripted"; seed: number; size: Size; map: MapChoice; side: Side; doctrine: TacticalDoctrine;
  roster: Roster; opponentRoster: Roster; baseline?: boolean };
export type GameSpec = ArenaGame | ScriptedGame;

export type GameResult = {
  spec: GameSpec; winner: Side | null; reason: string | null; won: boolean; ticks: number; control: Record<Side, number>;
  digest: string; decisions: number; commands: number; passes: number; illegalSelections: number; rejected: number;
  opponentRejected: number; fallback: string | null; latenciesMs: number[];
};

const opposite = (side: Side): Side => side === "blue" ? "red" : "blue";
const terrain = (seed: number, map: MapChoice) => map === "crossroads" || map === "orchard"
  ? { map } : { map: "crossroads" as const, generated: { seed, archetype: map } };

/** Plays one battle to the end. `network` null runs the scripted commander in the policy's seat (baseline). */
export async function playGame(spec: GameSpec, network: PolicyNetwork | null, clock?: () => number): Promise<GameResult> {
  const { map, generated } = terrain(spec.seed, spec.map);
  const sides = { [spec.side]: spec.roster, [opposite(spec.side)]: spec.opponentRoster } as Record<Side, Roster>;
  const setup = spec.kind === "arena"
    ? researchSetup({ size: spec.size, map, generated, blue: sides.blue, red: sides.red })
    : playSetup({ size: spec.size, map, generated, blue: sides.blue, red: sides.red, doctrine: spec.doctrine });
  const field = beginField(setup);
  const commander = network && new PolicyCommander(network, candidateContext(setup, spec.side), clock);
  const battle = new PolicyBattle(field, spec.side, commander);
  if (!network) battle.fallBack("load-failed");
  const enemy = opposite(spec.side);
  const arena = spec.kind === "arena" ? generalController(createGeneral(spec.opponent, spec.seed * 2 + 1), enemy) : null;
  const start = field.frame.tick;
  let opponentRejected = 0;
  while (field.frame.phase === "battle") {
    // Research-match order: both seats decide on the same frame and the policy's command lands first.
    const planned = arena?.(battle, field.frame.tick - start);
    if (battle.decisionDue) await battle.decide();
    if (planned && !battle.dispatch(planned.action, planned.side)) opponentRejected++;
    if (!arena) commandV5(field, enemy);
    battle.step();
  }
  const result = field.frame.result;
  const stats = commander?.stats;
  const digest = createHash("sha256").update(JSON.stringify({ spec: { ...spec, baseline: undefined }, commands: battle.commands,
    frame: field.frame })).digest("hex");
  return { spec, winner: result?.winner ?? null, reason: result?.reason ?? null, won: result?.winner === spec.side,
    ticks: field.frame.tick, control: { ...field.frame.control }, digest, decisions: stats?.decisions ?? 0,
    commands: stats?.commands ?? 0, passes: stats?.passes ?? 0, illegalSelections: stats?.illegalSelections ?? 0,
    rejected: stats?.rejected ?? 0, opponentRejected, fallback: battle.fallbackReason, latenciesMs: stats?.latenciesMs ?? [] };
}

export type Summary = {
  games: number; wins: number; draws: number; distinctGames: number; distinctWins: number;
  decisions: number; commands: number; illegalSelections: number; rejected: number; fallbacks: number;
  latencyMs: { p50: number | null; p95: number | null; max: number | null; mean: number | null };
};

/** Aggregates results. Distinct counts keep the first game for each digest. */
export function summarize(results: readonly GameResult[]): Summary {
  const distinct = new Map<string, GameResult>();
  for (const result of results) if (!distinct.has(result.digest)) distinct.set(result.digest, result);
  const latencies = results.flatMap(result => result.latenciesMs);
  const sum = (pick: (result: GameResult) => number) => results.reduce((total, result) => total + pick(result), 0);
  return { games: results.length, wins: sum(result => Number(result.won)), draws: sum(result => Number(!result.winner)),
    distinctGames: distinct.size, distinctWins: [...distinct.values()].filter(result => result.won).length,
    decisions: sum(result => result.decisions), commands: sum(result => result.commands),
    illegalSelections: sum(result => result.illegalSelections), rejected: sum(result => result.rejected),
    fallbacks: sum(result => Number(result.fallback !== null && result.decisions > 0)),
    latencyMs: { p50: percentile(latencies, .5), p95: percentile(latencies, .95),
      max: latencies.length ? Math.max(...latencies) : null,
      mean: latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null } };
}

/** Groups results by a key and summarizes each group. */
export function breakdown(results: readonly GameResult[], key: (result: GameResult) => string) {
  const groups: Record<string, GameResult[]> = {};
  for (const result of results) (groups[key(result)] ??= []).push(result);
  return Object.fromEntries(Object.entries(groups).sort().map(([name, group]) => [name, summarize(group)]));
}

const sides: Side[] = ["blue", "red"];
const arenaOpponents: PolicyId[] = ["balanced", "aggressive", "defensive", "maneuver"];

/** Phase 38C development grid (seeds 71001-71002, Crossroads and Orchard, 4 generals, both seats). */
export function developmentGrid(): ArenaGame[] {
  return [71001, 71002].flatMap(seed => (["crossroads", "orchard"] as const).flatMap(map => arenaOpponents.flatMap(opponent =>
    sides.map(side => ({ kind: "arena" as const, seed, size: 4 as Size, map, side, opponent, roster: "Vanguard" as Roster,
      opponentRoster: "Vanguard" as Roster })))));
}

/**
 * Frozen live-evaluation grid (Workstream C, M-C1). Seeds 90001-90008 are fresh: they lie outside the
 * Phase 38C training (60000-69999, 72000-79999), development (71001-71002) and opened held-out (81001-81003)
 * pools and outside every reserved final-test range (Command v4 >= 200000, field arena 1,000,000-1,999,999).
 * Generated maps make the seed matter; fixed maps appear once per configuration.
 */
export const liveEvaluationSeeds = [90001, 90002, 90003, 90004, 90005, 90006, 90007, 90008];

export function liveEvaluationGrid(): { arena: ArenaGame[]; scripted: ScriptedGame[] } {
  const seeds = liveEvaluationSeeds;
  const generated: Archetype[] = ["plains", "countryside", "forest", "river", "marshland", "settlement", "pass"];
  // Each seed gets one generated archetype (rotating), so 8 seeds cover all 7 archetypes.
  const maps = (seed: number, index: number) => [{ seed, map: generated[index % generated.length] as MapChoice }];
  const fixed = [{ seed: seeds[0], map: "crossroads" as MapChoice }, { seed: seeds[0], map: "orchard" as MapChoice }];
  const terrains = [...fixed, ...seeds.flatMap(maps)];
  const arena: ArenaGame[] = terrains.flatMap(({ seed, map }) => arenaOpponents.flatMap(opponent => sides.map(side =>
    ({ kind: "arena" as const, seed, size: 4 as Size, map, side, opponent, roster: "Vanguard" as Roster, opponentRoster: "Vanguard" as Roster }))));
  const doctrines: TacticalDoctrine[] = ["balanced", "aggressive", "defensive"];
  const rosters: Roster[] = ["Vanguard", "Bulwark", "Outriders"];
  const scripted: ScriptedGame[] = [];
  for (const size of [4, 8, 15] as Size[])
    for (const { seed, map } of size === 4 ? terrains : terrains.slice(0, 4))
      for (const doctrine of doctrines)
        for (const side of sides)
          for (const roster of size === 4 ? rosters : ["Vanguard" as Roster])
            scripted.push({ kind: "scripted", seed, size, map, side, doctrine, roster, opponentRoster: roster });
  return { arena, scripted };
}

/**
 * Frozen Play-configuration grid (Workstream C, M-C1). The live grid above showed that the policy loses every
 * Bulwark-commanded and nearly every 8- and 15-regiment game, so Play restricts it to 4 regiments and lets it
 * field the Vanguard army it was trained with. To avoid confirming that choice on the seeds that suggested
 * it, this grid uses another fresh pool, 90101-90108 (outside training, development, opened held-out and
 * every reserved range). The policy holds Play's AI seat (red) with Vanguard; the scripted commander holds
 * the human's seat with each of the three preset rosters and each doctrine.
 */
export const playEvaluationSeeds = [90101, 90102, 90103, 90104, 90105, 90106, 90107, 90108];

export function playEvaluationGrid(): ScriptedGame[] {
  const seeds = playEvaluationSeeds;
  const generated: Archetype[] = ["plains", "countryside", "forest", "river", "marshland", "settlement", "pass"];
  const terrains = [{ seed: seeds[0], map: "crossroads" as MapChoice }, { seed: seeds[0], map: "orchard" as MapChoice },
    ...seeds.map((seed, index) => ({ seed, map: generated[index % generated.length] as MapChoice }))];
  const doctrines: TacticalDoctrine[] = ["balanced", "aggressive", "defensive"];
  const rosters: Roster[] = ["Vanguard", "Bulwark", "Outriders"];
  return terrains.flatMap(({ seed, map }) => doctrines.flatMap(doctrine => rosters.map(opponentRoster =>
    ({ kind: "scripted" as const, seed, size: 4 as Size, map, side: "red" as Side, doctrine, roster: "Vanguard" as Roster, opponentRoster }))));
}
