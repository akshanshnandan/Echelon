// Captures a playable 3D battle: the live single-player game (field-command quick battle) with
// the 3D renderer, driven with real mouse input — select, box-select, move and attack orders —
// at overhead, angled and near-ground camera angles. Records a video and screenshots.
//
//   ECHELON_BASE_URL=http://127.0.0.1:5182 ECHELON_CAPTURE_DIR=<dir> node scripts/capture-3d-battle.mjs [size] [quality]
//
// Set ECHELON_HEADED=1 to use the desktop GPU instead of headless software WebGL.
import { chromium } from "@playwright/test";
import { mkdir, rename } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5182";
const size = Number(process.argv[2] ?? 8);
const quality = process.argv[3] ?? "high";
const out = resolve(process.env.ECHELON_CAPTURE_DIR ?? "capture-3d");
const prefix = process.env.ECHELON_CAPTURE_PREFIX ?? `live3d-${size}v${size}`;
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1", args: ["--enable-gpu-rasterization", "--ignore-gpu-blocklist"] });
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1,
  recordVideo: process.env.ECHELON_NO_VIDEO ? undefined : { dir: out, size: { width: 1600, height: 900 } } });
const page = await context.newPage();
page.on("console", message => { if (message.type() === "error" || message.type() === "warning") console.log(`[page] ${message.text()}`); });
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
const units = () => page.evaluate(() => window.__echelon3d.frame.units.map(u => ({ id: u.id, side: u.side, kind: u.kind, x: u.x, y: u.y, alive: u.alive })));
const client = (x, y) => page.evaluate(([x, y]) => window.__echelon3d.toClient(x, y), [x, y]);
const camera = (pose, immediate = true) => page.evaluate(([pose, immediate]) => window.__echelon3d.setPose(pose, immediate), [pose, immediate]);
const preset = name => page.evaluate(name => window.__echelon3d.preset(name), name);

try {
  await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=3d-${quality}`);
  await page.locator(".field-battle").waitFor();
  await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await shot("01-deploy-angled", "3D deployment, angled command view");

  // Select the first blue regiment by clicking its figures.
  let all = await units();
  const blue = all.filter(u => u.side === "blue" && u.alive);
  const red = all.filter(u => u.side === "red" && u.alive);
  let p = await client(blue[0].x, blue[0].y);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(400);
  await shot("02-select-click", "Clicked regiment selected in 3D");

  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.waitForTimeout(600);

  // Box-select several blue regiments with a screen-space drag (any camera angle).
  const corners = await Promise.all(blue.slice(0, Math.min(blue.length, 4)).map(u => client(u.x, u.y)));
  const left = Math.min(...corners.map(c => c.x)) - 30, right = Math.max(...corners.map(c => c.x)) + 30;
  const top = Math.min(...corners.map(c => c.y)) - 30, bottom = Math.max(...corners.map(c => c.y)) + 30;
  await page.mouse.move(left, top);
  await page.mouse.down();
  await page.mouse.move((left + right) / 2, (top + bottom) / 2, { steps: 6 });
  await page.mouse.move(right, bottom, { steps: 6 });
  await shot("03-box-select-drag", "Screen-space drag box over regiments");
  await page.mouse.up();
  await page.waitForTimeout(300);

  // Right-click the ground ahead: a move order with the planned slots.
  const center = { x: (blue[0].x + red[0].x) / 2, y: blue[0].y };
  p = await client(center.x, center.y);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(p.x + 10, p.y + 60, { steps: 5 });
  await shot("04-order-facing-drag", "Right-drag move order with facing slots");
  await page.mouse.up({ button: "right" });
  await page.waitForTimeout(1500);
  await shot("05-advancing", "Selected regiments marching to the order");

  // Attack: select all blue with Ctrl+A-like box over everything, then right-click a red regiment.
  all = await units();
  const target = all.filter(u => u.side === "red" && u.alive).sort((a, b) => a.x - b.x)[0];
  p = await client(target.x, target.y);
  await page.mouse.click(p.x, p.y, { button: "right" });
  await page.waitForTimeout(400);
  await page.getByLabel("Battle speed").selectOption("2").catch(() => {});
  // Wait for real combat: effects only spawn from authoritative fire/melee events.
  await page.waitForFunction(() => { const e = window.__echelon3d?.stats().effects; return !!e && (e.smoke > 6 || e.sparks > 0); },
    null, { timeout: 180000, polling: 500 }).catch(() => console.log("[capture] no combat effects within 180 s"));
  await page.waitForTimeout(2500);
  await shot("06-engagement-angled", "Engagement: fire, smoke and casualties, angled");

  await preset("overhead");
  await page.waitForTimeout(1200);
  await shot("07-overhead", "Tactical overhead preset");

  // Frame the closest blue/red pair: the regiments actually in contact.
  all = await units();
  let pair = null;
  for (const b of all.filter(u => u.side === "blue" && u.alive)) for (const r of all.filter(u => u.side === "red" && u.alive)) {
    const d = Math.hypot(b.x - r.x, b.y - r.y);
    if (!pair || d < pair.d) pair = { b, r, d };
  }
  const mid = { x: (pair.b.x * 2 + pair.r.x) / 3, y: (pair.b.y * 2 + pair.r.y) / 3 };
  const facing = Math.atan2(pair.r.y - pair.b.y, pair.r.x - pair.b.x);
  await camera({ target: mid, distance: Math.max(12, pair.d * 1.4), pitch: 0.34, yaw: facing + Math.PI / 2 + 0.5 });
  await page.waitForTimeout(1600);
  await shot("08-close-angle", "Close angled view of the firing line");
  await camera({ target: { x: pair.b.x, y: pair.b.y }, distance: 6, pitch: 0.12, yaw: facing + Math.PI / 2 + 0.9 });
  await page.waitForTimeout(1600);
  await shot("09-ground-level", "Near-ground cinematic angle");

  await preset("reset");
  await page.waitForTimeout(6000);
  await shot("10-battle-wide", "Wide battle view later in the fight");
  console.log(JSON.stringify(await page.evaluate(() => window.__echelon3d.stats())));
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) {
    const path = await video.path();
    const target = resolve(out, `${prefix}.webm`);
    await rename(path, target).catch(() => {});
    console.log(`Video: ${target}`);
  }
}
