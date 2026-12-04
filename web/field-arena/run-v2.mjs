import { writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "vite";

const root = resolve(import.meta.dirname, "../..");
const server = await createServer({ root: resolve(root, "web"), configFile: false, logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const [action, argument] = process.argv.slice(2);
  if (action === "--verify") {
    const { reproduceV2 } = await server.ssrLoadModule("/src/arena-v2/runner.ts");
    const result = reproduceV2(JSON.parse(await readFile(argument, "utf8")));
    if (process.argv[4]) await writeFile(process.argv[4], JSON.stringify(result));
    console.log("Verified " + result.recording.battle.digest);
  } else {
    const { tournament } = await server.ssrLoadModule("/src/arena-v2/tournament.ts");
    const custom = action === "--config";
    if (action && !custom) throw Error("Expected --verify, --config, or no argument");
    const config = custom ? JSON.parse(await readFile(argument, "utf8")) :
      { seeds: [1001, 1002, 1003], sizes: [4, 15], maps: ["crossroads", "orchard", "countryside"] };
    const work = resolve(root, custom ? "runs/arena-v2-custom" : "runs/arena-v2");
    const report = custom ? work : resolve(root, "docs/phase38a");
    await mkdir(work, { recursive: true });
    await mkdir(report, { recursive: true });
    let showcase;
    const result = tournament(config.seeds, config.sizes, config.maps, (recording, index) => {
      writeFileSync(resolve(work, String(index).padStart(3, "0") + ".json"), JSON.stringify(recording));
      if (recording.scenario.size !== 15 || recording.scenario.map !== "countryside") return;
      const commands = recording.battle.commands.filter(command => command.tick < 250);
      const score = commands.filter(command => command.action.type === "bayonet" || command.action.type === "charge").length;
      if (!showcase || score > showcase.score) showcase = { score, recording, index };
    }, config.rosters);
    await writeFile(resolve(report, "benchmark.json"), JSON.stringify(result) + "\n");
    if (showcase) await writeFile(resolve(report, "showcase.json"), JSON.stringify(showcase.recording) + "\n");
    console.log(JSON.stringify({ matches: result.matches.length, throughput: result.throughput, standings: result.table,
      showcase: showcase && { index: showcase.index, scenario: showcase.recording.scenario, digest: showcase.recording.battle.digest } }, null, 2));
  }
} finally { await server.close(); }
