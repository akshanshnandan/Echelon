// Captures the live single-player battle HUD at the HUD_KIT acceptance viewports, in the deploy and
// battle phases, and measures the two bands against the budget (<= 22% of the viewport height on
// desktop, <= 30% on phones) and page scroll (there must be none).
//
//   ECHELON_BASE_URL=http://127.0.0.1:5182 ECHELON_CAPTURE_DIR=<dir> node scripts/capture-battle-hud.mjs [renderer] [size]
//
// renderer: 2d | 3d-low | 3d-medium | 3d-high (default 3d-medium). Writes <prefix>-<viewport>-<phase>.png
// and hud-metrics.json. Exits 1 when a band budget or the no-scroll rule fails.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5182";
const renderer = process.argv[2] ?? "3d-medium";
const size = Number(process.argv[3] ?? 8);
const out = resolve(process.env.ECHELON_CAPTURE_DIR ?? "capture-hud");
const prefix = process.env.ECHELON_CAPTURE_PREFIX ?? `hud-${renderer}`;
const viewports = (process.env.ECHELON_VIEWPORTS ?? "1920x1080,1440x900,1280x720,844x390,390x844")
  .split(",").map(entry => { const [width, height] = entry.split("x").map(Number); return { width, height }; });
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1", args: ["--enable-gpu-rasterization", "--ignore-gpu-blocklist"] });
const results = [];
let failed = false;
try {
  for (const viewport of viewports) {
    const phone = Math.min(viewport.width, viewport.height) <= 520;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone && viewport.width < viewport.height });
    const page = await context.newPage();
    page.on("console", message => { if (message.type() === "error") console.log(`[page ${viewport.width}x${viewport.height}] ${message.text()}`); });
    await page.addInitScript(() => {
      localStorage.setItem("field-briefing-dismissed", "true");
      localStorage.setItem("field-guidance-dismissed", "true");
      localStorage.setItem("echelon-interface-mode", "commander");
    });
    await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}&renderer=${renderer}`);
    await page.locator(".field-battle").waitFor({ timeout: 60000 });
    await page.waitForTimeout(renderer === "2d" ? 800 : 2500);
    const measure = phase => page.evaluate(([phase, phone]) => {
      const box = selector => { const element = document.querySelector(selector); if (!element) return 0;
        const rect = element.getBoundingClientRect(); return rect.height > 0 ? Math.round(rect.height) : 0; };
      const top = box(".field-hud"), bottom = box(".field-dock");
      const height = window.innerHeight, share = (top + bottom) / height;
      const scroller = document.scrollingElement ?? document.documentElement;
      const scroll = scroller.scrollHeight > height + 1 || scroller.scrollWidth > window.innerWidth + 1;
      return { phase, top, bottom, share: +share.toFixed(3), budget: phone ? .3 : .22, scroll,
        stage: box(".field-stage"), ok: share <= (phone ? .3 : .22) && !scroll };
    }, [phase, phone]);
    const label = `${viewport.width}x${viewport.height}`;
    // Select the first regiment from its roster card so the details panel and order plates are live.
    const card = page.locator(".battle-roster-section").getByRole("button", { name: /^1\. / }).first();
    if (await card.isVisible().catch(() => false)) await card.click().catch(() => {});
    await page.waitForTimeout(400);
    let path = resolve(out, `${prefix}-${label}-deploy.png`);
    await page.screenshot({ path });
    const deploy = measure("deploy");
    results.push({ viewport: label, ...(await deploy) });
    console.log(`Screenshot: ${path} | ${label} deploy`);
    await page.getByRole("button", { name: "Begin Battle" }).click().catch(() => {});
    await page.waitForTimeout(3500);
    path = resolve(out, `${prefix}-${label}-battle.png`);
    await page.screenshot({ path });
    results.push({ viewport: label, ...(await measure("battle")) });
    console.log(`Screenshot: ${path} | ${label} battle`);
    await context.close();
  }
} finally {
  await browser.close();
}
for (const row of results) {
  console.log(`${row.viewport.padEnd(10)} ${row.phase.padEnd(7)} top ${row.top}px bottom ${row.bottom}px share ${(row.share * 100).toFixed(1)}% (budget ${row.budget * 100}%) scroll ${row.scroll} ${row.ok ? "OK" : "FAIL"}`);
  if (!row.ok) failed = true;
}
await writeFile(resolve(out, `${prefix}-metrics.json`), JSON.stringify({ renderer, size, results }, null, 2));
process.exit(failed ? 1 : 0);
