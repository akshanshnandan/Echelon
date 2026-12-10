// Workstream C, M-C2: head-to-head comparison of scripted commander revisions coordinated-v1 and coordinated-v2
// (coordinated-v1 plus rallying routed regiments when they are clear of the enemy). Both sides use commandV5;
// each side gets its own revision, and every pairing is played from both seats.
//
// Seeds 160001-160008 are a fresh Workstream C pool reserved for this comparison. They are outside the 38C
// training/dev/held-out pools, the opened 90001-90108 pools, the 140000-159999 experiment pools and the
// reserved >=200000 / 1M-2M final-test ranges. This is an analysis of a scripted rule; no model is selected.
//
// Usage (from web/):  node field-arena/compare-commanders.mjs --out ../docs/workstreams/c-ai-rally-commander.json
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "vite";

const args = process.argv.slice(2);
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const out = option("--out");
const seeds = Array.from({ length: Number(option("--seeds", 8)) }, (_, index) => 160001 + index);
const web = resolve(import.meta.dirname, "..");
const archetypes = ["plains", "countryside", "forest", "river"];

const server = await createServer({ root: web, configFile: false, logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const { budgetFor, draft } = await server.ssrLoadModule("/src/gameplay/catalog.ts");
  const { commandV5 } = await server.ssrLoadModule("/src/gameplay/commander-v5.ts");
  const { FieldV5 } = await server.ssrLoadModule("/src/gameplay/field-v5.ts");
  const { FieldV6 } = await server.ssrLoadModule("/src/gameplay/field-v6.ts");
  const { coordinatedCommander, rallyCommander, stableMovement } = await server.ssrLoadModule("/src/gameplay/rules-v5.ts");
  const rulesets = { v5: FieldV5, v6: FieldV6 };

  function battle(ruleset, size, roster, seed, blueRevision, redRevision) {
    const field = new rulesets[ruleset]({ size, budget: budgetFor(size), blue: draft(roster, size), red: draft(roster, size),
      difficulty: "Officer", doctrine: "balanced", mode: "classic", commander: coordinatedCommander, movement: stableMovement,
      generated: { seed, archetype: archetypes[seed % archetypes.length] } });
    field.dispatch({ type: "begin" });
    while (field.frame.phase === "battle") {
      commandV5(field, "blue", undefined, blueRevision);
      commandV5(field, "red", undefined, redRevision);
      field.step();
    }
    const sideOf = id => field.frame.units.find(unit => unit.id === id)?.side;
    const count = (type, side) => field.events.filter(event => event.type === type && sideOf(event.unit) === side).length;
    const digest = createHash("sha256").update(JSON.stringify({ frame: field.frame, events: field.events })).digest("hex");
    return { winner: field.frame.result?.winner ?? null, reason: field.frame.result?.reason ?? "", ticks: field.frame.tick,
      routes: { blue: count("route", "blue"), red: count("route", "red") },
      rallies: { blue: count("rally", "blue"), red: count("rally", "red") }, digest };
  }

  const games = [];
  const started = Date.now();
  for (const ruleset of Object.keys(rulesets))
    for (const size of [4, 8])
      for (const roster of ["Vanguard", "Bulwark", "Outriders"])
        for (const seed of seeds)
          for (const v2Side of ["blue", "red"]) {
            const result = battle(ruleset, size, roster, seed,
              v2Side === "blue" ? rallyCommander : coordinatedCommander, v2Side === "red" ? rallyCommander : coordinatedCommander);
            const v1Side = v2Side === "blue" ? "red" : "blue";
            games.push({ ruleset, size, roster, seed, v2Side, ...result,
              outcome: result.winner === v2Side ? "v2" : result.winner === v1Side ? "v1" : "draw",
              v2Rallies: result.rallies[v2Side], v1Rallies: result.rallies[v1Side] });
          }

  const summarize = list => ({ games: list.length, distinct: new Set(list.map(game => game.digest)).size,
    v2Wins: list.filter(game => game.outcome === "v2").length, v1Wins: list.filter(game => game.outcome === "v1").length,
    draws: list.filter(game => game.outcome === "draw").length,
    v2Rallies: list.reduce((sum, game) => sum + game.v2Rallies, 0), v1Rallies: list.reduce((sum, game) => sum + game.v1Rallies, 0) });
  const group = key => Object.fromEntries([...new Set(games.map(key))].map(value => [value, summarize(games.filter(game => key(game) === value))]));
  const report = { schemaVersion: 1, command: "cd web; node field-arena/compare-commanders.mjs --out ../docs/workstreams/c-ai-rally-commander.json",
    seeds, revisions: { v1: coordinatedCommander, v2: rallyCommander }, wallSeconds: (Date.now() - started) / 1000,
    total: summarize(games), byRuleset: group(game => game.ruleset), bySize: group(game => `${game.ruleset}-${game.size}`),
    byRoster: group(game => `${game.ruleset}-${game.roster}`), games };
  if (out) await writeFile(out, JSON.stringify(report, null, 1) + "\n");
  console.log(JSON.stringify({ total: report.total, byRuleset: report.byRuleset, bySize: report.bySize, byRoster: report.byRoster,
    wallSeconds: report.wallSeconds }, null, 1));
} finally {
  await server.close();
}
