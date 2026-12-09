// M8 visual review: captures every player-facing surface of the unified preview at the five
// review viewports and records layout measurements (horizontal overflow, scrolling panels,
// page errors) next to the screenshots. It only reads the running site; it changes nothing.
//
//   ECHELON_BASE_URL=http://127.0.0.1:8791 node scripts/capture-m8-review.mjs [viewport-name ...]
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:8791";
const output = resolve(import.meta.dirname, `../../docs/phase40b/${process.env.ECHELON_CAPTURE_DIR ?? "m8/review"}`);
await mkdir(output, { recursive: true });

const viewports = [
  ["1920", 1920, 1080], ["1440", 1440, 900], ["1280", 1280, 720],
  ["mobile", 390, 844, true], ["landscape", 844, 390, true],
].filter(([name]) => process.argv.length <= 2 || process.argv.slice(2).includes(name));

const browser = await chromium.launch();
const findings = [];

async function measure(page, name) {
  const layout = await page.evaluate(() => {
    const root = document.documentElement;
    const scrollers = [];
    for (const element of document.querySelectorAll(".field-orderbar, .battle-command-deck, .battle-roster, .field-dock, .regiment-inspection"))
      if (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1)
        scrollers.push({ selector: element.className.split(" ")[0], scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
          scrollHeight: element.scrollHeight, clientHeight: element.clientHeight });
    const clipped = [];
    for (const element of document.querySelectorAll("button, a.parchment-button, summary"))
      if (element.offsetParent && element.scrollWidth > element.clientWidth + 2 && getComputedStyle(element).overflow !== "visible")
        clipped.push((element.textContent ?? "").trim().slice(0, 40));
    const fonts = new Set();
    for (const element of document.querySelectorAll("h1, h2, h3, p, button, a, label, li"))
      if (element.offsetParent) fonts.add(getComputedStyle(element).fontFamily.split(",")[0].replace(/["']/g, "").trim());
    return { width: innerWidth, height: innerHeight, scrollWidth: root.scrollWidth, scrollHeight: root.scrollHeight,
      horizontalOverflow: root.scrollWidth > innerWidth, scrollers, clipped: clipped.slice(0, 8), fonts: [...fonts] };
  });
  findings.push({ name, ...layout });
}

async function shot(page, viewport, name) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: resolve(output, `${name}-${viewport}.png`) });
  await measure(page, `${name}-${viewport}`);
}

async function open(viewport, width, height, touch, mode = "simple") {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: !!touch });
  const page = await context.newPage();
  page.on("pageerror", error => findings.push({ name: `pageerror ${viewport}`, error: error.message }));
  await page.addInitScript(m => {
    localStorage.setItem("field-guidance-dismissed", "true");
    localStorage.setItem("echelon-interface-mode", m);
  }, mode);
  return { context, page };
}

try {
  for (const [viewport, width, height, touch] of viewports) {
    const { context, page } = await open(viewport, width, height, touch);
    await page.goto(`${base}/`);
    await page.getByRole("navigation", { name: "Game menu" }).waitFor();
    await shot(page, viewport, "01-home");
    await page.goto(`${base}/field-command.html?v2preview=1`);
    await page.waitForLoadState("networkidle");
    await shot(page, viewport, "02-battle-selection");
    await page.goto(`${base}/field-command.html?v2preview=1&army=custom`);
    await page.getByRole("heading", { name: "Recruit an army" }).waitFor();
    await shot(page, viewport, "03-custom-battlefield");
    await page.getByRole("button", { name: "Continue to recruitment" }).click();
    await shot(page, viewport, "04-custom-recruit");
    await page.getByRole("button", { name: "Review army", exact: true }).click();
    await shot(page, viewport, "05-custom-review");

    // Quick Battle: first-load briefing, then the battle in both interface modes.
    await page.goto(`${base}/field-command.html?v2preview=1&quick=1`);
    await page.locator(".field-battle").waitFor();
    await shot(page, viewport, "06-quick-briefing");
    await context.close();

    for (const mode of ["simple", "commander"]) {
      const { context: battleContext, page: battle } = await open(viewport, width, height, touch, mode);
      await battle.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
      await battle.clock.install();
      await battle.goto(`${base}/field-command.html?v2preview=1&quick=1`);
      await battle.getByRole("button", { name: "Begin Battle" }).click();
      await battle.getByLabel("Battle speed").selectOption("2");
      await battle.clock.runFor(14_000);
      await battle.getByRole("button", { name: "Pause", exact: true }).click();
      await battle.locator(".battle-regiment").first().click();
      await shot(battle, viewport, `07-battle-${mode}`);
      if (mode === "simple") {
        await battle.getByRole("button", { name: "Menu", exact: true }).click();
        await shot(battle, viewport, "08-battle-menu");
        await battle.getByRole("button", { name: "Menu", exact: true }).click();
        await battle.getByRole("button", { name: "Echelon home" }).click();
        await shot(battle, viewport, "09-leave-confirmation");
        await battle.getByRole("button", { name: "Stay in battle" }).click();
        await battle.getByRole("button", { name: "Select all" }).click();
        const field = await battle.locator(".field-battle canvas").first().boundingBox();
        await battle.mouse.click(field.x + field.width / 2, field.y + field.height / 2, { button: "right" });
        await battle.getByLabel("Battle speed").selectOption("4");
        await battle.getByRole("button", { name: "Play", exact: true }).click();
        for (let i = 0; i < 24 && !(await battle.getByText(/After-action report/).count()); i++) await battle.clock.runFor(15_000);
        await battle.getByText(/After-action report/).waitFor();
        await shot(battle, viewport, "10-after-action");
        await battle.getByRole("button", { name: "Watch Replay" }).click();
        await battle.clock.runFor(3_000);
        await shot(battle, viewport, "11-battle-replay");
      }
      await battleContext.close();
    }

    const { context: site, page: home } = await open(viewport, width, height, touch);
    await home.goto(`${base}/?view=lab&tab=overview`);
    await home.waitForLoadState("networkidle");
    await shot(home, viewport, "12-ai-overview");
    await home.goto(`${base}/?view=lab&tab=experiments`);
    await home.waitForLoadState("networkidle");
    await shot(home, viewport, "13-research-lab");
    await home.goto(`${base}/?view=replays`);
    await home.waitForLoadState("networkidle");
    await shot(home, viewport, "14-replays");
    await home.goto(`${base}/experimental/battlefield/?arena=v2`);
    await home.getByRole("heading", { name: "The V2 Arena" }).waitFor();
    await home.waitForLoadState("networkidle");
    await shot(home, viewport, "15-arena");
    await home.goto(`${base}/multiplayer.html`);
    await home.getByRole("button", { name: "Create private room" }).waitFor();
    await shot(home, viewport, "16-multiplayer");
    await home.getByRole("button", { name: "Create private room" }).click();
    await home.getByRole("heading", { name: "Battle room" }).waitFor();
    await shot(home, viewport, "17-multiplayer-lobby");
    await site.close();
  }
} finally {
  await browser.close();
  await writeFile(resolve(output, "layout-findings.json"), JSON.stringify(findings, null, 2) + "\n");
}
console.log(`Captured ${findings.length} surfaces to ${output}`);
for (const finding of findings)
  if (finding.error || finding.horizontalOverflow || finding.scrollers?.length || finding.clipped?.length)
    console.log(JSON.stringify(finding));
