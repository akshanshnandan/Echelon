import { expect, test } from "@playwright/test";

test.skip(process.env.ECHELON_UNIFIED_PREVIEW_TEST !== "1", "Runs against the unified preview server");

test("unified preview routes V2 play, recruitment and Arena on one origin", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("field-briefing-dismissed", "true"));
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Main menu" });
  await expect(menu.getByRole("link", { name: "AI Arena" })).toHaveAttribute("href", /experimental\/battlefield/);
  await menu.getByRole("button", { name: "Play", exact: true }).click();
  const play = page.getByRole("dialog", { name: "Choose your battle" });
  await expect(play.getByRole("link", { name: "Quick Battle" })).toHaveAttribute("href", /v2preview=1&quick=1/);
  await expect(play.getByRole("link", { name: "Custom Battle" })).toHaveAttribute("href", /v2preview=1&army=custom/);
  await play.getByRole("link", { name: "Custom Battle" }).click();
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toBeVisible();
  await page.goto("/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  // Simple Mode is the default: advanced V2 orders wait under More orders.
  const deck = page.locator(".battle-command-deck");
  await expect(deck).toHaveAttribute("data-interface-mode", "simple");
  await expect(page.getByRole("button", { name: "Bayonet", exact: true })).toBeHidden();
  await deck.getByText("More orders", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Bayonet", exact: true })).toBeVisible();
  // Switching to Commander Mode mid-battle keeps the same battle, clock and selection.
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const clock = await page.locator(".field-clock").textContent();
  await page.getByRole("button", { name: "Commander Mode" }).click();
  await expect(deck).toHaveAttribute("data-interface-mode", "commander");
  await expect(page.locator(".field-clock")).toHaveText(clock!);
  await expect(page.getByRole("button", { name: /1\. Line infantry/ }).first()).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // V2 rules expose the bayonet command; production Field Command v3 does not.
  await expect(page.getByRole("button", { name: "Bayonet", exact: true })).toBeVisible();
  await page.getByRole("group", { name: "Infantry formation" }).locator("summary").click();
  await page.getByRole("button", { name: "Column", exact: true }).click();
  await expect(page.getByText("Changing to column", { exact: false }).first()).toBeVisible();
  await page.goto("/experimental/battlefield/?arena=v2");
  await expect(page.getByRole("heading", { name: "The V2 Arena" })).toBeVisible();
  await expect(page.locator("#standings")).toContainText("Balanced");
  await expect(page.locator("#online-history")).toContainText("Recent online matches");
  await page.locator("#run").click();
  await expect(page.locator("#status")).toContainText("Verified battle replay", { timeout: 30_000 });
  await expect(page.locator("#online-history")).toContainText("1000");
  await page.locator("#scrub").evaluate((element: HTMLInputElement) => {
    element.value = String(Math.min(400, Number(element.max) - 1));
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#pause")).toHaveText("Play");
  if (process.env.ECHELON_CAPTURE_PREVIEW === "1")
    await page.screenshot({ path: "../docs/phase39b/unified-arena.png", fullPage: false });
  expect(errors).toEqual([]);
});

test("private room survives a guest reload in a second browser context", async ({ browser, page }) => {
  await page.goto("/multiplayer.html");
  await page.getByRole("button", { name: "Create private room" }).click();
  await expect(page.getByRole("heading", { name: "Battle room" })).toBeVisible();
  const invite = await page.getByRole("link", { name: "Invitation link" }).getAttribute("href");
  expect(invite).toBeTruthy();
  const guestContext = await browser.newContext();
  try {
    const guest = await guestContext.newPage();
    await guest.goto(invite!);
    await guest.getByRole("button", { name: "Join room" }).click();
    await expect(guest.getByRole("heading", { name: "Battle room" })).toBeVisible();
    await page.getByRole("button", { name: "Ready to fight" }).click();
    await guest.getByRole("button", { name: "Ready to fight" }).click();
    await expect(page.getByRole("button", { name: "Start match" })).toBeEnabled();
    await page.getByRole("button", { name: "Start match" }).click();
    await expect(guest.locator(".online-battle")).toBeVisible();
    await guest.reload();
    await expect(guest.locator(".online-battle")).toBeVisible();
  } finally { await guestContext.close(); }
});

test("multiplayer reuses the single-player battle layout and accepts orders", async ({ browser, page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/multiplayer.html");
  await page.getByRole("button", { name: "Create private room" }).click();
  await expect(page.getByRole("heading", { name: "Battle room" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start match" })).toBeDisabled();
  const invite = await page.getByRole("link", { name: "Invitation link" }).getAttribute("href");
  const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    const guest = await guestContext.newPage();
    await guest.goto(invite!);
    await guest.getByRole("button", { name: "Join room" }).click();
    await expect(guest.getByRole("heading", { name: "Battle room" })).toBeVisible();
    // The guest sees only the chosen field and cannot change it.
    await expect(guest.locator(".online-field .battlefield-choice")).toHaveCount(1);
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: "Ready to fight" }).click();
    await guest.getByRole("button", { name: "Ready to fight" }).click();
    await expect(guest.getByRole("button", { name: "Cancel ready" })).toBeVisible();
    await page.getByRole("button", { name: "Start match" }).click();

    const canvas = page.getByLabel("Multiplayer battlefield");
    await expect(canvas).toBeVisible();
    const box = (await canvas.boundingBox())!;
    expect(box.width * box.height).toBeGreaterThan(1440 * 900 * 0.55);
    await expect(page.locator(".battle-roster-section").getByRole("button", { name: /^1\./ })).toBeVisible();
    await page.getByRole("button", { name: "Select all" }).click();
    await canvas.click({ button: "right", position: { x: box.width / 2, y: box.height / 2 } });
    await page.waitForTimeout(600);
    await expect(page.getByText("That order is unavailable here.")).toHaveCount(0);

    // Simple Mode keeps advanced orders behind one disclosure; the Menu switches modes mid-battle.
    await expect(page.getByRole("button", { name: "Bayonet" })).toHaveCount(0);
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Commander Mode" }).click();
    await expect(page.getByRole("button", { name: "Commander Mode" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Bayonet" })).toBeVisible();

    await expect(guest.locator(".online-battle")).toBeVisible();
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally { await guestContext.close(); }
  expect(errors).toEqual([]);
});

test("mobile preview stays within its viewport", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto("/experimental/battlefield/?arena=v2");
  await expect(page.getByRole("heading", { name: "The V2 Arena" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});
