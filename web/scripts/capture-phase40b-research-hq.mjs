// Captures the Research headquarters routes (home, AI Overview, Arena, head-to-head,
// Research Lab, model registry, replays) for the M7 before/after record.
// Usage: node scripts/capture-phase40b-research-hq.mjs [outdir]
// Reads ECHELON_BASE_URL (default http://127.0.0.1:8791).
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:8791";
const out = process.argv[2] ?? "../docs/phase40b/research-hq";
mkdirSync(out, { recursive: true });

const shots = [
  { name: "home", path: "/" },
  { name: "overview", path: "/?view=lab", tab: "AI Overview" },
  { name: "arena-live", path: "/?view=lab", tab: "Arena", mode: "Live competition" },
  { name: "arena-recorded", path: "/?view=lab", tab: "Arena", mode: "Recorded battles" },
  { name: "head-to-head", path: "/?view=lab", tab: "Leaderboard" },
  { name: "research-lab", path: "/?view=lab", tab: "Research Lab" },
  { name: "registry", path: "/?view=lab", tab: "Model registry" },
  { name: "replays", path: "/?view=replays" },
];
const viewports = [
  { suffix: "1440", viewport: { width: 1440, height: 900 } },
  { suffix: "mobile", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

const browser = await chromium.launch();
for (const { suffix, viewport, ...device } of viewports) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, ...device });
  for (const shot of shots) {
    const page = await context.newPage();
    await page.goto(base + shot.path, { waitUntil: "networkidle" });
    if (shot.tab) await page.getByRole("navigation", { name: "AI Laboratory views" }).getByRole("button", { name: shot.tab, exact: true }).click();
    if (shot.mode) await page.getByRole("button", { name: shot.mode }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${shot.name}-${suffix}.png` });
    console.log(`${shot.name}-${suffix}`);
    await page.close();
  }
  await context.close();
}
await browser.close();
