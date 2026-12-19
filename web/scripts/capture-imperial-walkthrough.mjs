// Record genuine UI navigation from a locally running unified-preview build.
// Usage: node web/scripts/capture-imperial-walkthrough.mjs <base-url> <output-dir>
import { chromium } from "@playwright/test";
import { mkdir, copyFile } from "node:fs/promises";
import { join } from "node:path";

const [baseUrl, outputDir] = process.argv.slice(2);
if (!baseUrl || !outputDir) throw new Error("Expected <base-url> <output-dir>");
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: outputDir, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();
try {
  await page.goto(baseUrl);
  await page.waitForTimeout(2500);
  await page.getByRole("link", { name: /^settings$/i }).click();
  await page.waitForTimeout(2500);
  await page.getByRole("link", { name: /^replays$/i }).click();
  await page.waitForTimeout(2500);
  await page.getByRole("link", { name: /^campaign$/i }).click();
  await page.waitForTimeout(2500);
  await page.getByRole("link", { name: "Echelon home" }).click();
  await page.waitForTimeout(2500);
  await context.close();
  const output = join(outputDir, "imperial-homepage-walkthrough.webm");
  await copyFile(await page.video().path(), output);
  console.log(output);
} finally {
  if (page.video()) await context.close().catch(() => {});
  await browser.close();
}
