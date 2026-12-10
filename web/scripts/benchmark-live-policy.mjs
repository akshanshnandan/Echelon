// Browser measurement of the live learned general (Workstream C). Starts Vite on port 5185, then in
// headless Chromium:
//   1. opens the normal Play page and records that no model or onnxruntime asset is requested (lazy load);
//   2. opens the preview quick battle with ?opponent=<policy> and records the model/wasm requests;
//   3. runs src/live-ai/bench.ts in the page: production loader + full battles vs the scripted general.
// Usage (from web/): node scripts/benchmark-live-policy.mjs --out ../docs/workstreams/c-ai-browser-latency.json
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const args = process.argv.slice(2);
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const out = option("--out");
const policy = option("--policy", "field-candidates-shaped-100k");
const web = resolve(import.meta.dirname, "..");
const port = 5185;

const server = await createServer({ root: web, logLevel: "error", server: { port, strictPort: true, host: "127.0.0.1" } });
await server.listen();
const browser = await chromium.launch();
try {
  const base = `http://127.0.0.1:${port}`;
  const watch = page => {
    const requests = [];
    page.on("request", request => {
      const url = request.url();
      if (/\.onnx(\?|$)|ort-wasm|onnxruntime/.test(url)) requests.push(url.replace(base, ""));
    });
    return requests;
  };
  const errors = [];

  const plain = await browser.newPage();
  const plainRequests = watch(plain);
  plain.on("pageerror", error => errors.push(`plain: ${error.message}`));
  await plain.goto(`${base}/field-command.html?v2preview=1&quick=1`, { waitUntil: "networkidle" });
  await plain.waitForTimeout(3000);
  await plain.close();

  const learned = await browser.newPage();
  const learnedRequests = watch(learned);
  learned.on("pageerror", error => errors.push(`learned: ${error.message}`));
  await learned.goto(`${base}/field-command.html?v2preview=1&quick=1&opponent=${policy}`, { waitUntil: "networkidle" });
  await learned.waitForTimeout(8000);
  await learned.close();

  const bench = await browser.newPage();
  bench.on("pageerror", error => errors.push(`bench: ${error.message}`));
  await bench.goto(`${base}/field-command.html`, { waitUntil: "networkidle" });
  const battles = ["blue", "red"].flatMap(side => ["balanced", "aggressive", "defensive"].map(doctrine =>
    ({ side, doctrine, roster: "Vanguard", size: 4 })));
  const result = await bench.evaluate(async ({ policy, battles }) => {
    const module = await import("/src/live-ai/bench.ts");
    return module.benchmarkLivePolicy(policy, battles);
  }, { policy, battles });
  await bench.close();

  const report = { schemaVersion: 1, command: `node scripts/benchmark-live-policy.mjs ${args.join(" ")}`,
    browser: `chromium ${browser.version()}`, mode: "vite dev server (unminified app code; same ORT wasm binary)",
    lazyLoading: { plainPlayRequests: plainRequests, learnedOpponentRequests: learnedRequests }, pageErrors: errors, ...result };
  const text = JSON.stringify(report, null, 1);
  if (out) await writeFile(resolve(process.cwd(), out), text + "\n");
  const { rows, ...summary } = report;
  console.log(JSON.stringify({ ...summary, battles: rows.length, fallbacks: rows.filter(row => row.fallback).length }, null, 1));
} finally {
  await browser.close();
  await server.close();
}
