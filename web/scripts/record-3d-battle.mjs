// Records a short gameplay clip of the live single-player 3D battle, driven entirely by real
// input: mouse-wheel zoom, middle-drag pan, Alt+middle-drag orbit, Q/E/Z/X camera keys, click and
// box selection, right-drag move orders and a right-click attack. No camera API calls: every view
// change is what a player would do. It logs elapsed seconds since recording started for each
// phase so the clip can be trimmed to the combat window afterwards.
//
//   ECHELON_BASE_URL=http://127.0.0.1:5182 ECHELON_CAPTURE_DIR=<dir> node scripts/record-3d-battle.mjs [size] [quality]
//
// Set ECHELON_HEADED=1 to use the desktop GPU. `size` needs the dev server (quick=1&size=N).
// ECHELON_GENERAL=1 replaces the Q/E orbit hold with a General's eye tour (click-select + G key)
// of the guns, the cavalry and the line, then pulls back.
import { chromium } from "@playwright/test";
import { mkdir, rename } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5182";
const size = Number(process.argv[2] ?? 8);
const quality = process.argv[3] ?? "high";
const out = resolve(process.env.ECHELON_CAPTURE_DIR ?? "capture-3d");
const prefix = process.env.ECHELON_CAPTURE_PREFIX ?? `rec3d-${size}v${size}`;
const holdSeconds = Number(process.env.ECHELON_HOLD ?? 30);
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1", args: ["--enable-gpu-rasterization", "--ignore-gpu-blocklist"] });
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1,
  recordVideo: { dir: out, size: { width: 1280, height: 720 } } });
const page = await context.newPage();
const t0 = Date.now();
const mark = async label => {
  // Camera pose read-only from the view, so a trimmed clip can be matched to what the player did.
  const pose = await page.evaluate(() => { const r = window.__echelon3d?.rig; if (!r) return "";
    const p = r.pose; return `target(${p.target.x.toFixed(1)},${p.target.y.toFixed(1)}) d${p.distance.toFixed(1)} yaw${p.yaw.toFixed(2)} pitch${p.pitch.toFixed(2)}`; }).catch(() => "");
  console.log(`[t=${((Date.now() - t0) / 1000).toFixed(1)}s] ${label} ${pose}`);
};
page.on("console", message => { if (message.type() === "error") console.log(`[page] ${message.text()}`); });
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
// Read-only probes: where things are, so the scripted player knows where to click.
const units = () => page.evaluate(() => window.__echelon3d.frame.units.map(u => ({ id: u.id, side: u.side, kind: u.kind, x: u.x, y: u.y, alive: u.alive })));
const client = (x, y) => page.evaluate(([x, y]) => window.__echelon3d.toClient(x, y), [x, y]);
const effects = () => page.evaluate(() => window.__echelon3d.stats().effects);
const wheel = async (x, y, ticks, delay = 90) => {
  await page.mouse.move(x, y);
  for (let i = 0; i < Math.abs(ticks); i++) { await page.mouse.wheel(0, ticks > 0 ? -100 : 100); /* positive ticks zoom in (wheel up) */ await page.waitForTimeout(delay); }
};
const hold = async (key, ms) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); };
const middleDrag = async (from, to, steps = 24, modifier) => {
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up({ button: "middle" });
  if (modifier) await page.keyboard.up(modifier);
};
const centroid = list => ({ x: list.reduce((s, u) => s + u.x, 0) / list.length, y: list.reduce((s, u) => s + u.y, 0) / list.length });
const closestPair = async () => {
  const all = await units();
  let pair = null;
  for (const b of all.filter(u => u.side === "blue" && u.alive)) for (const r of all.filter(u => u.side === "red" && u.alive)) {
    const d = Math.hypot(b.x - r.x, b.y - r.y);
    if (!pair || d < pair.d) pair = { b, r, d };
  }
  return pair;
};
// The canvas centre in page coordinates (below the header, above the command bar).
const centre = async () => page.locator(".field-battle canvas[tabindex]").first().evaluate(c => {
  const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
/** Middle-drag the contact between the closest blue and red regiments to the screen centre. */
const centreOnContact = async () => {
  const pair = await closestPair();
  if (!pair) return;
  const p = await client((pair.b.x + pair.r.x) / 2, (pair.b.y + pair.r.y) / 2);
  if (!p.visible) return;
  await middleDrag(p, await centre(), 24);
};

try {
  await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=3d-${quality}`);
  await page.locator(".field-battle").waitFor();
  await page.waitForFunction(() => !!window.__echelon3d?.frame, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await mark("battle loaded");
  // Camera keys are ignored while a <select> has focus, so return focus to the battlefield.
  const canvas = page.locator(".field-battle canvas[tabindex]").first();
  const speed = async value => {
    const select = page.getByLabel("Battle speed");
    const options = await select.locator("option").evaluateAll(list => list.map(o => o.value));
    const pick = options.includes(value) ? value : options.includes("2") ? "2" : options[0];
    await select.selectOption(pick, { timeout: 3000 }).catch(() => {});
    await canvas.focus().catch(() => {});
    return pick;
  };
  await canvas.focus().catch(() => {});

  // Zoom toward our own line with the wheel, then lower the camera with the tilt key.
  let all = await units();
  const blue = all.filter(u => u.side === "blue" && u.alive);
  let p = await client(centroid(blue).x, centroid(blue).y);
  await wheel(p.x, p.y, 5);
  await hold("z", 250);
  await mark("zoomed to the blue line");

  // Click-select a regiment, then box-select the front of the line.
  p = await client(blue[0].x, blue[0].y);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(500);
  await shot("01-select", "Clicked regiment selected, real input");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.waitForTimeout(500);
  const corners = await Promise.all(blue.slice(0, Math.min(blue.length, 4)).map(u => client(u.x, u.y)));
  const box = { left: Math.min(...corners.map(c => c.x)) - 30, right: Math.max(...corners.map(c => c.x)) + 30,
    top: Math.min(...corners.map(c => c.y)) - 30, bottom: Math.max(...corners.map(c => c.y)) + 30 };
  await page.mouse.move(box.left, box.top);
  await page.mouse.down();
  await page.mouse.move(box.right, box.bottom, { steps: 12 });
  await shot("02-box-select", "Box-selecting the front regiments");
  await page.mouse.up();
  await page.waitForTimeout(300);
  await mark("box selected");

  // Right-click the nearest enemy regiment: an attack order for the selection. Pull back with the
  // wheel first until the target is on screen (the close selection view may not show it).
  all = await units();
  const red = all.filter(u => u.side === "red" && u.alive);
  const front = centroid(blue.slice(0, 4));
  const target = red.slice().sort((a, b) => Math.hypot(a.x - front.x, a.y - front.y) - Math.hypot(b.x - front.x, b.y - front.y))[0];
  const view = await page.locator(".field-battle canvas[tabindex]").first().evaluate(c => { const r = c.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  for (let i = 0; i < 8; i++) {
    p = await client(target.x, target.y);
    if (p.visible && p.x > view.l + 40 && p.x < view.r - 40 && p.y > view.t + 40 && p.y < view.b - 60) break;
    await wheel((view.l + view.r) / 2, (view.t + view.b) / 2, -2, 120);
    await page.waitForTimeout(500);
  }
  await page.mouse.click(p.x, p.y, { button: "right" });
  await page.waitForTimeout(600);
  await shot("03-attack-order", "Right-click attack order on enemy regiment");
  await mark("attack ordered");
  await mark(`speed ${await speed("4")}`);

  // Follow the advance: pan with middle-drag towards the enemy while the line marches.
  const mid = await client((front.x + target.x) / 2, (front.y + target.y) / 2);
  await middleDrag(mid, await centre(), 30);
  await mark("panned to the advance");

  // Wait for real combat (effects only spawn from authoritative fire/melee events) with the lines
  // close enough that the close-up shows both sides, not a long-range cannonade.
  await page.waitForFunction(() => { const e = window.__echelon3d?.stats().effects; return !!e && (e.smoke > 6 || e.sparks > 0); },
    null, { timeout: 240000, polling: 400 }).catch(() => console.log("[record] no combat effects within 240 s"));
  if (!(await page.evaluate(() => !!window.__echelon3d))) throw new Error("the 3D view is gone (battle over?) before combat");
  for (let i = 0; i < 60; i++) { const pair = await closestPair(); if (!pair || pair.d < 9) break; await page.waitForTimeout(500); }
  await mark(`combat started (speed ${await speed("1")})`);

  // General's eye tour (ECHELON_GENERAL=1): click-select a regiment, press G, ride along. Among
  // matching regiments it takes the one nearest the enemy, where the fighting is.
  const general = async (pick, name, note) => {
    const all = await units();
    const reds = all.filter(r => r.side === "red" && r.alive);
    const gap = u => Math.min(...reds.map(r => Math.hypot(r.x - u.x, r.y - u.y)), 1e9);
    const u = all.filter(u => u.side === "blue" && u.alive && pick(u)).sort((a, b) => gap(a) - gap(b))[0];
    if (!u) { console.log(`[record] no regiment for ${name}`); return; }
    const c = await centre();
    let p = await client(u.x, u.y);
    for (let i = 0; i < 6 && !(p.visible && p.y < c.y * 1.5); i++) { await wheel(c.x, c.y, -3, 110); await page.waitForTimeout(300); p = await client(u.x, u.y); }
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(300);
    // A click on a small, moving regiment can miss (nothing, the old regiment or the old group stays
    // selected); then pick it from its roster card instead, which is the same player selection path.
    const card = page.getByText(new RegExp(`^${u.id + 1}\\. `)).first();
    const label = ((await card.textContent().catch(() => "")) ?? "").replace(/^\d+\.\s*/, "").trim();
    const inspected = ((await page.locator(".regiment-inspection strong").first().textContent().catch(() => "")) ?? "").trim();
    if (!label || inspected !== label || await page.getByText(/formations selected/).isVisible().catch(() => false)) {
      if (await card.isVisible().catch(() => false)) { await card.click(); console.log(`[record] ${name}: selected from the roster card`); }
      await page.waitForTimeout(300);
      await canvas.focus().catch(() => {});
    }
    await page.keyboard.press("g");
    await mark(`clip: General's eye on ${u.kind} ${u.id}`);
    await page.waitForTimeout(3500);
    await shot(name, note);
    await page.waitForTimeout(3500);
  };
  // (The guns are visited after the close-up; when they have already been silenced, the tour skips them.)

  // Close in on the regiments in contact: centre, wheel-zoom at the centre, lower a little, orbit.
  await centreOnContact();
  await mark("clip: centred on the contact");
  const c = await centre();
  // Wheel in until the camera is close enough to read the firing line (pose read only to stop).
  for (let i = 0; i < 20; i++) {
    if (await page.evaluate(() => window.__echelon3d.rig.goal.distance) < 11) break;
    await wheel(c.x, c.y, 1, 160);
  }
  await hold("z", 250);
  await page.waitForTimeout(400);
  await centreOnContact();
  const fps = await page.evaluate(() => new Promise(done => { let n = 0; const t = performance.now();
    const step = () => { n++; if (performance.now() - t < 1000) requestAnimationFrame(step); else done(n); }; requestAnimationFrame(step); }));
  await mark(`clip: zoomed in and lowered (${fps} fps while recording)`);
  await shot("04-close", "Wheel-zoomed onto the firing line");
  await middleDrag({ x: c.x - 80, y: c.y }, { x: c.x + 80, y: c.y }, 50, "Alt");
  await mark("clip: orbited with Alt+middle-drag");
  if (process.env.ECHELON_GENERAL === "1") {
    await page.waitForTimeout(5000);
    await shot("05-volley", "Firing line close-up mid-fight");
    await general(u => u.kind === "field", "06-general-guns", "General's eye: gun crew, recoil, wheels");
    await general(u => u.kind === "heavy" || u.kind === "light", "07-general-cavalry", "General's eye riding with the cavalry");
    await general(u => u.kind === "line" || u.kind === "elite", "08-general-line", "General's eye behind the line");
    await wheel(c.x, c.y, -6, 150);
    await hold("x", 300);
    await page.waitForTimeout(1500);
    await shot("09-pulled-back", "Pulled back: field interior and battle");
    await mark("clip: pulled back");
    await page.waitForTimeout(3000);
  }
  const end = Date.now() + (process.env.ECHELON_GENERAL === "1" ? 0 : holdSeconds * 1000);
  let n = 0;
  while (Date.now() < end) {
    // Q/E turn at 1.6 rad/s: short taps orbit about 30 degrees each way.
    await hold(n % 4 < 2 ? "e" : "q", 330);
    await page.waitForTimeout(1900);
    n++;
    if (n % 3 === 0) await centreOnContact();
    if (n === 4) { await shot("05-orbit", "Orbiting the firing line with Q/E keys"); await mark("clip: orbit"); }
    if (n === 7) { await hold("z", 200); await mark("clip: lower"); }
    if (n === 9) { await wheel(c.x, c.y, -5, 200); await page.waitForTimeout(500); await shot("06-pulled-back", "Pulled back with the wheel mid-fight"); await mark("clip: pulled back"); }
  }
  await mark("clip: end of hold");
  console.log(JSON.stringify({ stats: await page.evaluate(() => window.__echelon3d.stats()), effects: await effects() }));
} finally {
  const video = page.video();
  await page.waitForTimeout(1500);
  await context.close();
  await browser.close();
  const path = await video.path();
  const target = resolve(out, `${prefix}.webm`);
  await rename(path, target).catch(() => {});
  console.log(`Video: ${target}`);
}
