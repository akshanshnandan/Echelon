import { expect, test } from "@playwright/test";

// The prototype is deliberately absent from production. Run against a built
// unified preview with ECHELON_CAMPAIGN_PREVIEW_TEST=1.
test.skip(process.env.ECHELON_CAMPAIGN_PREVIEW_TEST !== "1", "Requires a unified-preview build");

test("Campaign page opens the playable prototype, advances a turn, and saves it", async ({ page }) => {
  await page.goto("/?view=campaign");
  await page.getByRole("link", { name: "Open campaign prototype" }).click();
  await expect(page.getByLabel("Turn bar").getByText("The Five Crowns")).toBeVisible();
  await expect(page.getByLabel("Turn bar")).toContainText("Turn 1");
  await expect(page.getByRole("link", { name: "Echelon home" })).toHaveAttribute("href", "./");
  await page.getByRole("button", { name: "End turn" }).click();
  const auto = page.getByRole("button", { name: "Auto-resolve" });
  for (let i = 0; i < 4 && await auto.isVisible(); i++) await auto.click();
  await expect(page.getByLabel("Turn bar")).toContainText("Turn 2");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save" }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toMatch(/^campaign-five-crowns-v1-turn-2\.json$/);
  await page.locator('input[type="file"]').setInputFiles(await saved.path());
  await expect(page.getByRole("status")).toContainText("Loaded turn 2");
});
