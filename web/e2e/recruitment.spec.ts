import { expect, test, type Page } from "@playwright/test";

// M4 visual recruitment: battlefield -> recruit -> review & deploy.
const notice = (page: Page) => ({
  alert: page.locator(".recruit-notice [role=alert]"),
  status: page.locator(".recruit-notice [role=status]"),
});

async function openRecruitment(page: Page) {
  await page.goto("/field-command.html?army=custom");
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Choose the battlefield" })).toBeVisible();
  await page.getByRole("button", { name: "Continue to recruitment" }).click();
  await expect(page.getByRole("heading", { name: "Available regiments" })).toBeVisible();
}

test("custom battle walks through battlefield, recruitment and a single deploy action", async ({ page }) => {
  await page.goto("/field-command.html?army=custom");
  const battlefield = page.getByRole("group", { name: "Battlefield" });
  await battlefield.getByRole("button", { name: /Orchard Vale/ }).click();
  await expect(battlefield.getByRole("button", { name: /Orchard Vale/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^8 regiments/ }).click();
  await expect(page.getByRole("button", { name: /^8 regiments/ })).toHaveAttribute("aria-pressed", "true");
  // Advanced options stay folded for Simple Mode players.
  await expect(page.getByLabel("Crown budget")).toBeHidden();

  await page.getByRole("button", { name: "Continue to recruitment" }).click();
  const ledger = page.locator("#army-ledger");
  await expect(ledger.locator(".recruit-limits")).toContainText("8/8 regiments");
  await expect(ledger.locator(".muster-treasury")).toContainText("crowns left");
  await expect(page.getByRole("tab", { name: "Infantry" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "Review army", exact: true }).click();
  const review = page.locator("#army-review");
  await expect(review.getByRole("heading", { name: "Order of battle" })).toBeVisible();
  await expect(review.getByText(/Orchard Vale · 8 formations per side/)).toBeVisible();
  await expect(review.getByRole("heading", { name: "Your army" })).toBeVisible();
  await expect(review.getByRole("heading", { name: "Enemy army" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Deploy Army" })).toHaveCount(1);
  await page.getByRole("button", { name: "Deploy Army" }).click();
  await expect(page.getByLabel("Orchard Vale battlefield")).toBeVisible();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeVisible();
});

test("recruitment explains blocked regiments and supports undo, clear and auto-complete", async ({ page }) => {
  await openRecruitment(page);
  const { alert, status } = notice(page);
  const ledger = page.locator("#army-ledger");
  const infantry = page.locator("#regiment-panel-0");

  // The default army is full: every card says why it cannot be recruited.
  await expect(infantry.locator(".muster-unit[data-blocked=full]").first()).toContainText("Army full");
  // Blocked cards stay pressable (aria-disabled) so they can explain the block.
  await infantry.getByRole("button", { name: /^Recruit Line infantry/ }).click({ force: true });
  await expect(alert).toContainText(/roster is full/i);

  await ledger.getByRole("button", { name: /^Remove formation 1:/ }).click();
  await expect(status).toHaveText(/^Removed /);
  await expect(ledger.locator(".recruit-limits")).toContainText("3/4 regiments");
  await infantry.getByRole("button", { name: /^Recruit Pikemen/ }).click();
  await expect(status).toHaveText("Recruited Pikemen.");
  await expect(ledger.locator(".recruit-limits")).toContainText("4/4 regiments");

  await ledger.getByRole("button", { name: "Undo" }).click();
  await expect(status).toHaveText("Undid the last change.");
  await expect(ledger.locator(".recruit-limits")).toContainText("3/4 regiments");

  // Selecting a roster slot switches cards to replacement.
  await ledger.locator(".muster-slot button[aria-pressed]").first().click();
  await expect(infantry.getByRole("button", { name: /^Replace with Pikemen/ })).toBeVisible();
  await infantry.getByRole("button", { name: /^Replace with Pikemen/ }).click();
  await expect(status).toHaveText(/^Replaced .* with Pikemen\.$/);

  await ledger.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(ledger.locator(".muster-slot-empty")).toHaveCount(4);
  await page.getByRole("tab", { name: "Artillery" }).click();
  const artillery = page.locator("#regiment-panel-3");
  const firstGun = artillery.getByRole("button", { name: /^Recruit / }).first();
  await firstGun.click();
  await expect(status).toHaveText(/^Recruited /);
  await expect(artillery.locator(".muster-unit[data-blocked=artillery]").first()).toContainText("Artillery limit (1)");
  await firstGun.click({ force: true });
  await expect(alert).toHaveText("Artillery limit reached (1). Remove or replace an artillery regiment.");

  await ledger.getByRole("button", { name: "Auto-complete" }).click();
  await expect(status).toContainText("Auto-complete recruited 3 regiments");
  await expect(ledger.locator(".recruit-limits")).toContainText("4/4 regiments");
  await expect(ledger.locator(".recruit-limits")).toContainText("1/1 artillery");
});

test("an empty army cannot deploy and the review says why", async ({ page }) => {
  await openRecruitment(page);
  await page.locator("#army-ledger").getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.locator("#army-ledger .muster-block")).toHaveText("Recruit at least one regiment.");
  await page.getByRole("button", { name: "Review army", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Recruit at least one regiment before you deploy." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Deploy Army" })).toBeDisabled();
  await page.getByRole("button", { name: "Back to recruitment" }).click();
  await expect(page.getByRole("heading", { name: "Available regiments" })).toBeVisible();
});

test("recruitment stages fit a phone without horizontal scrolling", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await page.goto("/field-command.html?army=custom");
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await width()).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: "Continue to recruitment" }).tap();
    await expect(page.locator(".mobile-army-summary")).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: "Review army", exact: true }).tap();
    await expect(page.getByRole("button", { name: "Deploy Army" })).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(390);
  } finally {
    await context.close();
  }
});
