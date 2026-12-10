// Workstream C, M-C2: browser smoke test of the learned general in the AI Arena (?arena=v2).
// Start the local Arena first:  $env:ECHELON_ARENA_PORT=5185; node experimental/battlefield/serve.mjs
// Then (from web/):              node field-arena/smoke-arena-learned.mjs --out ../docs/workstreams/c-ai-arena-smoke.json
// Picks "Learned General" on one side against the Balanced handcrafted general, 4 per side, on Crossroads with
// Arena practice seed 1000 (pool 1000-1999). It waits for the server to verify the recording, and logs which
// model and ORT files the page requested before and after the choice. The plain page load must request none.
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const out = option("--out");
const base = option("--base", "http://127.0.0.1:5185");
const seed = Number(option("--seed", 1000));
const side = option("--side", "blue");

const browser = await chromium.launch();
const result = { base, seed, side, opponent: "balanced", size: 4, map: "crossroads" };
try {
  const page = await browser.newPage();
  const requests = [];
  page.on("request", request => requests.push(request.url()));
  const heavy = () => requests.filter(url => /\.onnx|ort[.-]|onnxruntime/.test(url)).map(url => new URL(url).pathname);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`${base}/experimental/battlefield/?arena=v2`, { waitUntil: "networkidle", timeout: 120_000 });
  result.heavyRequestsOnLoad = heavy();
  const learned = await page.$$eval(`#${side} option[data-learned]`, options => options.map(option => ({ value: option.value, label: option.textContent })));
  result.learnedOptions = learned;
  if (!learned.length) throw new Error("No learned general is listed");
  await page.selectOption(`#${side}`, learned[0].value);
  await page.selectOption(`#${side === "blue" ? "red" : "blue"}`, "balanced");
  await page.selectOption("#size", "4");
  await page.selectOption("#map", "crossroads");
  await page.fill("#seed", String(seed));
  result.note = await page.$eval("#learned-note", note => ({ hidden: note.hidden, policy: note.dataset.policy, text: note.textContent }));
  const started = Date.now();
  await page.click("#run");
  await page.waitForFunction(() => [...document.querySelectorAll("#history option")].some(option => option.textContent === "Verified Field V5 replay") ||
    /could not play|error|invalid/i.test(document.querySelector("#status")?.textContent ?? ""), null, { timeout: 600_000 });
  result.seconds = (Date.now() - started) / 1000;
  result.status = await page.$eval("#status", status => status.textContent);
  result.history = await page.$$eval("#history option", options => options.map(option => option.textContent));
  result.verified = result.history.includes("Verified Field V5 replay");
  result.heavyRequestsAfterChoice = heavy();
  result.pageErrors = errors;
} finally {
  await browser.close();
}
console.log(JSON.stringify(result, null, 1));
if (out) await writeFile(out, JSON.stringify(result, null, 1) + "\n");
if (!result.verified || result.heavyRequestsOnLoad.length) process.exitCode = 1;
