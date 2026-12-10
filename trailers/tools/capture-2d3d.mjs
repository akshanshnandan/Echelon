// Same battle, same tick: captures one single-player replay twice, first through the 3D battlefield
// and then through the 2D tactical map, at identical replay positions. The two passes are then
// composed side by side. Capture only. The replay plays back recorded frames, nothing is simulated
// here, and nothing in the game is changed.
//
//   node trailers/tools/capture-2d3d.mjs --base=http://127.0.0.1:5184 --out=<dir> [--size=8] [--seconds=12]
//        [--fps=30] [--quality=high] [--source=<commit>] [--probe] [--headed]
//
// It needs a dev server (vite) of a build that has the 3D battlefield (feat/ws-a-3d-battlefield or later),
// because it uses the dev-only quick battle (?quick=1&size=N) and the automation handle that
// `?renderer=` exposes (window.__echelon3d).
//
// Determinism: the page runs on Playwright's fake clock. Each pass seeks to the same start tick, presses
// Play, then advances exactly 1000/fps ms per frame. The replay position therefore follows the same
// sequence in both passes. The script reads the replay slider (whole ticks) and the clock label for every
// frame of both passes and aborts if they differ.
//
// Blue's only input is the capture script's real mouse: Select all, then a right-click attack on the
// nearest enemy. Red is the game's built-in AI. Everything is written to <out>/manifest.json.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { firstMismatch, orbitPose, pickWindow } from "./sbs-lib.mjs";

const root = resolve(import.meta.dirname, "../..");
const { chromium } = await import(pathToFileURL(resolve(root, "web/node_modules/@playwright/test/index.mjs")).href);
const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const base = arg("base", "http://127.0.0.1:5184");
const out = resolve(arg("out", "capture-2d3d"));
const size = Number(arg("size", 8)), seconds = Number(arg("seconds", 12)), fps = Number(arg("fps", 30));
const quality = arg("quality", "high");
const probe = process.argv.includes("--probe"), headed = process.argv.includes("--headed");
const paneW = 960, paneH = 1080;
await mkdir(resolve(out, "2d"), { recursive: true });
await mkdir(resolve(out, "3d"), { recursive: true });
await mkdir(resolve(out, "sbs"), { recursive: true });

const browser = await chromium.launch({ headless: !headed,
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] });
// --source=<commit> records which build the dev server was serving (the script can't see it).
const manifest = { base, source: arg("source", "unknown"), size, seconds, fps, quality, startedAt: new Date().toISOString(), passes: {} };
try {
  const page = await browser.newPage({ viewport: { width: paneW, height: paneH }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") console.log(`[page] ${m.text()}`); });
  await page.addInitScript(() => {
    localStorage.setItem("field-briefing-dismissed", "true");
    localStorage.setItem("field-guidance-dismissed", "true");
    localStorage.setItem("echelon-interface-mode", "commander");
  });
  await page.clock.install();
  const url = `${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=3d-${quality}`;
  manifest.url = url;
  await page.goto(url);
  await page.locator(".field-battle").waitFor();
  await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 120000 });
  manifest.gpu = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
  });
  console.log("GPU:", manifest.gpu);

  // Live battle, played to its result in (natural) time: Begin, fastest speed, Select all, right-click attack.
  const units = () => page.evaluate(() => window.__echelon3d.frame.units.map(u => ({ id: u.id, side: u.side, x: u.x, y: u.y, alive: u.alive })));
  await page.getByRole("button", { name: "Begin Battle" }).click();
  const fastest = await page.getByLabel("Battle speed").evaluate(s => [...s.options].map(o => o.value).sort((a, b) => +b - +a)[0]);
  await page.getByLabel("Battle speed").selectOption(fastest);
  await page.getByRole("button", { name: "Select all" }).click().catch(() => {});
  const all = await units();
  const blue = all.filter(u => u.side === "blue");
  const target = all.filter(u => u.side === "red").sort((a, b) =>
    Math.hypot(a.x - blue[0].x, a.y - blue[0].y) - Math.hypot(b.x - blue[0].x, b.y - blue[0].y))[0];
  const p = await page.evaluate(([x, y]) => window.__echelon3d.toClient(x, y), [target.x, target.y]);
  await page.mouse.click(p.x, p.y, { button: "right" });
  manifest.input = { speed: fastest, selectAll: true, rightClickAttack: target.id };
  const started = Date.now();
  await page.getByRole("button", { name: "Watch Replay" }).waitFor({ timeout: 600000 });
  manifest.liveSeconds = Math.round((Date.now() - started) / 1000);
  manifest.result = await page.locator(".field-result, [role=dialog]").first().innerText().catch(() => "");
  console.log(`live battle finished in ${manifest.liveSeconds} s`);
  await page.getByRole("button", { name: "Watch Replay" }).click();
  await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  const slider = page.locator('input[aria-label="Replay position"]');
  const end = Number(await slider.getAttribute("max"));
  const seek = tick => page.evaluate(tick => {
    const input = document.querySelector('input[aria-label="Replay position"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, String(tick));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, tick);
  const settle = async () => { await page.clock.runFor(100); };

  // Pick the window: the replay position with the most blue regiments within contact range of a red one.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const contacts = [];
  for (let tick = 0; tick <= end; tick += Math.max(1, Math.round(end / 60))) {
    await seek(tick); await settle();
    const u = (await units()).filter(x => x.alive);
    const reds = u.filter(x => x.side === "red");
    const near = u.filter(b => b.side === "blue" && reds.some(r => Math.hypot(b.x - r.x, b.y - r.y) < 12));
    contacts.push({ tick, contacts: near.length, alive: u.length });
  }
  const { best, peak, span, t0 } = pickWindow(contacts, end, seconds);
  await seek(Math.min(end, t0 + 15)); await settle();
  const live = (await units()).filter(x => x.alive);
  const cx = live.reduce((s, x) => s + x.x, 0) / live.length, cy = live.reduce((s, x) => s + x.y, 0) / live.length;
  const spread = Math.max(...live.map(x => Math.hypot(x.x - cx, x.y - cy)));
  manifest.window = { end, t0, span, peak, contacts, centre: { x: cx, y: cy }, spread };
  console.log(`replay ${end} ticks, window ${t0}..${t0 + span}, peak contacts ${best} at ${peak.tick}`);

  const frames = probe ? 3 : Math.round(seconds * fps);
  const pose = i => orbitPose(i, frames, { x: cx, y: cy }, spread);
  const canvas = page.locator(".field-battle canvas").first();

  async function pass(mode) {
    await seek(t0);
    for (let k = 0; k < 6; k++) await settle();
    // The minimap overlays the canvas corner; hide it (the player's own Hide map button) so the panes stay clean.
    const hide = page.getByRole("button", { name: /hide map/i });
    if (await hide.isVisible().catch(() => false)) { await hide.click(); await settle(); }
    if (mode === "3d") await page.evaluate(p => window.__echelon3d.setPose(p, true), pose(0));
    await settle();
    // Pause the fake clock on the same phase (a whole 10 s boundary) in both passes before pressing Play,
    // so the replay timer and animation frames fall on identical sub-tick offsets in each pass.
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(Math.ceil(now / 10000) * 10000 + 10000);
    await page.getByRole("button", { name: "Play" }).click();
    const log = [];
    for (let i = 0; i < frames; i++) {
      if (mode === "3d") await page.evaluate(p => window.__echelon3d.setPose(p, true), pose(i));
      await page.clock.runFor(probe ? 1000 : 1000 / fps);
      const file = resolve(out, mode, `${String(i).padStart(5, "0")}.png`);
      await (probe ? page.screenshot({ path: resolve(out, mode, `page-${i}.png`) }) : Promise.resolve());
      await canvas.screenshot({ path: file });
      log.push({ i, tick: Number(await slider.inputValue()), clock: await page.locator(".field-clock").innerText() });
      if (i % 60 === 0) console.log(`${mode} frame ${i + 1}/${frames} tick ${log.at(-1).tick} ${log.at(-1).clock}`);
      if (errors.length) throw new Error(errors.join("\n"));
    }
    await page.getByRole("button", { name: "Pause" }).click().catch(() => {});
    return log;
  }

  manifest.passes["3d"] = await pass("3d");
  // Switch the in-game Graphics setting to the 2D tactical map (the same select a player uses).
  await page.evaluate(() => {
    const select = document.querySelector('select[aria-label="Graphics"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, "2d");
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  for (let k = 0; k < 10; k++) await settle();
  if (await page.evaluate(() => !!window.__echelon3d)) throw new Error("3D view still active after switching to 2D");
  manifest.passes["2d"] = await pass("2d");
  const a = manifest.passes["3d"], b = manifest.passes["2d"];
  const mismatch = firstMismatch(a, b);
  if (mismatch >= 0) throw new Error(`pass mismatch at frame ${mismatch}: ${JSON.stringify(a[mismatch])} vs ${JSON.stringify(b[mismatch])}`);
  manifest.sameTicks = true;
  manifest.ticks = [a[0].tick, a.at(-1).tick];
  console.log(`passes match: ticks ${a[0].tick}..${a.at(-1).tick}`);
} finally {
  manifest.finishedAt = new Date().toISOString();
  await writeFile(resolve(out, "manifest.json"), JSON.stringify(manifest, null, 1));
  await browser.close();
}
