// Soldier readability at the default camera (M-A4): stills of the live single-player 3D battle at
// the default framing (what a player sees on load and after View > Reset), in deployment and once
// the lines are in contact, plus a native-resolution crop around the player's army for inspection.
//
//   ECHELON_BASE_URL=http://127.0.0.1:5182 ECHELON_CAPTURE_DIR=<dir> ECHELON_CAPTURE_PREFIX=<prefix> \
//     node scripts/look-readability.mjs [size] [quality]
//
// ECHELON_VIEWPORTS (default 1920x1080,1280x720). Headed (desktop GPU) unless ECHELON_HEADLESS=1.
// Logs pixels per field unit at the army centroid and the camera distance as a share of the fit.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5182";
const size = Number(process.argv[2] ?? 8);
const quality = process.argv[3] ?? "high";
const out = resolve(process.env.ECHELON_CAPTURE_DIR ?? "capture-3d");
const prefix = process.env.ECHELON_CAPTURE_PREFIX ?? `read-${size}v${size}-${quality}`;
const viewports = (process.env.ECHELON_VIEWPORTS ?? "1920x1080,1280x720")
  .split(",").map(entry => { const [width, height] = entry.split("x").map(Number); return { width, height }; });
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ headless: process.env.ECHELON_HEADLESS === "1", args: ["--enable-gpu-rasterization", "--ignore-gpu-blocklist"] });
const metrics = [];
try {
  for (const viewport of viewports) {
    const label = `${viewport.width}x${viewport.height}`;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < viewport.height });
    const page = await context.newPage();
    page.on("console", message => { if (message.type() === "error") console.log(`[page ${label}] ${message.text()}`); });
    await page.addInitScript(() => {
      localStorage.setItem("field-briefing-dismissed", "true");
      localStorage.setItem("field-guidance-dismissed", "true");
      localStorage.setItem("echelon-interface-mode", "commander");
    });
    await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=3d-${quality}`, { timeout: 90000 });
    await page.locator(".field-battle").waitFor({ timeout: 60000 });
    await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 60000 });
    await page.waitForTimeout(2500);
    const canvas = page.locator(".field-battle canvas[tabindex]").first();
    const probe = phase => page.evaluate(phase => {
      const view = window.__echelon3d, units = view.frame.units.filter(u => u.side === "blue" && u.alive);
      const c = { x: units.reduce((s, u) => s + u.x, 0) / units.length, y: units.reduce((s, u) => s + u.y, 0) / units.length };
      const p = view.toClient(c.x, c.y);
      return { phase, distance: +view.rig.pose.distance.toFixed(1), fitShare: +(view.rig.pose.distance / view.rig.fit()).toFixed(2),
        pitch: +view.rig.pose.pitch.toFixed(2), pxPerUnit: +view.pixelsPerUnit(c.x, c.y).toFixed(1), centroid: { x: Math.round(p.x), y: Math.round(p.y) },
        figures: view.stats().army.figures };
    }, phase);
    const shoot = async (phase, note) => {
      const info = await probe(phase);
      metrics.push({ viewport: label, ...info });
      let path = resolve(out, `${prefix}-${label}-${phase}.png`);
      await page.screenshot({ path });
      console.log(`Screenshot: ${path} | ${label} ${note}`);
      const w = Math.round(viewport.width / 3), h = Math.round(viewport.height / 3);
      const x = Math.max(0, Math.min(viewport.width - w, info.centroid.x - w / 2)), y = Math.max(0, Math.min(viewport.height - h, info.centroid.y - h / 2));
      path = resolve(out, `${prefix}-${label}-${phase}-crop.png`);
      await page.screenshot({ path, clip: { x, y, width: w, height: h } });
      console.log(`Screenshot: ${path} | ${label} ${note}, crop at native size`);
      console.log(JSON.stringify(info));
    };
    await shoot("deploy", "default view in deployment");

    // Begin, select the whole army, attack the nearest enemy regiment with a right-click.
    await page.getByRole("button", { name: "Begin Battle" }).click().catch(() => {});
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Select all" }).click().catch(() => {});
    await canvas.focus().catch(() => {});
    const units = await page.evaluate(() => window.__echelon3d.frame.units.map(u => ({ side: u.side, x: u.x, y: u.y, alive: u.alive })));
    const blue = units.filter(u => u.side === "blue" && u.alive), red = units.filter(u => u.side === "red" && u.alive);
    const c = { x: blue.reduce((s, u) => s + u.x, 0) / blue.length, y: blue.reduce((s, u) => s + u.y, 0) / blue.length };
    const target = red.slice().sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    // The opening view may leave the enemy off screen: fit the field for the order, then return.
    await page.evaluate(() => window.__echelon3d.preset("fit"));
    await page.waitForTimeout(1600);
    const p = await page.evaluate(([x, y]) => window.__echelon3d.toClient(x, y), [target.x, target.y]);
    await page.mouse.click(p.x, p.y, { button: "right" });
    await page.evaluate(() => window.__echelon3d.preset("reset"));
    await page.getByLabel("Battle speed").selectOption("4", { timeout: 3000 }).catch(() => {});
    await canvas.focus().catch(() => {});
    for (let i = 0; i < 120; i++) {
      const gap = await page.evaluate(() => {
        const all = window.__echelon3d?.frame?.units;
        if (!all) return -1;
        let best = Infinity;
        for (const b of all) if (b.side === "blue" && b.alive) for (const r of all) if (r.side === "red" && r.alive) best = Math.min(best, Math.hypot(b.x - r.x, b.y - r.y));
        return best;
      }).catch(() => Infinity);
      if (gap < 0) throw new Error("3D view gone before contact (battle ended?)");
      if (gap < 8) break;
      await page.waitForTimeout(500);
    }
    await page.getByLabel("Battle speed").selectOption("1", { timeout: 3000 }).catch(() => {});
    // View > Reset: the default framing recomputed around the army where it now stands.
    await page.evaluate(() => window.__echelon3d.preset("reset"));
    await page.waitForTimeout(2200);
    await shoot("contact", "View Reset with the lines in contact");
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(resolve(out, `${prefix}-metrics.json`), JSON.stringify({ size, quality, metrics }, null, 2));
