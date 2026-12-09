import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const output = resolve(import.meta.dirname, "../../docs/phase40b/research");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1" });
try {
  const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:4181";
  for (const [name, width, height, tab] of [["overview-desktop", 1440, 900, "overview"], ["overview-mobile", 390, 844, "overview"], ["lab-desktop", 1440, 900, "experiments"], ["lab-mobile", 390, 844, "experiments"]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.goto(`${base}/?view=lab&tab=${tab}`);
    await page.getByRole("heading", { name: "Can AI learn to command an army?" }).waitFor();
    if (tab === "experiments") await page.getByRole("heading", { name: "Does more practice make AI better?" }).waitFor();
    await page.screenshot({ path: resolve(output, `${name}.png`), animations: "disabled", fullPage: true });
    await page.close();
  }
} finally { await browser.close(); }
