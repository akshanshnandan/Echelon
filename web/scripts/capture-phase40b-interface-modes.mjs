// Captures the M3 Simple / Commander Mode review screenshots: the same V2 quick
// battle in both modes at desktop and phone sizes, plus the Settings choice.
// Usage: node scripts/capture-phase40b-interface-modes.mjs [baseUrl] [outDir]
// Default base is a local Vite dev server; default output is docs/phase40b/interface-modes.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] ?? "http://127.0.0.1:5199";
const out = resolve(process.argv[3] ?? resolve(here, "../../docs/phase40b/interface-modes"));
await mkdir(out, { recursive: true });

const viewports = [["desktop", 1440, 900], ["mobile", 390, 844]];
const browser = await chromium.launch();
try {
  for (const [label, width, height] of viewports) {
    for (const mode of ["simple", "commander"]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.addInitScript(value => {
        localStorage.setItem("field-briefing-dismissed", "true");
        localStorage.setItem("field-guidance-dismissed", "true");
        localStorage.setItem("echelon-interface-mode", value);
      }, mode);
      await page.goto(`${base}/field-command.html?v2preview=1&quick=1`);
      await page.getByRole("button", { name: "Begin Battle" }).click();
      await page.waitForTimeout(2500);
      await page.getByRole("button", { name: "Pause" }).click();
      await page.getByRole("button", { name: /^1\. / }).first().click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: resolve(out, `battle-${mode}-${label}.png`), animations: "disabled" });
      if (mode === "simple") {
        await page.locator(".battle-command-deck").getByText("More orders", { exact: true }).click();
        await page.waitForTimeout(300);
        await page.screenshot({ path: resolve(out, `battle-simple-more-orders-${label}.png`), animations: "disabled" });
      }
      await page.close();
    }
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${base}/`);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: resolve(out, `settings-${label}.png`), animations: "disabled" });
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(`Saved interface-mode screenshots to ${out}`);
