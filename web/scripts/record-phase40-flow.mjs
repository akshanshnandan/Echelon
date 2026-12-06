import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:8792";
const output = resolve("../docs/phase40/after");
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1,
  recordVideo: { dir: resolve("test-results/phase40-video"), size: { width: 1280, height: 720 } } });
const page = await context.newPage();
await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
try {
  await page.goto(base + "/");
  await page.getByRole("heading", { name: "Echelon" }).waitFor();
  await page.waitForTimeout(1800);
  await page.getByRole("link", { name: "Build an army" }).click();
  await page.getByRole("heading", { name: "Recruit an army" }).waitFor();
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "Quick Battle" }).click();
  await page.getByRole("button", { name: "Begin Battle" }).waitFor();
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  await page.waitForTimeout(3200);
  await page.screenshot({ path: resolve(output, "promo-battlefield.png"), animations: "disabled" });
} finally {
  const video = page.video();
  await context.close();
  if (video) await video.saveAs(resolve(output, "homepage-to-battle.webm"));
  await browser.close();
}
console.log(resolve(output, "homepage-to-battle.webm"));
