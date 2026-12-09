import { expect, test } from "@playwright/test";

test("feature-gated V2 signup requires consent and supports removal", async ({ page, request }) => {
  const config = await (await request.get("/api/config")).json();
  test.skip(!config.playtest_signup, "Private contact storage is not configured");
  const email = `playtest-${Date.now()}@example.test`;
  await page.goto("/");
  await page.getByRole("button", { name: "V2 playtest signup" }).click();
  await expect(page.getByText("Echelon V2 is in development", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Request invitation" })).toBeDisabled();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("I agree to receive Echelon V2 playtest emails.").check();
  await page.getByRole("button", { name: "Request invitation" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Request received" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove my signup" })).toBeEnabled();
  await page.getByRole("button", { name: "Remove my signup" }).click();
  await expect(page.getByRole("status").filter({ hasText: "email was removed" })).toBeVisible();
});
