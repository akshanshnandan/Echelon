import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const output = resolve(import.meta.dirname, `../../docs/phase40b/${process.env.ECHELON_CAPTURE_DIR ?? "battle"}`);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1" });
try {
  for (const [name, width, height] of [["battle-1920", 1920, 1080], ["battle-1280", 1280, 720], ["battle-mobile", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.addInitScript(() => { localStorage.setItem("field-briefing-dismissed", "true"); localStorage.setItem("field-guidance-dismissed", "true"); });
    await page.goto((process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:4181") + "/field-command.html?v2preview=1&quick=1");
    await page.locator(".field-battle").waitFor();
    await page.getByRole("button", { name: "Begin Battle" }).click();
    await page.getByRole("button", { name: "Pause" }).click();
    await page.screenshot({ path: resolve(output, `${name}.png`), animations: "disabled" });
    await page.close();
  }
} finally { await browser.close(); }
