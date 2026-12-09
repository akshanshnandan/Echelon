// 3D battlefield benchmark: live single-player quick battles (field-command) rendered with the 3D
// renderer at 4v4, 8v8, 15v15 and 25v25, 1920x1080, 2x speed, for each requested quality preset.
// Reports actual actor counts, FPS, frame times, render CPU per frame (time inside the view's
// render call), main-thread CPU utilisation (CDP TaskDuration), JS heap, load time and input
// latency (pointer-up on a regiment until the 3D frame showing the new selection was submitted).
//
//   ECHELON_BASE_URL=http://127.0.0.1:5182 node scripts/benchmark-3d.mjs [label] [qualities]
//
// qualities: comma list of low,medium,high (default all). ECHELON_HEADED=1 uses the desktop GPU;
// headless Chromium renders WebGL in software (SwiftShader) and is far slower than real hardware.
// Writes docs/workstreams/a-3d-benchmark-<label>.json.
import { chromium } from "@playwright/test";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5182";
const label = process.argv[2] ?? "current";
const qualities = (process.argv[3] ?? "low,medium,high").split(",");
const sizes = (process.env.ECHELON_BENCH_SIZES ?? "4,8,15,25").split(",").map(Number);
const seconds = Number(process.env.ECHELON_BENCH_SECONDS ?? 8);
const headless = process.env.ECHELON_HEADED !== "1";
const output = resolve(import.meta.dirname, "../../docs/workstreams");
await mkdir(output, { recursive: true });

const quantile = (values, q) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};
const round = value => Math.round(value * 100) / 100;

// Bundle sizes from a production build, when one exists (npm run build).
const bundle = await (async () => {
  try {
    const dir = resolve(import.meta.dirname, "../dist/assets");
    const files = await readdir(dir);
    const sizeOf = async prefix => {
      const name = files.find(file => file.startsWith(prefix) && file.endsWith(".js"));
      return name ? { file: name, kB: round((await stat(resolve(dir, name))).size / 1024) } : null;
    };
    return { battlefield3d: await sizeOf("battlefield3d-"), fieldCommand: await sizeOf("fieldCommand-"), index: await sizeOf("index-") };
  } catch { return null; }
})();

const browser = await chromium.launch({ headless, args: ["--enable-gpu-rasterization", "--ignore-gpu-blocklist", "--enable-precise-memory-info"] });
const results = [];
let gpu = "";
try {
  for (const quality of qualities) for (const size of sizes) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    await page.addInitScript(() => {
      localStorage.setItem("field-briefing-dismissed", "true");
      localStorage.setItem("field-guidance-dismissed", "true");
      localStorage.setItem("echelon-interface-mode", "commander");
    });
    await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=3d-${quality}`);
    await page.locator(".field-battle").waitFor();
    await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 120000, polling: 50 });
    const loadMs = await page.evaluate(() => performance.now());
    if (!gpu) gpu = await page.evaluate(() => {
      const gl = window.__echelon3d.renderer.getContext();
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });

    // Input latency on the deployment screen: alternately click two friendly regiments and time
    // pointer-up until the end of the render call whose overlay carries the new selection.
    await page.evaluate(() => {
      const view = window.__echelon3d;
      const probe = window.__echelonLatency = { down: 0, want: -1, samples: [] };
      window.addEventListener("pointerup", () => { probe.down = performance.now(); }, true);
      const original = view.render.bind(view);
      view.render = (frame, tick, recent, overlay, cam) => {
        const result = original(frame, tick, recent, overlay, cam);
        if (probe.want >= 0 && overlay.selected?.length === 1 && overlay.selected[0] === probe.want) {
          probe.samples.push(performance.now() - probe.down);
          probe.want = -1;
        }
        return result;
      };
    });
    const blue = await page.evaluate(() => window.__echelon3d.frame.units.filter(u => u.side === "blue" && u.alive).map(u => ({ id: u.id, x: u.x, y: u.y })));
    for (let i = 0; i < 6 && blue.length > 1; i++) {
      const unit = blue[i % 2];
      const point = await page.evaluate(([x, y]) => window.__echelon3d.toClient(x, y), [unit.x, unit.y]);
      await page.evaluate(id => { window.__echelonLatency.want = id; }, unit.id);
      await page.mouse.click(point.x, point.y);
      await page.waitForFunction(() => window.__echelonLatency.want < 0, null, { timeout: 5000, polling: 20 }).catch(() => {});
      await page.waitForTimeout(150);
    }
    const latency = await page.evaluate(() => window.__echelonLatency.samples);

    await page.getByRole("button", { name: "Begin Battle" }).click();
    await page.getByLabel("Battle speed").selectOption("2");
    await page.waitForTimeout(2500);
    const before = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
    const sample = await page.evaluate(async duration => {
      const paints = [];
      window.__echelonPaintTimes = paints;
      const frames = [];
      let last = performance.now();
      const start = last;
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
      const memory = performance.memory ? { usedMB: performance.memory.usedJSHeapSize / 1048576, totalMB: performance.memory.totalJSHeapSize / 1048576 } : null;
      return { paints, frames: frames.slice(1), wall: performance.now() - start, memory, stats: window.__echelon3d?.stats() };
    }, seconds * 1000);
    const after = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
    const army = sample.stats?.army ?? {};
    const result = {
      quality, size,
      actors: { regiments: army.regiments, figures: army.figures, horses: army.horses, guns: army.guns, corpses: army.corpses },
      drawCalls: sample.stats?.drawCalls, triangles: sample.stats?.triangles,
      fps: round(sample.frames.length / (sample.wall / 1000)),
      frameMedianMs: round(quantile(sample.frames, 0.5)),
      frameP95Ms: round(quantile(sample.frames, 0.95)),
      renderCpuMedianMs: round(quantile(sample.paints, 0.5)),
      renderCpuP95Ms: round(quantile(sample.paints, 0.95)),
      mainThreadCpuPct: round(100 * (after.TaskDuration - before.TaskDuration) / (sample.wall / 1000)),
      scriptCpuPct: round(100 * (after.ScriptDuration - before.ScriptDuration) / (sample.wall / 1000)),
      jsHeapMB: sample.memory ? round(sample.memory.usedMB) : null,
      loadMs: Math.round(loadMs), sceneBuildMs: sample.stats?.buildMs,
      inputLatencyMedianMs: round(quantile(latency, 0.5)), inputLatencyMaxMs: round(Math.max(0, ...latency)), latencySamples: latency.length,
      effects: sample.stats?.effects,
    };
    results.push(result);
    console.log(`3d-${quality} ${size}v${size}: ${army.figures} figures/${army.horses} horses/${army.guns} guns, ` +
      `${result.fps} fps, frame p50 ${result.frameMedianMs} / p95 ${result.frameP95Ms} ms, render CPU p50 ${result.renderCpuMedianMs} ms, ` +
      `main thread ${result.mainThreadCpuPct}%, heap ${result.jsHeapMB} MB, load ${result.loadMs} ms, input ${result.inputLatencyMedianMs} ms, ` +
      `${result.drawCalls} draws`);
    await page.close();
  }
  const agent = await (async () => { const page = await browser.newPage(); const value = await page.evaluate(() => navigator.userAgent); await page.close(); return value; })();
  await writeFile(resolve(output, `a-3d-benchmark-${label}.json`), JSON.stringify({
    label, base, viewport: "1920x1080", deviceScaleFactor: 1, speed: 2, seconds, agent, gpu, headless,
    note: headless ? "Headless Chromium: WebGL is software-rendered; numbers are a lower bound, not desktop GPU performance." : "Headed Chromium on the desktop GPU.",
    bundle, results,
  }, null, 2) + "\n");
} finally { await browser.close(); }
