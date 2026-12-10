// Fixed-pose stills of the 3D battlefield during deployment (static and deterministic for a given
// scenario), for before/after comparisons of terrain, lighting and soldier changes.
//
//   ECHELON_BASE_URL=http://127.0.0.1:5182 ECHELON_CAPTURE_DIR=<dir> ECHELON_CAPTURE_PREFIX=<prefix> \
//     node scripts/look-3d.mjs [size] [quality]
//
// Uses the desktop GPU (headed) unless ECHELON_HEADLESS=1.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5182";
const size = Number(process.argv[2] ?? 8);
const quality = process.argv[3] ?? "high";
const out = resolve(process.env.ECHELON_CAPTURE_DIR ?? "capture-3d");
const prefix = process.env.ECHELON_CAPTURE_PREFIX ?? `look-${size}v${size}`;
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ headless: process.env.ECHELON_HEADLESS === "1", args: ["--enable-gpu-rasterization", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
page.on("console", message => { if (message.type() === "error") console.log(`[page] ${message.text()}`); });
await page.addInitScript(() => {
  localStorage.setItem("field-briefing-dismissed", "true");
  localStorage.setItem("field-guidance-dismissed", "true");
  localStorage.setItem("echelon-interface-mode", "commander");
});
try {
  await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=3d-${quality}`);
  await page.locator(".field-battle").waitFor();
  await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const view = window.__echelon3d, frame = view.frame;
    const blue = frame.units.filter(u => u.side === "blue" && u.alive);
    return { blue: blue.map(u => ({ x: u.x, y: u.y, kind: u.kind })) };
  });
  // Field dimensions per battle size (gameplay/field.ts `dimensions`).
  const dims = { 4: [108, 64], 8: [128, 83], 15: [152, 106], 25: [190, 130] }[size] ?? [128, 83];
  const [w, h] = dims;
  const unit = info.blue.find(u => u.kind === "infantry" || u.kind === "line") ?? info.blue[0];
  const cav = info.blue.find(u => /cav/.test(u.kind)) ?? unit;
  const gun = info.blue.find(u => u.kind === "field" || u.kind === "siege") ?? unit;
  const poses = [
    ["01-wide", "Default opening army view", null],
    ["02-edge", "Field boundary blending into surround", { target: { x: w * .08, y: h * .5 }, distance: Math.max(w, h) * .45, pitch: .32, yaw: Math.PI * .85 }],
    ["03-angled", "Angled regiment view", { target: { x: unit.x + 4, y: unit.y }, distance: 26, pitch: .42, yaw: Math.PI * .75 }],
    ["04-close", "Close regiment view", { target: { x: unit.x, y: unit.y }, distance: 11, pitch: .3, yaw: Math.PI * .8 }],
    ["05-ground", "Near-ground view", { target: { x: cav.x, y: cav.y }, distance: 6, pitch: .12, yaw: Math.PI * .9 }],
    ["06-road", "Road close-up", { target: { x: w * .5, y: h * .5 }, distance: 18, pitch: .5, yaw: Math.PI * .6 }],
    ["07-field-angled", "Field interior at angled range", { target: { x: w * .5, y: h * .5 }, distance: Math.max(w, h) * .55, pitch: .36, yaw: Math.PI * .8 }],
    ["08-guns-mid", "Battery at mid zoom", { target: { x: gun.x, y: gun.y }, distance: 16, pitch: .38, yaw: Math.PI * .7 }],
    ["09-guns-default", "Battery at default angled zoom", { target: { x: gun.x, y: gun.y }, distance: 40, pitch: .5, yaw: Math.PI * .75 }],
    ["10-guns-close", "Gun carriage and wheels close up", { target: { x: gun.x, y: gun.y }, distance: 5, pitch: .22, yaw: Math.PI * .7 }],
  ];
  for (const [name, note, pose] of poses) {
    if (pose) await page.evaluate(pose => window.__echelon3d.setPose(pose, true), pose);
    else await page.evaluate(() => window.__echelon3d.preset("reset"));
    await page.waitForTimeout(1200);
    const path = resolve(out, `${prefix}-${name}.png`);
    await page.screenshot({ path });
    console.log(`Screenshot: ${path} | ${note}`);
  }
} finally {
  await browser.close();
}
