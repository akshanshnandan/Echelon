// Captures the M2 design-system review screenshots (home, replays, research,
// recruitment, multiplayer) at desktop and phone sizes.
// Usage: node scripts/capture-phase40b-design-system.mjs [baseUrl] [outDir]
// Default base is a local Vite dev server; default output is docs/phase40b/design-system.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] ?? "http://127.0.0.1:5199";
const out = resolve(process.argv[3] ?? resolve(here, "../../docs/phase40b/design-system"));
await mkdir(out, { recursive: true });

const pages = [
  ["home", "/"],
  ["replays", "/?view=replays"],
  ["research", "/?view=lab&tab=overview"],
  ["recruit", "/field-command.html?v2preview=1&army=custom"],
  ["multiplayer", "/multiplayer.html"],
];
const viewports = [["desktop", 1440, 900], ["mobile", 390, 844]];

const browser = await chromium.launch();
try {
  for (const [label, width, height] of viewports) {
    for (const [name, path] of pages) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
      await page.goto(base + path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(800);
      await page.screenshot({ path: resolve(out, `${name}-${label}.png`), animations: "disabled" });
      await page.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`Saved design-system screenshots to ${out}`);
