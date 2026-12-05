import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const base = process.env.ECHELON_ARENA_URL ?? "http://127.0.0.1:5184";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1250 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base + "/experimental/battlefield/?arena=v2");
  await page.getByRole("button", { name: "Watch trained candidate policy" }).click();
  await page.getByText("Verified battle replay", { exact: false }).waitFor({ timeout: 60_000 });
  const candidateStatus = await page.locator("#status").textContent();
  await page.getByRole("button", { name: "Generate match" }).click();
  await page.waitForFunction(previous => {
    const status = document.getElementById("status")?.textContent ?? "";
    return status.startsWith("Verified battle replay") && status !== previous;
  }, candidateStatus, { timeout: 60_000 }).catch(async error => {
    throw new Error(`Arena generation did not verify: ${await page.locator("#status").textContent()}`, { cause: error });
  });
  if (process.env.ECHELON_ARENA_SCREENSHOT) await page.screenshot({ path: process.env.ECHELON_ARENA_SCREENSHOT });
  assert.deepEqual(errors, []);
  console.log("Verified candidate replay and generated 15v15 match in the local V2 Arena viewer");
} finally {
  await browser.close();
}
