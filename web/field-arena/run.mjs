import { mkdir, readFile, writeFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const { values } = parseArgs({ options: {
  seeds: { type: "string", default: "1000,1001" },
  sizes: { type: "string", default: "4,8,15" },
  out: { type: "string", default: "runs/field-arena" },
  verify: { type: "string" },
  frames: { type: "string" },
} });
const server = await createServer({
  root, configFile: false, appType: "custom", optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, ws: false },
});
try {
  if (values.verify) {
    const expected = JSON.parse(await readFile(values.verify, "utf8"));
    const tactical = expected.version === "arena-tactical-replay-v1";
    const actual = tactical
      ? await server.ssrLoadModule("/src/field-arena/tactical-replay.ts").then(module => module.reproduceTactical(expected))
      : await server.ssrLoadModule("/src/field-arena/runner.ts").then(module => module.reproduceMatch(expected, !!values.frames));
    const recording = tactical ? actual.recording : actual;
    if (values.frames) await writeFile(values.frames, JSON.stringify({
      version: "field-arena-frames-v1", digest: recording.digest, setup: tactical ? recording.setup : recording.scenario.setup,
      frames: actual.frames, events: recording.events,
    }));
    process.stdout.write(`Verified ${recording.digest}\n`);
  } else {
    const { tournament, markdown } = await server.ssrLoadModule("/src/field-arena/tournament.ts");
    const directory = resolve(values.out);
    await mkdir(resolve(directory, "matches"), { recursive: true });
    const benchmark = tournament(values.seeds.split(",").map(Number), values.sizes.split(",").map(Number),
      (match, index) => writeFileSync(resolve(directory, "matches", `${String(index).padStart(4, "0")}.json`), JSON.stringify(match)));
    await writeFile(resolve(directory, "benchmark.json"), JSON.stringify(benchmark, null, 2));
    const report = markdown(benchmark);
    await writeFile(resolve(directory, "benchmark.md"), report);
    process.stdout.write(report);
  }
} finally {
  await server.close();
}
