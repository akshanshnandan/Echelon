import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const output = resolve(root, process.env.ECHELON_CAPTURE_DIR ?? "docs/phase40b/recruitment");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: process.env.ECHELON_HEADED !== "1" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:4181";
  await page.goto(base + "/field-command.html?v2preview=1&army=custom");
  await page.getByRole("heading", { name: "Recruit an army" }).waitFor();
  await page.screenshot({ path: resolve(output, "field-desktop.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Recruit", exact: true }).click();
  await page.screenshot({ path: resolve(output, "ledger-desktop.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Review & deploy" }).click();
  await page.screenshot({ path: resolve(output, "review-desktop.png"), animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Battlefield", exact: true }).click();
  await page.screenshot({ path: resolve(output, "field-mobile.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Recruit", exact: true }).click();
  await page.screenshot({ path: resolve(output, "ledger-mobile.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Review & deploy" }).click();
  await page.screenshot({ path: resolve(output, "review-mobile.png"), animations: "disabled" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "/field-command.html");
  await page.getByRole("heading", { name: "Select a battle" }).waitFor();
  await page.screenshot({ path: resolve(output, "selection-desktop.png"), animations: "disabled" });
} finally {
  await browser.close();
}
