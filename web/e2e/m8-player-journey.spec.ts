import { expect, test, type Browser, type Page } from "@playwright/test";

// M8 release-candidate player journeys (master prompt Part 13), run against the
// unified preview server: the build intended for staging. Presentation checks
// only; no assertion here depends on, or changes, battle rules.
test.skip(process.env.ECHELON_UNIFIED_PREVIEW_TEST !== "1", "Runs against the unified preview server");

const viewports = [
  { name: "1920", width: 1920, height: 1080 },
  { name: "1440", width: 1440, height: 900 },
  { name: "1280", width: 1280, height: 720 },
  { name: "mobile", width: 390, height: 844, touch: true },
  { name: "landscape", width: 844, height: 390, touch: true },
];

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(`${page.url()}: ${error.message}`));
  return errors;
}

async function quiet(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("field-briefing-dismissed", "true");
    localStorage.setItem("field-guidance-dismissed", "true");
  });
}

const canvasCentre = async (page: Page, label: string) => {
  const box = (await page.getByLabel(label).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Relative luminance of a computed CSS colour, 0 (black) to 1 (white). */
const luminance = (rgb: string) => {
  const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map(value => {
    const channel = Number(value) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test("journeys 1-6, 13, 14: Quick Battle from home to a finished, understood and replayed battle", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await quiet(page);
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Echelon" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("dialog", { name: "Choose your battle" }).getByRole("link", { name: "Quick Battle" }).click();
  await expect(page).toHaveURL(/field-command\.html\?.*v2preview=1/);

  // Victory condition is on screen before the first order.
  await expect(page.getByText(/Objective:/).first()).toBeVisible();
  await page.getByRole("button", { name: "Begin Battle" }).click();

  // Journey 2: select a formation and move it.
  await page.locator(".battle-regiment").first().click();
  await expect(page.locator(".battle-regiment").first()).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Select all" }).click();
  const centre = await canvasCentre(page, "Crossroads battlefield");
  await page.mouse.click(centre.x, centre.y, { button: "right" });
  await page.clock.runFor(2_000);
  await expect(page.getByText("That order is unavailable here.")).toHaveCount(0);
  await expect(page.locator(".battle-regiment").filter({ hasText: "Moving" }).first()).toBeVisible();

  // Journey 3: the Attack order asks for a target.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await expect(page.getByRole("button", { name: "Attack", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".field-message")).toHaveText("Choose an enemy formation to attack.");
  await page.keyboard.press("Escape");

  // Journeys 5-6: finish the battle on the fast clock and read the result.
  await page.getByLabel("Battle speed").selectOption("4");
  for (let i = 0; i < 30 && !(await page.getByText(/After-action report/).count()); i++) await page.clock.runFor(15_000);
  await expect(page.getByText(/After-action report/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: /^(Victory|Defeat|Draw)$/ })).toBeVisible();
  await expect(page.locator(".after-action-reason")).not.toBeEmpty();
  for (const name of ["Rematch", "Change army", "Watch Replay"])
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();

  // Journey 13: watch the battle's replay, then return to the report.
  await page.getByRole("button", { name: "Watch Replay" }).click();
  await expect(page.getByLabel("Replay position")).toBeVisible();
  await page.clock.runFor(3_000);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Report", exact: true }).click();
  await expect(page.getByText(/After-action report/)).toBeVisible();

  // Journey 14: home again.
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("active battle: leave confirmation is legible and both exits are guarded", async ({ page }) => {
  const errors = collectErrors(page);
  await quiet(page);
  await page.goto("/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();

  await page.getByRole("button", { name: "Echelon home" }).click();
  const dialog = page.getByRole("dialog", { name: "Leave the battlefield?" });
  await expect(dialog).toBeVisible();
  const leave = dialog.getByRole("link", { name: "Return to Echelon" });
  // Regression: battle link styling once painted this label gold on parchment. The primary exit is
  // now gold leaf on crimson leather, so check the contrast against its own painted background.
  const [text, ground] = await leave.evaluate(element => {
    let node: Element | null = element;
    let background = "rgba(0, 0, 0, 0)";
    while (node && /rgba\(\d+, \d+, \d+, 0\)|transparent/.test(background)) {
      background = getComputedStyle(node).backgroundColor;
      node = node.parentElement;
    }
    return [getComputedStyle(element).color, background];
  });
  const [light, dark] = [luminance(text), luminance(ground)].sort((a, b) => b - a);
  expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(4.5);
  await dialog.getByRole("button", { name: "Stay in battle" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".field-battle")).toBeVisible();

  // The menu's exit to army selection also asks first during a battle.
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Change army", exact: true }).click();
  await expect(dialog).toContainText("army selection");
  await dialog.getByRole("button", { name: "Change army", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Recruit an army|Select a battle/ }).first()).toBeVisible();

  await page.goto("/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: "Echelon home" }).click();
  await leave.click();
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("journeys 7 and 15: recruit a custom army, deploy it and switch interface modes", async ({ page }) => {
  const errors = collectErrors(page);
  await quiet(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("dialog", { name: "Choose your battle" }).getByRole("link", { name: "Custom Battle" }).click();
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toBeVisible();
  await page.getByRole("button", { name: "Continue to recruitment" }).click();
  await page.getByRole("button", { name: "Review army", exact: true }).click();
  await page.getByRole("button", { name: "Deploy Army" }).click();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeVisible();

  const deck = page.locator(".battle-command-deck");
  await expect(deck).toHaveAttribute("data-interface-mode", "simple");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Commander Mode" }).click();
  await expect(deck).toHaveAttribute("data-interface-mode", "commander");
  await page.getByRole("button", { name: "Commander Mode" }).click();
  await expect(deck).toHaveAttribute("data-interface-mode", "simple");
  expect(errors).toEqual([]);
});

test("journeys 8, 9: a private room is created, joined from a second browser and fought to a result", async ({ browser, page }) => {
  test.setTimeout(360_000);
  const errors = collectErrors(page);
  await page.goto("/multiplayer.html");
  await page.getByRole("button", { name: "Create private room" }).click();
  await expect(page.getByRole("heading", { name: "Battle room" })).toBeVisible();
  const invite = await page.getByRole("link", { name: "Invitation link" }).getAttribute("href");
  const guestContext = await (browser as Browser).newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const guest = await guestContext.newPage();
    errors.push(...collectErrors(guest));
    await guest.goto(invite!);
    await guest.getByRole("button", { name: "Join room" }).click();
    await expect(guest.getByRole("heading", { name: "Battle room" })).toBeVisible();
    await page.getByRole("button", { name: "Ready to fight" }).click();
    await guest.getByRole("button", { name: "Ready to fight" }).click();
    await expect(page.getByRole("button", { name: "Start match" })).toBeEnabled();
    await page.getByRole("button", { name: "Start match" }).click();

    for (const player of [page, guest]) {
      await expect(player.getByLabel("Multiplayer battlefield")).toBeVisible();
      await player.getByRole("button", { name: "Select all" }).click();
      const centre = await canvasCentre(player, "Multiplayer battlefield");
      await player.mouse.click(centre.x, centre.y, { button: "right" });
    }
    // Server-authoritative real time: a 4v4 ends by objective, rout or the 175 s limit.
    for (const player of [page, guest])
      await expect(player.getByText(/After-action report/)).toBeVisible({ timeout: 240_000 });
    await expect(page.getByRole("button", { name: "Return both players to lobby" })).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download verified replay" }).click();
    expect((await download).suggestedFilename()).toMatch(/\.json$/);
  } finally { await guestContext.close(); }
  expect(errors).toEqual([]);
});

test("journeys 10-12: Arena battle, AI model information and the Research Lab", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await page.goto("/experimental/battlefield/?arena=v2");
  await expect(page.getByRole("heading", { name: "The V2 Arena" })).toBeVisible();
  const nav = page.getByRole("navigation").first();
  await expect(nav.getByRole("link", { name: "AI Arena" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Research" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Build" })).toHaveCount(0);
  // The Arena shares a small per-IP request budget with other suites: retry politely when busy.
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.locator("#run").click();
    await expect(page.locator("#status")).toContainText(/Verified battle replay|busy|limit|try again/i, { timeout: 45_000 });
    if ((await page.locator("#status").textContent())?.includes("Verified battle replay")) break;
    await page.waitForTimeout(15_000);
  }
  await expect(page.locator("#status")).toContainText("Verified battle replay");
  await page.locator("#scrub").evaluate((element: HTMLInputElement) => {
    element.value = String(Math.min(300, Number(element.max) - 1));
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#pause")).toHaveText("Play");
  await page.getByRole("link", { name: "Echelon" }).first().click();
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();

  await page.goto("/?view=lab&tab=overview");
  await expect(page.getByRole("button", { name: "AI Overview" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Model registry" }).click();
  await expect(page.getByRole("button", { name: "Model registry" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Research Lab" }).click();
  await expect(page.getByRole("button", { name: "Research Lab" })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("journey 13 (archive) and 14: sample replays play, and the wordmark returns home from every section", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/?view=replays");
  await expect(page.getByRole("heading", { level: 1, name: "Replays" })).toBeVisible();
  await page.getByText("Watch a sample battle", { exact: true }).click();
  await page.getByText("Open Classic sample", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Play replay" })).toBeVisible();
  await page.getByRole("button", { name: "Play replay" }).click();
  await expect(page.getByRole("button", { name: "Pause replay" })).toBeVisible();

  for (const path of ["/?view=replays", "/?view=lab&tab=overview", "/field-command.html?v2preview=1", "/multiplayer.html"]) {
    await page.goto(path);
    await page.getByRole("link", { name: /^Echelon( home)?$/ }).first().click();
    await expect(page.getByRole("navigation", { name: "Main menu" }), path).toBeVisible();
  }
  // Play links keep the staging rules (V2 preview) wherever they appear.
  await page.goto("/?view=replays");
  await expect(page.getByRole("navigation", { name: "Echelon", exact: true }).getByRole("link", { name: "Play", exact: true })).toHaveAttribute("href", /v2preview=1/);
  await page.goto("/field-command.html?v2preview=1");
  const fieldNav = page.getByRole("navigation", { name: "Echelon", exact: true });
  for (const name of ["Play", "Multiplayer", "AI Arena", "Replays", "Research"])
    await expect(fieldNav.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(fieldNav.getByRole("link", { name: "Play", exact: true })).toHaveAttribute("href", /v2preview=1/);
  expect(errors).toEqual([]);
});

for (const viewport of viewports) {
  test(`every main surface fits a ${viewport.width}x${viewport.height} viewport without errors`, async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport, hasTouch: !!viewport.touch });
    const page = await context.newPage();
    const errors = collectErrors(page);
    await quiet(page);
    try {
      for (const path of ["/", "/field-command.html?v2preview=1", "/field-command.html?v2preview=1&army=custom",
        "/field-command.html?v2preview=1&quick=1", "/multiplayer.html", "/experimental/battlefield/?arena=v2",
        "/?view=lab&tab=overview", "/?view=lab&tab=experiments", "/?view=replays"]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width, `${path} horizontal overflow`).toBeLessThanOrEqual(viewport.width);
      }
      // In battle the playfield keeps most of the screen.
      await page.goto("/field-command.html?v2preview=1&quick=1");
      const box = (await page.getByLabel("Crossroads battlefield").boundingBox())!;
      expect(box.width * box.height).toBeGreaterThan(viewport.width * viewport.height * 0.45);
    } finally { await context.close(); }
    expect(errors).toEqual([]);
  });
}
