import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve("runs/field-arena/phase35c-candidates");
await mkdir(output, { recursive: true });
const server = await createServer({ root, configFile: false, appType: "custom",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const { developmentGrid } = await server.ssrLoadModule("/src/field-arena/scenarios.ts");
  const { builtin } = await server.ssrLoadModule("/src/field-arena/agents.ts");
  const { playMatch } = await server.ssrLoadModule("/src/field-arena/runner.ts");
  const scenarios = developmentGrid([1101, 1102, 1103], [15]);
  const pairs = [["formation", "hybrid"], ["tactical", "strategist"]];
  const summaries = [];
  for (const pair of pairs) for (const scenario of scenarios) {
    const match = playMatch(scenario, pair.map(builtin), false);
    const counts = Object.fromEntries(["order", "charge", "charge_hit", "cannon", "volley", "route"]
      .map(type => [type, match.events.filter(event => event.type === type).length]));
    const summary = { file: `${String(summaries.length).padStart(2, "0")}.json`, seed: scenario.seed,
      map: scenario.setup.map, mirrored: scenario.mirrored, generals: pair, winner: match.final.result?.winner,
      endTick: match.final.tick, commands: [match.counts.blue.commands, match.counts.red.commands],
      control: match.final.control, ...counts, digest: match.digest };
    summaries.push(summary);
    await writeFile(resolve(output, summary.file), JSON.stringify(match));
    process.stdout.write(JSON.stringify(summary) + "\n");
  }
  await writeFile(resolve(output, "summary.json"), JSON.stringify(summaries, null, 2));
} finally { await server.close(); }
