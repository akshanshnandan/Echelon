// M8 performance validation: page-load timing, JavaScript heap and long tasks on the
// unified preview (the staging build), plus built bundle sizes. Presentation only:
// it opens pages and reads browser performance entries; it never changes battle rules.
//
//   ECHELON_BASE_URL=http://127.0.0.1:8791 node scripts/benchmark-m8.mjs
//
// Writes docs/phase40b/m8/performance.json.
import { chromium } from "@playwright/test";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:8791";
const output = resolve(import.meta.dirname, "../../docs/phase40b/m8");
await mkdir(output, { recursive: true });
const round = value => Math.round(value * 10) / 10;

async function bundle(dir) {
  const assets = join(resolve(import.meta.dirname, ".."), dir, "assets");
  const files = [];
  for (const name of await readdir(assets)) {
    if (!/\.(js|css)$/.test(name)) continue;
    const path = join(assets, name);
    files.push({ name, kB: round((await stat(path)).size / 1024), gzipKB: round(gzipSync(await readFile(path)).length / 1024) });
  }
  files.sort((a, b) => b.kB - a.kB);
  return { totalKB: round(files.reduce((sum, file) => sum + file.kB, 0)), totalGzipKB: round(files.reduce((sum, file) => sum + file.gzipKB, 0)), largest: files.slice(0, 6) };
}

const browser = await chromium.launch();
const pages = [];
const battles = [];
try {
  for (const [name, path, viewport] of [
    ["home", "/", { width: 1440, height: 900 }],
    ["home-mobile", "/", { width: 390, height: 844 }],
    ["battle-selection", "/field-command.html?v2preview=1", { width: 1440, height: 900 }],
    ["quick-battle", "/field-command.html?v2preview=1&quick=1", { width: 1440, height: 900 }],
    ["multiplayer", "/multiplayer.html", { width: 1440, height: 900 }],
    ["arena", "/experimental/battlefield/?arena=v2", { width: 1440, height: 900 }],
    ["research", "/?view=lab&tab=overview", { width: 1440, height: 900 }],
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
    await page.goto(base + path, { waitUntil: "load" });
    await page.waitForLoadState("networkidle");
    const timing = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const fcp = performance.getEntriesByName("first-contentful-paint")[0];
      const resources = performance.getEntriesByType("resource");
      return { domContentLoadedMs: nav.domContentLoadedEventEnd, loadMs: nav.loadEventEnd, firstContentfulPaintMs: fcp?.startTime ?? null,
        requests: resources.length, transferKB: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0) / 1024 };
    });
    pages.push({ name, path, viewport: `${viewport.width}x${viewport.height}`,
      domContentLoadedMs: round(timing.domContentLoadedMs), loadMs: round(timing.loadMs),
      firstContentfulPaintMs: timing.firstContentfulPaintMs === null ? null : round(timing.firstContentfulPaintMs),
      requests: timing.requests, transferKB: round(timing.transferKB) });
    await context.close();
  }

  // Heap and main-thread long tasks while a battle runs in real time at 2x.
  for (const size of [4, 25]) {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("field-briefing-dismissed", "true");
      window.__longTasks = [];
      new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__longTasks.push(entry.duration); })
        .observe({ type: "longtask", buffered: true });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}`);
    await page.getByRole("button", { name: "Begin Battle" }).click();
    await page.getByLabel("Battle speed").selectOption("2");
    await page.evaluate(() => { window.__longTasks = []; });
    await page.waitForTimeout(15_000);
    const metrics = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(metric => [metric.name, metric.value]));
    const longTasks = await page.evaluate(() => window.__longTasks);
    battles.push({ size, secondsObserved: 15, jsHeapUsedMB: round(metrics.JSHeapUsedSize / 1048576),
      jsHeapTotalMB: round(metrics.JSHeapTotalSize / 1048576), domNodes: metrics.Nodes,
      longTasks: longTasks.length, longestTaskMs: round(Math.max(0, ...longTasks)) });
    await context.close();
  }
} finally { await browser.close(); }

const result = {
  generatedAt: new Date().toISOString(), base,
  machine: "Owner's development laptop, headless Chromium (Playwright); local servers, no network latency",
  pages, battles,
  bundles: { production: await bundle("dist"), unifiedPreview: await bundle("dist-unified-preview") },
};
await writeFile(resolve(output, "performance.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
