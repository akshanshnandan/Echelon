// Captures a single-player replay played back through the 3D renderer: plays a short live battle
// to its result, opens "Watch Replay" (the recorded frames and events, no simulation), then plays,
// seeks forwards and backwards, inspects and follows a regiment at several camera angles.
//
//   ECHELON_BASE_URL=http://127.0.0.1:5182 ECHELON_CAPTURE_DIR=<dir> node scripts/capture-3d-replay.mjs [size] [quality]
//
// Uses the desktop GPU (headed) unless ECHELON_HEADLESS=1. Dev server only (quick=1&size=N).
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5182";
const size = Number(process.argv[2] ?? 4);
const quality = process.argv[3] ?? "high";
const out = resolve(process.env.ECHELON_CAPTURE_DIR ?? "capture-3d");
const prefix = process.env.ECHELON_CAPTURE_PREFIX ?? `replay3d-${size}v${size}`;
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ headless: process.env.ECHELON_HEADLESS === "1", args: ["--enable-gpu-rasterization", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
page.on("console", message => { if (message.type() === "error") console.log(`[page] ${message.text()}`); });
page.on("pageerror", error => console.log(`[pageerror] ${error.message}`));
await page.addInitScript(() => {
  localStorage.setItem("field-briefing-dismissed", "true");
  localStorage.setItem("field-guidance-dismissed", "true");
  localStorage.setItem("echelon-interface-mode", "commander");
});
const shot = async (name, note) => {
  const path = resolve(out, `${prefix}-${name}.png`);
  await page.screenshot({ path });
  console.log(`Screenshot: ${path} | ${note}`);
};
const units = () => page.evaluate(() => window.__echelon3d.frame.units.map(u => ({ id: u.id, side: u.side, x: u.x, y: u.y, alive: u.alive })));
const client = (x, y) => page.evaluate(([x, y]) => window.__echelon3d.toClient(x, y), [x, y]);
const seek = fraction => page.evaluate(fraction => {
  const input = document.querySelector('input[aria-label="Replay position"]');
  const value = String(Math.round(+input.max * fraction));
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return +value;
}, fraction);
const closestPair = all => {
  let pair = null;
  for (const b of all.filter(u => u.side === "blue" && u.alive)) for (const r of all.filter(u => u.side === "red" && u.alive)) {
    const d = Math.hypot(b.x - r.x, b.y - r.y);
    if (!pair || d < pair.d) pair = { b, r, d };
  }
  return pair;
};

try {
  await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=3d-${quality}`);
  await page.locator(".field-battle").waitFor();
  await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 60000 });
  await page.getByRole("button", { name: "Begin Battle" }).click();
  const fastest = await page.getByLabel("Battle speed").evaluate(select => [...select.options].map(o => o.value).sort((a, b) => +b - +a)[0]);
  await page.getByLabel("Battle speed").selectOption(fastest);
  // Send every blue regiment at the nearest enemy so the battle reaches a result quickly.
  await page.getByRole("button", { name: "Select all" }).click().catch(() => {});
  const all = await units();
  const blue = all.filter(u => u.side === "blue");
  const target = all.filter(u => u.side === "red").sort((a, b) => Math.hypot(a.x - blue[0].x, a.y - blue[0].y) - Math.hypot(b.x - blue[0].x, b.y - blue[0].y))[0];
  const p = await client(target.x, target.y);
  await page.mouse.click(p.x, p.y, { button: "right" });
  const started = Date.now();
  await page.getByRole("button", { name: "Watch Replay" }).waitFor({ timeout: 480000 });
  console.log(`[capture] live battle reached its result in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  await page.getByRole("button", { name: "Watch Replay" }).click();
  await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await shot("01-replay-start", "Replay opened in 3D at the first frame");

  const end = await seek(0.45);
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForTimeout(2500);
  const pair = closestPair(await units());
  if (pair) {
    const mid = { x: (pair.b.x + pair.r.x) / 2, y: (pair.b.y + pair.r.y) / 2 };
    const facing = Math.atan2(pair.r.y - pair.b.y, pair.r.x - pair.b.x);
    await page.evaluate(pose => window.__echelon3d.setPose(pose, true), { target: mid, distance: Math.max(14, pair.d * 1.5), pitch: .36, yaw: facing + Math.PI / 2 + .5 });
    await page.waitForTimeout(1500);
    await shot("02-replay-midbattle", `Replay playing mid-battle (of ${end} ticks), angled`);
    // Inspect a regiment by clicking it (replays inspect rather than select), then follow it (F).
    const c = await client(pair.b.x, pair.b.y);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.press("f");
    await page.waitForTimeout(2500);
    await shot("03-replay-follow", "Inspected regiment followed during replay playback");
    await page.getByRole("button", { name: "Pause" }).click().catch(() => {});
  }
  await seek(0.12);
  await page.evaluate(() => window.__echelon3d.preset("reset"));
  await page.waitForTimeout(1500);
  await shot("04-replay-seek-back", "Seeked backwards: figures and effects rebuilt");
  console.log(JSON.stringify(await page.evaluate(() => window.__echelon3d.stats())));
} finally {
  await browser.close();
}
