import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const servers = [
  { name: "vite-development", port: 4280, args: ["--host", "127.0.0.1", "--port", "4280", "--strictPort"] },
  { name: "optimized-local-preview", port: 4281, args: ["preview", "--outDir", "dist-local-preview", "--host", "127.0.0.1", "--port", "4281", "--strictPort"] },
];
const children = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async url => {
  for (let attempt = 0; attempt < 60; attempt++) {
    try { const response = await fetch(url); if (response.ok) return; } catch { /* starting */ }
    await sleep(250);
  }
  throw new Error(`Server did not start: ${url}`);
};
const number = (metrics, name) => metrics.find(metric => metric.name === name)?.value ?? 0;
let browser;
try {
  for (const server of servers) {
    children.push(spawn(process.execPath, ["node_modules/vite/bin/vite.js", ...server.args], { stdio: "ignore" }));
    await waitFor(`http://127.0.0.1:${server.port}/field-command.html`);
  }
  browser = await chromium.launch({ headless: false });
  const results = [];
  for (const server of servers) {
    for (const size of [4, 15]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      localStorage.setItem("field-briefing-dismissed", "true");
      const canvas = { ms: 0, calls: 0 };
      Object.defineProperty(window, "__canvasCost", { value: canvas });
      for (const method of ["drawImage", "fillRect", "fill", "stroke", "strokeText", "fillText"]) {
        const original = CanvasRenderingContext2D.prototype[method];
        CanvasRenderingContext2D.prototype[method] = function (...args) {
          const start = performance.now();
          try { return original.apply(this, args); }
          finally { canvas.ms += performance.now() - start; canvas.calls++; }
        };
      }
    });
    const navigationStart = Date.now();
    await page.goto(`http://127.0.0.1:${server.port}/field-command.html?v2preview=1${size === 4 ? "&quick=1" : "&army=custom"}`);
    if (size === 15) {
      await page.getByLabel("Battle size").selectOption("15");
      await page.getByRole("button", { name: "Quick Battle" }).first().click();
    }
    await page.getByRole("button", { name: "Begin Battle" }).click();
    const loadMs = Date.now() - navigationStart;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const before = (await cdp.send("Performance.getMetrics")).metrics;
    const frame = await page.evaluate(async () => {
      const deltas = [], longTasks = [];
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) longTasks.push(entry.duration);
      });
      observer.observe({ type: "longtask", buffered: false });
      let last = performance.now();
      const begin = last;
      await new Promise(resolve => {
        function next(now) {
          deltas.push(now - last); last = now;
          if (now - begin < 4000) requestAnimationFrame(next);
          else resolve();
        }
        requestAnimationFrame(next);
      });
      observer.disconnect();
      deltas.sort((a, b) => a - b);
      const cost = window.__canvasCost;
      return { durationMs: last - begin, frames: deltas.length,
        p95FrameMs: deltas[Math.floor(deltas.length * .95)], maxFrameMs: deltas.at(-1),
        longTasks: longTasks.length, maxLongTaskMs: Math.max(0, ...longTasks),
        canvasMs: cost.ms, canvasCalls: cost.calls };
    });
    const after = (await cdp.send("Performance.getMetrics")).metrics;
    const pause = page.getByRole("button", { name: "Pause", exact: true });
    const box = await pause.boundingBox();
    await page.evaluate(() => {
      window.__inputResponse = new Promise(resolve => {
        document.addEventListener("pointerdown", () => {
          const begin = performance.now();
          requestAnimationFrame(() => resolve(performance.now() - begin));
        }, { capture: true, once: true });
      });
    });
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const inputToFrameMs = await page.evaluate(() => window.__inputResponse);
    results.push({ server: server.name, size, loadMs, fps: +(frame.frames / frame.durationMs * 1000).toFixed(1),
      ...frame, inputToFrameMs,
      mainThreadBusyPct: +((number(after, "TaskDuration") - number(before, "TaskDuration")) /
        (frame.durationMs / 1000) * 100).toFixed(1),
      scriptMs: +((number(after, "ScriptDuration") - number(before, "ScriptDuration")) * 1000).toFixed(1),
      layoutMs: +((number(after, "LayoutDuration") - number(before, "LayoutDuration")) * 1000).toFixed(1),
    });
    await page.close();
    }
  }
  await writeFile("../docs/phase34b-browser-performance.json", JSON.stringify({ headed: true,
    viewport: "1440x900", measurement: "4 seconds of live battle at 1x, one pass per build and size", results }, null, 2));
  process.stdout.write(JSON.stringify(results, null, 2) + "\n");
} finally {
  await browser?.close();
  for (const child of children) child.kill();
}
