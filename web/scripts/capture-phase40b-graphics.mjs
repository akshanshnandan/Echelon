// Battlefield graphics captures for M6. Uses the local dev server's quick preview hook, a fixed
// fake clock and the same quick-battle armies, so before and after captures show the same moment.
//   node scripts/capture-phase40b-graphics.mjs [outdir]   (vite dev server on :5199)
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:5199";
const out = resolve(process.argv[2] ?? resolve(import.meta.dirname, "../../docs/phase40b/graphics"));
await mkdir(out, { recursive: true });
const browser = await chromium.launch();

async function shot(name, { size, seconds, zoom, width = 1920, height = 1080, select = false, advance = false }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    localStorage.setItem("field-briefing-dismissed", "true");
    localStorage.setItem("field-guidance-dismissed", "true");
    localStorage.setItem("echelon-interface-mode", "commander");
  });
  await page.clock.install();
  await page.goto(`${base}/field-command.html?v2preview=1&quick=1&size=${size}`);
  await page.locator(".field-battle").waitFor();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByLabel("Battle speed").selectOption("2");
  if (advance) {
    // Send the whole army at the objective so the capture shows a real engagement.
    await page.clock.runFor(1000);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Select all" }).click();
    const field = await page.locator(".field-battle canvas").first().boundingBox();
    await page.mouse.click(field.x + field.width / 2, field.y + field.height / 2, { button: "right" });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.keyboard.press("Escape");
  }
  await page.clock.runFor(seconds * 1000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  if (select) await page.getByRole("button", { name: "Select all" }).click();
  if (zoom) {
    const box = await page.locator(".field-battle canvas").first().boundingBox();
    await page.mouse.move(box.x + box.width * zoom[0], box.y + box.height * zoom[1]);
    for (let i = 0; i < zoom[2]; i++) { await page.mouse.wheel(0, -240); await page.clock.runFor(300); }
    await page.clock.runFor(1500);
  }
  await page.screenshot({ path: resolve(out, `${name}.png`) });
  await page.close();
  console.log(name);
}

await shot("field-15-1920", { size: 15, seconds: 14 });
await shot("engagement-15-zoom", { size: 15, seconds: 40, zoom: [0.48, 0.5, 6], advance: true });
await shot("engagement-8-zoom", { size: 8, seconds: 40, zoom: [0.48, 0.5, 7], advance: true });
await shot("field-25-1920", { size: 25, seconds: 45, advance: true });
await shot("field-8-1280", { size: 8, seconds: 20, width: 1280, height: 720 });
await shot("field-8-mobile", { size: 8, seconds: 20, width: 390, height: 844 });
await shot("selected-8-zoom", { size: 8, seconds: 8, zoom: [0.12, 0.42, 4], select: true });
await browser.close();
