// Evaluate a registered live policy through the browser inference path (onnxruntime-web, wasm, 1 thread).
// Usage (from web/):
//   node field-arena/eval-live-policy.mjs --grid development --out ../docs/workstreams/c-ai-eval-development.json
//   node field-arena/eval-live-policy.mjs --grid live --out ../docs/workstreams/c-ai-eval-live.json [--limit N]
//   node field-arena/eval-live-policy.mjs --grid play --out ../docs/workstreams/c-ai-eval-play.json
// The development grid is checked game-by-game against the published Phase 38C rows. The live grid uses
// only the fresh seeds frozen in src/live-ai/evaluate.ts. Neither touches a reserved final-test pool.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";

const args = process.argv.slice(2);
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const grid = option("--grid", "development");
const out = option("--out");
const limit = Number(option("--limit", "Infinity"));
const policyId = option("--policy", "field-candidates-shaped-100k");
const web = resolve(import.meta.dirname, "..");
const root = resolve(web, "..");

const server = await createServer({ root: web, configFile: false, logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const evaluate = await server.ssrLoadModule("/src/live-ai/evaluate.ts");
  const { createOnnxNetwork } = await server.ssrLoadModule("/src/live-ai/network.ts");
  const { findPolicy } = await server.ssrLoadModule("/src/live-ai/registry.ts");
  const entry = findPolicy(policyId);
  if (!entry) throw Error(`Unknown policy ${policyId}`);
  const model = await readFile(resolve(root, entry.onnx.path));
  const sha = createHash("sha256").update(model).digest("hex");
  if (sha !== entry.onnx.sha256) throw Error("Model hash does not match the registry");
  const ortDist = resolve(web, "node_modules/onnxruntime-web/dist") + "/";
  const network = await createOnnxNetwork(new Uint8Array(model), { wasmPaths: pathToFileURL(ortDist).href });

  const specs = grid === "development" ? evaluate.developmentGrid()
    : grid === "live" ? (({ arena, scripted }) => [...arena, ...scripted, ...scripted.map(spec => ({ ...spec, baseline: true }))])(evaluate.liveEvaluationGrid())
    : grid === "play" ? (scripted => [...scripted, ...scripted.map(spec => ({ ...spec, baseline: true }))])(evaluate.playEvaluationGrid())
    : null;
  if (!specs) throw Error("--grid must be development, live or play");
  const gridDigest = createHash("sha256").update(JSON.stringify(specs)).digest("hex");
  const started = performance.now();
  const results = [];
  for (const spec of specs.slice(0, limit)) {
    results.push(await evaluate.playGame(spec, spec.baseline ? null : network));
    if (results.length % 20 === 0) process.stderr.write(`${results.length}/${Math.min(specs.length, limit)} games, ${((performance.now() - started) / 1000).toFixed(0)} s\n`);
  }
  const wallSeconds = (performance.now() - started) / 1000;
  const label = result => result.spec.baseline ? "scripted-baseline" : `policy-vs-${result.spec.kind}`;
  const report = {
    schemaVersion: 1, policy: { id: entry.id, onnxSha256: sha, encoding: entry.encoding }, grid, gridDigest,
    games: results.length, wallSeconds,
    runtime: { node: process.version, platform: `${process.platform} ${process.arch}`, inference: "onnxruntime-web wasm, 1 thread" },
    command: `node field-arena/eval-live-policy.mjs ${args.join(" ")}`,
    summary: evaluate.breakdown(results, label),
  };
  if (grid === "development") {
    const published = new Map();
    for (const line of (await readFile(resolve(root, "docs/phase38c/development.jsonl"), "utf8")).split("\n").filter(Boolean)) {
      const row = JSON.parse(line);
      if (row.experiment === "shaped-100k" && row.actor === "ppo") {
        const s = row.scenario;
        published.set([s.seed, s.map, s.opponent, s.side].join(), row);
      }
    }
    const mismatches = results.filter(result => {
      const s = result.spec, row = published.get([s.seed, s.map, s.opponent, s.side].join());
      return !row || row.tick !== result.ticks || row.result.winner !== result.winner || row.result.reason !== result.reason ||
        row.control.blue !== result.control.blue || row.control.red !== result.control.red ||
        row.accepted[s.side] !== result.commands - result.rejected || row.decisions !== result.decisions;
    }).map(result => result.spec);
    report.publishedComparison = { experiment: "shaped-100k", compared: results.length, mismatches,
      fields: ["tick", "winner", "reason", "control", "accepted policy commands", "decisions"] };
  } else if (grid === "play") {
    const live = results.filter(result => !result.spec.baseline), base = results.filter(result => result.spec.baseline);
    report.breakdown = {
      byOpponentRoster: evaluate.breakdown(live, r => r.spec.opponentRoster),
      byDoctrine: evaluate.breakdown(live, r => r.spec.doctrine),
      byMap: evaluate.breakdown(live, r => r.spec.map),
      baselineByOpponentRoster: evaluate.breakdown(base, r => r.spec.opponentRoster),
      baselineByDoctrine: evaluate.breakdown(base, r => r.spec.doctrine),
    };
  } else {
    const live = results.filter(result => !result.spec.baseline);
    report.breakdown = {
      arenaByOpponent: evaluate.breakdown(live.filter(r => r.spec.kind === "arena"), r => r.spec.opponent),
      arenaByMap: evaluate.breakdown(live.filter(r => r.spec.kind === "arena"), r => r.spec.map),
      arenaBySide: evaluate.breakdown(live.filter(r => r.spec.kind === "arena"), r => r.spec.side),
      scriptedBySize: evaluate.breakdown(live.filter(r => r.spec.kind === "scripted"), r => `size-${r.spec.size}`),
      scriptedBySide: evaluate.breakdown(live.filter(r => r.spec.kind === "scripted"), r => r.spec.side),
      scriptedByDoctrine: evaluate.breakdown(live.filter(r => r.spec.kind === "scripted"), r => r.spec.doctrine),
      scriptedSize4ByRoster: evaluate.breakdown(live.filter(r => r.spec.kind === "scripted" && r.spec.size === 4), r => r.spec.roster),
      baselineBySize: evaluate.breakdown(results.filter(r => r.spec.baseline), r => `size-${r.spec.size}`),
      baselineBySide: evaluate.breakdown(results.filter(r => r.spec.baseline), r => r.spec.side),
    };
  }
  // Baseline rows run the scripted general with no network, so the engine-level
  // fallback reason ("load-failed") is not a failure; label it honestly. Artifacts
  // written before this change carry "load-failed" on baseline rows.
  report.rows = results.map(({ latenciesMs, ...row }) => ({ ...row,
    ...(row.spec.baseline ? { fallback: "scripted-baseline" } : {}),
    latencyP50: evaluate.summarize([{ ...row, latenciesMs }]).latencyMs.p50 }));
  const text = JSON.stringify(report, null, 1);
  if (out) await writeFile(resolve(process.cwd(), out), text + "\n");
  console.log(JSON.stringify({ grid, games: results.length, wallSeconds: Math.round(wallSeconds), gridDigest,
    summary: report.summary, publishedComparison: report.publishedComparison && { mismatches: report.publishedComparison.mismatches.length } }, null, 1));
  await network.dispose?.();
} finally {
  await server.close();
}
