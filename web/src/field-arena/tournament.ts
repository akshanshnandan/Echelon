import type { Size } from "../gameplay/catalog";
import { agentIds, builtin, type AgentId } from "./agents";
import { playMatch, type Match } from "./runner";
import { developmentGrid, seat } from "./scenarios";

export type ResultRow = ReturnType<typeof matchRow>;
function matchRow(match: Match) {
  const winner = match.final.result!.winner;
  return {
    scenario: match.scenario, agents: match.entrants.map(agent => agent.id),
    winner: winner === null ? null : match.entrants[seat(winner, match.scenario.mirrored)].id,
    winningSide: winner, reason: match.final.result!.reason, ticks: match.final.tick, digest: match.digest, wallMs: match.wallMs,
    armies: match.armies.map(army => ({
      ...army, agent: match.entrants[seat(army.side, match.scenario.mirrored)].id,
      morale: match.meanFitMorale[army.side], ...match.counts[army.side],
    })),
  };
}

const record = () => ({ wins: 0, draws: 0, losses: 0, points: 0 });
export function aggregate(rows: readonly ResultRow[]) {
  const standings = Object.fromEntries(agentIds.map(id => [id, {
    ...record(), elo: 1500, controlSeconds: 0, killed: 0, wounded: 0,
    commands: 0, opportunities: 0, passes: 0, morale: 0, moraleSamples: 0,
  }])) as Record<AgentId, ReturnType<typeof record> & {
    elo: number; controlSeconds: number; killed: number; wounded: number;
    commands: number; opportunities: number; passes: number; morale: number; moraleSamples: number;
  }>;
  const matrix = Object.fromEntries(agentIds.map(id => [id,
    Object.fromEntries(agentIds.filter(other => id !== other).map(other => [other, record()])),
  ])) as Record<AgentId, Partial<Record<AgentId, ReturnType<typeof record>>>>;

  for (let i = 0; i < rows.length; i += 2) {
    const first = rows[i], second = rows[i + 1];
    const [a, b] = first.agents;
    if (!second || a === b || !standings[a] || !standings[b] || first.scenario.mirrored || !second.scenario.mirrored ||
        first.scenario.seed !== second.scenario.seed || second.agents[0] !== a || second.agents[1] !== b ||
        first.scenario.setup.size !== second.scenario.setup.size || first.scenario.setup.map !== second.scenario.setup.map ||
        first.scenario.setup.budget !== second.scenario.setup.budget || first.scenario.setup.difficulty !== second.scenario.setup.difficulty ||
        JSON.stringify(first.scenario.setup.blue) !== JSON.stringify(second.scenario.setup.red) ||
        JSON.stringify(first.scenario.setup.red) !== JSON.stringify(second.scenario.setup.blue)) {
      throw new Error("Expected adjacent original and mirrored match rows");
    }
    let scoreA = 0;
    for (const row of [first, second]) {
      if (row.winner !== null && row.winner !== a && row.winner !== b) throw new Error("Unknown match winner");
      for (const [agent, opponent] of [[a, b], [b, a]] as const) {
        const outcome = row.winner === null ? "draws" : row.winner === agent ? "wins" : "losses";
        const points = outcome === "wins" ? 1 : outcome === "draws" ? .5 : 0;
        const total = standings[agent], cell = matrix[agent][opponent]!;
        total[outcome]++; cell[outcome]++;
        total.points += points; cell.points += points;
        if (agent === a) scoreA += points;
        const army = row.armies.find(item => item.agent === agent)!;
        for (const key of ["controlSeconds", "killed", "wounded", "commands", "opportunities", "passes"] as const) total[key] += army[key];
        if (army.morale !== null) { total.morale += army.morale; total.moraleSamples++; }
      }
    }
    const expected = 1 / (1 + 10 ** ((standings[b].elo - standings[a].elo) / 400));
    const change = 24 * (scoreA / 2 - expected);
    standings[a].elo += change;
    standings[b].elo -= change;
  }
  const totals = Object.entries(standings).map(([id, total]) => {
    const { morale, moraleSamples, ...stats } = total;
    const games = stats.wins + stats.draws + stats.losses;
    return { id, ...stats, games, score: games ? stats.points / games : null,
      averageFinalFitMorale: moraleSamples ? morale / moraleSamples : null };
  });
  const matchups = Object.fromEntries(agentIds.map(id => [id,
    Object.fromEntries(Object.entries(matrix[id]).map(([opponent, cell]) => {
      const games = cell.wins + cell.losses + cell.draws;
      return [opponent, { ...cell, games, score: games ? cell.points / games : null }];
    })),
  ]));
  return { standings: totals, matchups };
}

export function tournament(seeds: readonly number[], sizes?: readonly Size[], recordMatch?: (match: Match, index: number) => void) {
  const grid = developmentGrid(seeds, sizes);
  const started = performance.now();
  const rows: ResultRow[] = [];
  for (const [i, a] of agentIds.entries()) for (const b of agentIds.slice(i + 1)) {
    for (const scenario of grid) {
      const match = playMatch(scenario, [builtin(a), builtin(b)]);
      recordMatch?.(match, rows.length);
      rows.push(matchRow(match));
    }
  }
  const tickCount = rows.reduce((sum, row) => sum + row.ticks, 0);
  const measuredMs = rows.reduce((sum, row) => sum + row.wallMs, 0);
  return {
    version: "field-arena-benchmark-v1", pool: "development", seeds, sizes: [...new Set(grid.map(item => item.setup.size))],
    matches: rows, ...aggregate(rows),
    performance: { tickCount, measuredMs, ticksPerSecond: tickCount * 1000 / measuredMs,
      battlesPerSecond: rows.length * 1000 / measuredMs, elapsedMs: performance.now() - started },
  };
}

export function markdown(benchmark: ReturnType<typeof tournament>) {
  const lines = [
    "# Field Command v3 Arena development benchmark", "",
    `${benchmark.matches.length} battles on ${benchmark.sizes.join(", ")} formation limits. Development seeds ${benchmark.seeds.join(", ")}. Each pair played on both maps with mirrored legs.`, "",
    "| General | Wins | Draws | Losses | Score | Provisional Elo | Objective seconds / match | Commands / match | Final fit morale |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...benchmark.standings.map(row =>
      `| ${row.id} | ${row.wins} | ${row.draws} | ${row.losses} | ${(row.score! * 100).toFixed(1)}% | ${Math.round(row.elo)} | ${(row.controlSeconds / row.games).toFixed(1)} | ${(row.commands / row.games).toFixed(1)} | ${row.averageFinalFitMorale?.toFixed(1) ?? "n/a"} |`),
    "", "## Matchup scores", "",
    `| General | ${agentIds.join(" | ")} |`, `| --- | ${agentIds.map(() => "---:").join(" | ")} |`,
    ...agentIds.map(id => `| ${id} | ${agentIds.map(opponent => {
      const score = benchmark.matchups[id][opponent]?.score;
      return score == null ? "-" : `${(score * 100).toFixed(1)}%`;
    }).join(" | ")} |`),
    "", `Headless performance was ${Math.round(benchmark.performance.ticksPerSecond).toLocaleString("en-US")} simulation ticks/s and ${benchmark.performance.battlesPerSecond.toFixed(1)} battles/s. This includes policies, metrics and digest generation and excludes artifact writes.`,
    "", "Scores count a win as one and a draw as half. The scripted adapter uses its native cadence and can update several units at once. Elo describes these development matches only.", "",
  ];
  return lines.join("\n");
}
