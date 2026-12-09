// Phase 40B M7: Tournament Arena captures at desktop and mobile sizes.
// Usage: node scripts/capture-phase40b-arena.mjs [outdir]   (ECHELON_BASE_URL defaults to the unified preview :8791)
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:8791";
const outdir = resolve(process.argv[2] ?? "../docs/phase40b/arena");
mkdirSync(outdir, { recursive: true });

const browser = await chromium.launch();
try {
  for (const [name, viewport] of [["1920", { width: 1920, height: 1080 }], ["mobile", { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport });
    await page.goto(`${base}/experimental/battlefield/?arena=v2`);
    await page.getByRole("heading", { name: "The V2 Arena" }).waitFor();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${outdir}/arena-${name}.png` });
    console.log(`arena-${name}`);
    await page.locator("#tournament").scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${outdir}/arena-standings-${name}.png` });
    console.log(`arena-standings-${name}`);
    await page.close();
  }
} finally { await browser.close(); }
