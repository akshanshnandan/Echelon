// Visual QA captures for the Imperial design system (Operation Imperial, Workstream F).
// Usage: node scripts/capture-imperial.mjs <outDir> [baseURL] [label] [paths...]
// Captures every path at 1920x1080, 1440x900, 1280x720, phone portrait (390x844) and phone landscape (844x390),
// and reports horizontal overflow so mobile scroll regressions are caught alongside the pixels.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [outDir = "imperial-captures", base = "http://127.0.0.1:5181", label = "after", ...paths] = process.argv.slice(2);
const routes = paths.length ? paths : ["/"];
// HEADED=1 captures in a visible browser window; VIEWPORTS=1920x1080,phone-portrait limits the set.
const allViewports = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "phone-portrait", width: 390, height: 844, mobile: true },
  { name: "phone-landscape", width: 844, height: 390, mobile: true },
];
const wanted = process.env.VIEWPORTS ? process.env.VIEWPORTS.split(",") : null;
const viewports = wanted ? allViewports.filter((viewport) => wanted.includes(viewport.name)) : allViewports;
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: !process.env.HEADED });
for (const route of routes) {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1, isMobile: !!viewport.mobile, hasTouch: !!viewport.mobile });
    const page = await context.newPage();
    try {
      await page.goto(new URL(route, base).href, { waitUntil: "load", timeout: 60000 });
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      // Decorative layers decode asynchronously; on a slow machine wait until every image has painted.
      await page.waitForFunction(() => [...document.images].every((image) => image.complete), null, { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode().catch(() => {}))));
      await page.waitForTimeout(600);
    } catch (error) {
      console.log(`${route} ${viewport.name}: load problem ${error.message.split("\n")[0]}`);
    }
    const slug = route.replace(/^\/$/, "home").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
    const file = join(outDir, `${label}-${slug}-${viewport.name}.png`);
    try {
      await page.screenshot({ path: file, timeout: 90000, animations: "disabled", caret: "hide", fullPage: !!process.env.FULL_PAGE });
    } catch (error) {
      console.log(`${file}  SCREENSHOT FAILED ${error.message.split("\n")[0]}`);
      await context.close();
      continue;
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`${file}${overflow > 0 ? `  HORIZONTAL OVERFLOW ${overflow}px` : ""}`);
    await context.close();
  }
}
await browser.close();
