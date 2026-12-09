// Captures the M5 battle HUD and after-action report from a running Echelon web build.
// ECHELON_BASE_URL defaults to the Vite dev server; ?quick=1&size=N is honoured only by local previews.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5199";
const output = resolve(import.meta.dirname, `../../docs/phase40b/${process.env.ECHELON_CAPTURE_DIR ?? "battle"}`);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1" });

async function open(mode, size, width, height, clock = false) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.addInitScript(m => {
    localStorage.setItem("field-briefing-dismissed", "true");
    localStorage.setItem("field-guidance-dismissed", "true");
    localStorage.setItem("echelon-interface-mode", m);
  }, mode);
  if (clock) await page.clock.install();
  await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}`);
  await page.locator(".field-battle").waitFor();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  return page;
}

async function engaged(page, seconds) {
  await page.getByLabel("Battle speed").selectOption("2");
  await page.clock.runFor(seconds * 1000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.locator(".battle-regiment").nth(2).click();
}

try {
  const shots = [
    ["battle-commander-15-1920", "commander", 15, 1920, 1080],
    ["battle-simple-15-1920", "simple", 15, 1920, 1080],
    ["battle-commander-25-1920", "commander", 25, 1920, 1080],
    ["battle-commander-15-1280", "commander", 15, 1280, 720],
    ["battle-simple-15-mobile", "simple", 15, 390, 844],
    ["battle-simple-4-landscape", "simple", 4, 844, 390],
  ];
  for (const [name, mode, size, width, height] of shots) {
    const page = await open(mode, size, width, height, true);
    await engaged(page, 14);
    await page.screenshot({ path: resolve(output, `${name}.png`) });
    if (name === "battle-commander-15-1920") {
      // Close-up of the command table for the before/after video (same crop as before-m5/).
      await page.screenshot({ path: resolve(output, "detail-command-table.png"), clip: { x: 0, y: 280, width: 1280, height: 800 } });
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.screenshot({ path: resolve(output, "battle-menu-1920.png") });
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.getByRole("button", { name: "Hide map" }).click();
      await page.screenshot({ path: resolve(output, "battle-map-hidden-1920.png") });
    }
    await page.close();
  }

  // After-action report: the prepared 4v4 battle with the whole army ordered onto the central
  // objective, played to its end on a fast clock.
  const page = await open("simple", 4, 1440, 900, true);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Select all" }).click();
  const field = await page.locator(".field-battle canvas").first().boundingBox();
  await page.mouse.click(field.x + field.width / 2, field.y + field.height / 2, { button: "right" });
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  for (let i = 0; i < 20 && !(await page.getByText(/After-action report/).count()); i++) await page.clock.runFor(15_000);
  await page.getByText(/After-action report/).waitFor();
  await page.screenshot({ path: resolve(output, "after-action-1440.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: resolve(output, "after-action-mobile.png") });
  await page.close();
} finally { await browser.close(); }
