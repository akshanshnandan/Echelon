import { test, expect } from "@playwright/test";

test("Command challenge link recreates setup and starts the battle", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", {name:"Play Echelon"}).click();
  await page.getByLabel("Battlefield map").selectOption("ridge_forest");
  await page.getByLabel("Your army").selectOption("Red");
  await page.getByLabel("Opponent").selectOption("defensive");
  await page.getByLabel("Battle seed").fill("341");
  const link = await page.getByRole("link", {name:"Open challenge link"}).getAttribute("href");
  expect(link).toBeTruthy();
  await page.goto(link!);
  await expect(page.getByLabel("Battlefield map")).toHaveValue("ridge_forest");
  await expect(page.getByLabel("Your army")).toHaveValue("Red");
  await expect(page.getByLabel("Opponent")).toHaveValue("defensive");
  await expect(page.getByLabel("Battle seed")).toHaveValue("341");
  await page.getByRole("button", {name:/Begin battle/}).click();
  await expect(page.locator("svg[aria-label='Command battlefield']")).toBeVisible();
});

test("tampered challenge gives a clear error", async ({ page }) => {
  await page.goto("/?challenge=%7B%22version%22%3A1%7D");
  await expect(page.getByRole("alert")).toContainText("Challenge fields are incomplete");
});
