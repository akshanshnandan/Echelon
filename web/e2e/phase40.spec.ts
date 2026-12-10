import { expect, test } from "@playwright/test";

test.skip(process.env.ECHELON_UNIFIED_PREVIEW_TEST !== "1", "Runs against the unified preview server");

test("Quick Battle skips recruitment", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("dialog", { name: "Choose your battle" }).getByRole("link", { name: "Quick Battle" }).click();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toHaveCount(0);
});

test("Mobile battlefield keeps guidance reachable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
  await page.goto("/field-command.html?quick=1");
  await page.getByRole("button", { name: "Help", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Battle briefing" })).toBeVisible();
});

test("compact battle table keeps the field dominant and commands reachable", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
  await page.goto("/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  const stageHeight = await page.locator(".field-stage").evaluate(element => element.getBoundingClientRect().height);
  expect(stageHeight).toBeGreaterThan(1080 * .78);
  await expect(page.getByRole("button", { name: /Minimap/ })).toBeVisible();
  await page.getByRole("button", { name: "Select all" }).click();
  await expect(page.getByRole("button", { name: "Order" })).toBeEnabled();
  await page.locator(".field-camera summary").click();
  await expect(page.getByRole("button", { name: "Fit", exact: true })).toBeVisible();
  await page.getByText("More orders", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Queue" })).toBeVisible();
});

test("terrain detail is stable across replayable loads", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
  // Compare the canvas pixels themselves: an element screenshot would also pick up HUD overlays
  // (guidance, parchment buttons) whose drop-shadow antialiasing is not pixel-identical between loads.
  const pixels = async () => {
    const canvas = page.getByLabel("Crossroads battlefield");
    // Canvas labels use the self-hosted webfonts; compare only after they have loaded.
    await canvas.waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    let previous = "";
    await expect.poll(async () => {
      const current = await canvas.evaluate(element => (element as HTMLCanvasElement).toDataURL());
      const settled = current === previous && current.length > 1000;
      previous = current;
      return settled;
    }).toBe(true);
    return previous;
  };
  await page.goto("/field-command.html?v2preview=1&quick=1");
  const first = await pixels();
  await page.reload();
  const second = await pixels();
  expect(first === second).toBe(true);
});

test("Custom Battle keeps battlefield and army choices through review", async ({ page }) => {
  await page.goto("/field-command.html?v2preview=1&army=custom");
  await page.getByRole("button", { name: /Orchard Vale/ }).click();
  await page.getByRole("button", { name: /France Offensive maneuver/ }).click();
  await page.getByRole("button", { name: "Continue to recruitment" }).click();
  await expect(page.getByRole("heading", { name: "Available regiments" })).toBeVisible();
  await page.getByRole("button", { name: "Review army", exact: true }).click();
  await expect(page.getByText(/Orchard Vale · 4 formations per side/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Deploy Army" })).toBeEnabled();
});

test("Echelon home navigation and active battle confirmation", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
  await page.goto("/");
  // Exactly six homepage destinations; PLAY opens the battle choice.
  const menu = page.getByRole("navigation", { name: "Main menu" });
  await expect(menu.locator(":is(a,button)")).toHaveCount(6);
  await menu.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("dialog", { name: "Choose your battle" }).getByRole("link", { name: "Custom Battle" }).click();
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toBeVisible();
  await page.getByRole("link", { name: "Echelon home" }).click();
  await expect(page.getByRole("heading", { name: "Echelon" })).toBeVisible();
  await page.goto("/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: "Echelon home" }).click();
  await expect(page.getByRole("heading", { name: "Leave the battlefield?" })).toBeVisible();
  await page.getByRole("button", { name: "Stay in battle" }).click();
  await expect(page.getByRole("heading", { name: "Leave the battlefield?" })).toBeHidden();
  await page.getByRole("button", { name: "Echelon home" }).click();
  await page.getByRole("link", { name: "Return to Echelon" }).click();
  await expect(page.getByRole("heading", { name: "Echelon" })).toBeVisible();
});

test("mobile army composer and Arena stay within the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/field-command.html?v2preview=1&army=custom");
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto("/experimental/battlefield/?arena=v2");
  await expect(page.getByRole("heading", { name: "The V2 Arena" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Echelon home" }).click();
  await expect(page.getByRole("heading", { name: "Echelon" })).toBeVisible();
});
