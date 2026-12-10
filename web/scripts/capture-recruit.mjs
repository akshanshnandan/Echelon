// Visual QA for the recruitment ledger steps (Operation Imperial, Workstream F).
// Usage: node scripts/capture-recruit.mjs <outDir> <label> [base]
import { chromium } from "@playwright/test";
import { join } from "node:path";

const [outDir, label = "recruit", base = "http://127.0.0.1:5181"] = process.argv.slice(2);
const viewports = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "phone-portrait", width: 390, height: 844, mobile: true },
];
// HEADED=1 uses a visible browser window; VIEWPORT_ONLY=1 captures the viewport instead of the full page.
const browser = await chromium.launch({ headless: !process.env.HEADED });
for (const viewport of viewports) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: !!viewport.mobile, hasTouch: !!viewport.mobile });
  const page = await context.newPage();
  await page.goto(new URL("/field-command.html?army=custom", base).href, { waitUntil: "load", timeout: 90000 });
  await page.waitForTimeout(1500);
  const settle = async () => { await page.mouse.move(2, 400); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700); };
  const shoot = async (step) => {
    await settle();
    const file = join(outDir, `${label}-${step}-${viewport.name}.png`);
    await page.screenshot({ path: file, fullPage: !process.env.VIEWPORT_ONLY });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(file + (overflow > 0 ? `  HORIZONTAL OVERFLOW ${overflow}px` : ""));
  };
  await shoot("1-battlefield");
  await page.getByRole("button", { name: /continue to recruitment/i }).click();
  await shoot("2-recruit");
  // Free one slot so the catalog shows live (enabled) recruit buttons as well as the full-army state.
  await page.locator(".muster-slot .recruit-remove").last().click().catch(() => {});
  await shoot("2a-slot-free");
  for (let i = 0; i < 2; i++) {
    const recruit = page.locator(".muster-recruit-button:not(:disabled)").first();
    if (await recruit.count()) await recruit.click().catch(() => {});
  }
  await shoot("2b-recruited");
  await page.getByRole("button", { name: /review army/i }).first().click().catch(() => {});
  await shoot("3-review");
  await context.close();
}
await browser.close();
