import { test, expect } from "@playwright/test";

test("research laboratory loads real artifacts and archived Arena battle", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "AI Laboratory" }).click();
  await expect(page.getByRole("heading", { name: "AI Laboratory" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recorded AI battles" })).toBeVisible();
  await expect(page.locator("svg[aria-label='Command battlefield']")).toBeVisible();
  await page.screenshot({ path: "../docs/phase18_arena.png", fullPage: true });
  await page.getByRole("button", { name: "Leaderboard" }).click();
  await expect(page.getByText("ppo_a0", { exact: true }).first()).toBeVisible();
  await page.getByLabel("Leaderboard map").selectOption("ridge_forest");
  await page.screenshot({ path: "../docs/phase18_leaderboard.png", fullPage: true });
  await page.getByRole("button", { name: "Experiments" }).click();
  await expect(page.getByRole("img", { name: /Development score/ })).toBeVisible();
  await expect(page.getByText("command-ppo-a-seed0-8k")).toBeVisible();
  await expect(page.getByRole("heading", { name: "State encoder comparison" })).toBeVisible();
  await page.screenshot({ path: "../docs/phase18_experiments.png", fullPage: true });
  await page.getByRole("button", { name: "Model registry" }).click();
  await expect(page.getByText("Command CEM candidate general")).toBeVisible();
  await page.getByRole("button", { name: /Command PPO-B seed 1/ }).click();
  await expect(page.getByRole("link", { name: "Verified ONNX policy in source" })).toBeVisible();
  await expect(page.getByText("Unavailable", { exact: true })).toBeVisible();
  await page.mouse.move(1390, 400);
  await page.screenshot({ path: "../docs/phase18_registry.png", fullPage: true });
});
