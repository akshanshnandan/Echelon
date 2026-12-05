import { policyIds } from "./general";
import { playV2, type ArenaReplay, type Scenario } from "./runner";

type Policy = typeof policyIds[number];
type Row = { scenario: Scenario; winner: "blue" | "red" | null; digest: string; ticks: number; elapsedMs: number;
  metrics: ReturnType<typeof playV2>["metrics"]; control: { blue: number; red: number } };
const incumbent = (row: Row, side: "blue" | "red") => (side === "blue") !== row.scenario.swapped ? row.scenario.blue : row.scenario.red;
export const eloDelta = (a: number, b: number, score: number) => 24 * (score - 1 / (1 + 10 ** ((b - a) / 400)));
const tally = () => ({ wins: 0, draws: 0, losses: 0 });

export function summarize(matches: Row[]) {
  const table = Object.fromEntries(policyIds.map(id => [id, { id, elo: 1500, ...tally(), offered: 0, accepted: 0,
    rejected: 0, policyMs: 0, peakMs: 0, control: 0 }])) as Record<Policy, {
    id: Policy; elo: number; wins: number; draws: number; losses: number; offered: number; accepted: number;
    rejected: number; policyMs: number; peakMs: number; control: number }>;
  const matchup = Object.fromEntries(policyIds.map(id => [id,
    Object.fromEntries(policyIds.filter(other => other !== id).map(other => [other, tally()]))])) as
    Record<Policy, Partial<Record<Policy, ReturnType<typeof tally>>>>;
  for (let i = 0; i < matches.length; i += 2) {
    const first = matches[i], second = matches[i + 1];
    const { blue, red } = first.scenario;
    if (!second || blue === red || first.scenario.swapped || !second.scenario.swapped ||
        JSON.stringify({ ...second.scenario, swapped: false }) !== JSON.stringify(first.scenario))
      throw Error("Expected adjacent mirrored legs");
    let score = 0;
    for (const row of [first, second]) for (const side of ["blue", "red"] as const) {
      const id = incumbent(row, side), other = id === blue ? red : blue;
      const outcome = !row.winner ? "draws" : row.winner === side ? "wins" : "losses";
      const total = table[id], stat = row.metrics[side];
      total[outcome]++; matchup[id][other]![outcome]++;
      if (id === blue) score += outcome === "wins" ? 1 : outcome === "draws" ? .5 : 0;
      total.offered += stat.offered; total.accepted += stat.accepted; total.rejected += stat.rejected;
      total.policyMs += stat.policyMs; total.peakMs = Math.max(total.peakMs, stat.peakMs);
      total.control += row.control[side];
    }
    const change = eloDelta(table[blue].elo, table[red].elo, score / 2);
    table[blue].elo += change; table[red].elo -= change;
  }
  const throughput = matches.reduce((total, row) => total + row.ticks, 0) * 1000 /
    Math.max(1, matches.reduce((total, row) => total + row.elapsedMs, 0));
  return { matches, table: Object.values(table).sort((a, b) => b.elo - a.elo), matchup, throughput };
}

export function tournament(seeds: readonly number[], sizes: readonly Scenario["size"][], maps: readonly Scenario["map"][],
  save?: (recording: ArenaReplay, index: number) => void, rosters?: Scenario["rosters"]) {
  if (!seeds.length || !sizes.length || !maps.length || seeds.length * sizes.length * maps.length > 48)
    throw Error("Expected a nonempty development grid of at most 48 setups");
  if ([seeds, sizes, maps].some(values => new Set<unknown>(values).size !== values.length))
    throw Error("Development grid entries must be distinct");
  const rows: Row[] = [];
  for (const [i, blue] of policyIds.entries()) for (const red of policyIds.slice(i + 1))
    for (const seed of seeds) for (const size of sizes) for (const map of maps) for (const swapped of [false, true]) {
      const scenario = { seed, size, map, blue, red, swapped, cadence: 10, ...(rosters ? { rosters } : {}) };
      const { recording, metrics, elapsedMs } = playV2(scenario);
      const { final, digest } = recording.battle;
      save?.(recording, rows.length);
      rows.push({ scenario, winner: final.result!.winner, digest, ticks: final.tick, elapsedMs, metrics, control: final.control });
    }
  return summarize(rows);
}
