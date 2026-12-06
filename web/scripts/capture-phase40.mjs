import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const phase = process.argv[2];
if (!["before", "after"].includes(phase)) throw Error("Expected before or after");
const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:8792";
const output = resolve("../docs/phase40", phase);
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
const shot = async name => page.screenshot({ path: resolve(output, name + ".png"), animations: "disabled" });
try {
  await page.goto(base + "/");
  await page.getByRole("heading", { name: "Echelon" }).waitFor();
  await shot("home-desktop");
  await page.getByRole("button", { name: "Field Manual", exact: true }).click();
  await shot("field-manual");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await shot("settings");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Replays", exact: true }).click();
  await shot("replays");
  if (phase === "after") {
    await page.goto(base + "/field-command.html?v2preview=1");
    await shot("single-player-setup");
  }
  await page.goto(base + "/field-command.html?v2preview=1&army=custom");
  await page.getByRole("heading", { name: "Recruit an army" }).waitFor();
  await shot("army-builder");
  await page.goto(base + "/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  await shot("battle-hud");
  await page.goto(base + "/multiplayer.html");
  await page.getByRole("button", { name: "Create private room" }).click();
  await page.getByRole("heading", { name: "Battle room" }).waitFor();
  await shot("multiplayer-lobby");
  await page.goto(base + "/experimental/battlefield/?arena=v2");
  await page.getByRole("heading", { name: "The V2 Arena" }).waitFor();
  await page.locator("#run").click();
  await page.locator("#status").getByText(/Verified battle replay/).waitFor({ timeout: 60000 });
  await page.locator("#scrub").evaluate(element => { element.value = "400"; element.dispatchEvent(new Event("input", { bubbles: true })); });
  await shot("arena");
  if (phase === "after") {
    await page.locator("#zoom-in").click();
    await page.locator("#zoom-in").click();
    await page.locator(".theater").screenshot({ path: resolve(output, "promo-arena.png"), animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/");
  await shot("home-mobile");
  if (phase === "after") {
    await page.goto(base + "/field-command.html?v2preview=1");
    await shot("single-player-setup-mobile");
  }
  await page.goto(base + "/field-command.html?v2preview=1&army=custom");
  await shot("army-builder-mobile");
  await page.goto(base + "/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await shot("battle-hud-mobile");
  await page.goto(base + "/experimental/battlefield/?arena=v2");
  await shot("arena-mobile");
  if (phase === "after") {
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(base + "/multiplayer.html");
    await page.getByRole("button", { name: "Create private room" }).click();
    await page.getByRole("heading", { name: "Battle room" }).waitFor();
    await shot("multiplayer-lobby-mobile");
    await page.goto(base + "/");
    await page.getByRole("button", { name: "Replays", exact: true }).click();
    await shot("replays-mobile");
  }
} finally { await browser.close(); }
console.log(output);
