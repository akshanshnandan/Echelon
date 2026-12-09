// Battlefield paint benchmark: 4v4, 8v8, 15v15 and 25v25 quick battles at 1920x1080.
// Measures the time spent in the battlefield paint() call and the browser frame interval
// while the battle runs in real time at 2x speed. Run against a Vite dev server or a local
// preview build (?quick=1&size=N is honoured only by local previews).
//
//   node scripts/benchmark-battlefield.mjs [label]
//
// Writes docs/phase40b/graphics/benchmark-<label>.json.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5199";
const label = process.argv[2] ?? "current";
const seconds = Number(process.env.ECHELON_BENCH_SECONDS ?? 8);
const output = resolve(import.meta.dirname, "../../docs/phase40b/graphics");
await mkdir(output, { recursive: true });

const quantile = (values, q) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};
const round = value => Math.round(value * 100) / 100;

const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1" });
const results = [];
try {
  const runs = [[4, 1], [8, 1], [15, 1], [25, 1], [25, 2.4]];
  for (const [size, zoom] of runs) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.addInitScript(() => {
      localStorage.setItem("field-briefing-dismissed", "true");
      localStorage.setItem("field-guidance-dismissed", "true");
      localStorage.setItem("echelon-interface-mode", "commander");
    });
    await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}`);
    await page.locator(".field-battle").waitFor();
    await page.getByRole("button", { name: "Begin Battle" }).click();
    await page.getByLabel("Battle speed").selectOption("2");
    if (zoom > 1) {
      const box = await page.locator(".field-battle canvas").first().boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(60); }
    }
    await page.waitForTimeout(2500);
    const sample = await page.evaluate(async duration => {
      const paints = [];
      window.__echelonPaintTimes = paints;
      const frames = [];
      let last = performance.now();
      const end = last + duration;
      await new Promise(done => {
        const step = now => {
          frames.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
      delete window.__echelonPaintTimes;
      return { paints, frames: frames.slice(1) };
    }, seconds * 1000);
    const result = {
      size, zoom,
      paints: sample.paints.length,
      paintMedianMs: round(quantile(sample.paints, 0.5)),
      paintP95Ms: round(quantile(sample.paints, 0.95)),
      frameMedianMs: round(quantile(sample.frames, 0.5)),
      frameP95Ms: round(quantile(sample.frames, 0.95)),
      fps: round(sample.frames.length / seconds),
    };
    results.push(result);
    console.log(`${size}v${size} zoom ${zoom}: paint median ${result.paintMedianMs} ms, p95 ${result.paintP95Ms} ms; ` +
      `frame p95 ${result.frameP95Ms} ms; ${result.fps} fps`);
    await page.close();
  }
  const agent = await (async () => { const page = await browser.newPage(); const value = await page.evaluate(() => navigator.userAgent); await page.close(); return value; })();
  await writeFile(resolve(output, `benchmark-${label}.json`), JSON.stringify({
    label, base, viewport: "1920x1080", deviceScaleFactor: 1, speed: 2, seconds, agent,
    headless: process.env.ECHELON_HEADED !== "1", results,
  }, null, 2) + "\n");
} finally { await browser.close(); }
