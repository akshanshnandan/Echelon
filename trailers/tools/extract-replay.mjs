// Reproduces a field-v5-online-v1 recording through the unchanged game engine (OnlineMatch, the same path as
// verifyOnline) and writes every authoritative per-tick snapshot plus the event log for the trailer viewer.
// The viewer only reads this output; it never runs combat. The digest must match the recording or we abort.
// Usage: node trailers/tools/extract-replay.mjs <recording.json> <out.json>
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "../..");
const { createServer } = await import(pathToFileURL(resolve(root, "web/node_modules/vite/dist/node/index.js")).href);
const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("usage: extract-replay.mjs <recording.json> <out.json>");
const raw = await readFile(resolve(input), "utf8");
const recording = JSON.parse(raw);
const server = await createServer({ root: resolve(root, "web"), configFile: false, logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const { OnlineMatch } = await server.ssrLoadModule("/src/multiplayer/match.ts");
  const { battleLimitSeconds, stepSeconds, dimensions } = await server.ssrLoadModule("/src/gameplay/field.ts");
  const { patches } = await server.ssrLoadModule("/src/gameplay/terrain.ts");
  const match = new OnlineMatch(recording.setup);
  const frames = [structuredClone(match.field.frame)];
  let index = 0;
  const max = battleLimitSeconds(recording.setup.size) / stepSeconds;
  while (match.field.frame.phase === "battle" && match.field.frame.tick < max) {
    while (recording.commands[index]?.tick === match.field.frame.tick) {
      const { side, action } = recording.commands[index++];
      if (!match.submit(side, action)) throw new Error("Recorded command rejected at tick " + match.field.frame.tick);
    }
    match.step();
    frames.push(structuredClone(match.field.frame));
  }
  const actual = match.recording();
  if (index !== recording.commands.length || actual.digest !== recording.digest ||
      JSON.stringify(actual.final) !== JSON.stringify(recording.final))
    throw new Error(`Replay mismatch: ${actual.digest} vs ${recording.digest}`);
  const out = {
    source: { file: input.replace(/\\/g, "/"), sha256: createHash("sha256").update(raw).digest("hex"),
      digest: recording.digest, version: recording.version },
    setup: recording.setup, map: { ...dimensions(recording.setup.size), features: patches(recording.setup.size, recording.setup.map ?? "crossroads") },
    commands: recording.commands, events: match.field.events, frames, result: actual.final.result, finalTick: actual.final.tick,
  };
  await mkdir(dirname(resolve(output)), { recursive: true });
  await writeFile(resolve(output), JSON.stringify(out));
  console.log(JSON.stringify({ verified: true, digest: recording.digest, frames: frames.length, events: match.field.events.length,
    result: actual.final.result, tick: actual.final.tick }));
} finally { await server.close(); }
