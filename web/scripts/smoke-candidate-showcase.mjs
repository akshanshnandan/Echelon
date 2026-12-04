import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const base = process.env.ECHELON_ARENA_URL ?? "http://127.0.0.1:5184";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(base + "/experimental/battlefield/?arena=v2");
  await page.getByRole("button", { name: "Watch trained candidate policy" }).click();
  await page.getByText("Verified precomputed replay", { exact: false }).waitFor({ timeout: 60_000 });
  assert.deepEqual(errors, []);
  console.log("Verified candidate replay in the local V2 Arena viewer");
} finally {
  await browser.close();
}
