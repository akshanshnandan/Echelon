import { expect, test, type Page } from "@playwright/test";

async function quickBattle(page: Page) {
  await page.goto("/field-command.html?quick=1");
  await page.getByRole("button", { name: "Continue to deployment" }).click();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: /^1\. / }).first().click();
}

test("Simple Mode is the default and Settings persists Commander Mode", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => localStorage.getItem("echelon-interface-mode"))).toBeNull();
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Interface", exact: true })).toHaveAttribute("aria-selected", "true");
  const settings = page.getByRole("tabpanel");
  await expect(settings.getByRole("radio", { name: /Simple Mode/ })).toBeChecked();
  await settings.getByRole("radio", { name: /Commander Mode/ }).check();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("echelon-interface-mode"))).toBe("commander");

  await quickBattle(page);
  const deck = page.locator(".battle-command-deck");
  await expect(deck).toHaveAttribute("data-interface-mode", "commander");
  await expect(deck.locator(".regiment-inspection")).toContainText("range");
  await expect(deck.getByRole("button", { name: "Retreat" })).toBeVisible();
});

test("switching modes mid-battle changes presentation only", async ({ page }) => {
  await quickBattle(page);
  const deck = page.locator(".battle-command-deck");
  await expect(deck).toHaveAttribute("data-interface-mode", "simple");
  await expect(deck.locator(".regiment-inspection")).not.toContainText("range");
  // Essential orders stay on the deck; queue, stop and rally remain reachable.
  for (const name of ["Select all", "Order", "Attack", "Retreat"])
    await expect(deck.getByRole("button", { name, exact: true })).toBeVisible();
  await deck.getByText("More orders", { exact: true }).click();
  await expect(deck.getByRole("button", { name: "Queue" })).toBeVisible();

  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const clock = await page.locator(".field-clock").textContent();
  const roster = await deck.locator(".battle-regiment").allTextContents();
  await page.getByRole("button", { name: "Commander Mode" }).click();
  await expect(page.getByRole("button", { name: "Commander Mode" })).toHaveAttribute("aria-pressed", "true");
  await expect(deck).toHaveAttribute("data-interface-mode", "commander");
  await expect(deck.locator(".regiment-inspection")).toContainText("range");
  await expect(page.locator(".field-clock")).toHaveText(clock!);
  expect(await deck.locator(".battle-regiment").count()).toBe(roster.length);
  await page.getByRole("button", { name: "Commander Mode" }).click();
  await expect(deck).toHaveAttribute("data-interface-mode", "simple");
  await expect(page.locator(".field-clock")).toHaveText(clock!);
});

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`both modes fit a ${viewport.width}x${viewport.height} viewport`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const mode of ["simple", "commander"]) {
      await page.addInitScript(value => localStorage.setItem("echelon-interface-mode", value), mode);
      await quickBattle(page);
      const deck = page.locator(".battle-command-deck");
      await expect(deck).toHaveAttribute("data-interface-mode", mode);
      await expect(deck.getByRole("button", { name: "Order", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    }
  });
}
