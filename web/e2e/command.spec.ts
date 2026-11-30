import { test, expect } from "@playwright/test";

test("opt-in trusted PPO opponents are labeled and play Command skirmishes", async ({ page, request }) => {
  const config=await (await request.get("/api/config")).json() as {command_opponents?:string[]};
  test.skip(!config.command_opponents?.includes("ppo_b_seed1"),"Optional ONNX runtime is disabled");
  for (const code of ["ppo_b_seed1","ppo_fixed_seed1_50k","ppo_mixed_seed1_50k"]) {
    expect(config.command_opponents).toContain(code);
    await page.goto("/");
    await page.getByRole("button",{name:"Play Echelon"}).click();
    await page.getByLabel("Opponent").selectOption(code);
    await expect(page.getByText(/Trained neural policy/)).toBeVisible();
    await page.getByRole("button",{name:/Begin battle/}).click();
    await expect(page.locator("svg[aria-label='Command battlefield']")).toBeVisible();
    await expect(page.getByText("COMMAND MODE",{exact:false})).toBeVisible();
  }
});

test("Command setup, orders, clock, and pause", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play Echelon" }).click();
  await page.getByRole("button", { name: /Command Real-time battlefield/ }).click();
  await page.getByLabel("Battlefield map").selectOption("ridge_forest");
  await page.getByRole("button", { name: /Begin battle/ }).click();
  await expect(page.getByText("COMMAND MODE", { exact: false })).toBeVisible();
  await expect(page.locator("svg[aria-label='Command battlefield']")).toBeVisible();
  await page.locator("svg[aria-label='Command battlefield'] [data-unit-id]").first().click();
  await expect(page.getByText("B1 · infantry")).toBeVisible();
  await page.getByRole("button", { name: "HOLD", exact: true }).click();
  await expect(page.getByText(/HOLD · HP/)).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await page.getByLabel("Simulation speed").selectOption("2");
  await page.locator("svg[aria-label='Command battlefield'] [data-unit-id]").nth(1).click();
  await page.locator("svg[aria-label='Command battlefield']").click({ position: { x: 500, y: 350 } });
  await page.getByRole("button", { name: "Resume" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "../docs/phase11_command_battle.png", fullPage: true });
});

test("Command tap controls fit a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Play Echelon" }).click();
  await page.getByRole("button", { name: /Command Real-time battlefield/ }).click();
  await page.getByRole("button", { name: /Begin battle/ }).click();
  const field = page.locator("svg[aria-label='Command battlefield']");
  await field.locator("[data-unit-id]").first().click();
  await expect(page.getByText("B1 · infantry")).toBeVisible();
  await field.click({ position: { x: 180, y: 140 } });
  await expect(page.getByText(/MOVE · HP/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("archived AI duel plays from version 5 recording", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Replays" }).click();
  await page.getByRole("button", { name: "Open recorded AI duel" }).click();
  await expect(page.getByText(/command-general-balanced \(Blue\) vs command-cem-seed0-gen5/)).toBeVisible();
  await expect(page.locator("svg[aria-label='Command battlefield']")).toBeVisible();
  await page.getByRole("button", { name: "Play Command replay" }).click();
  await expect(page.getByText("Recorded events")).toBeVisible();
  await page.screenshot({ path: "../docs/phase17_ai_duel_replay.png", fullPage: true });
});

test("Command control groups and keyboard orders", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button",{name:"Play Echelon"}).click();
  await page.getByRole("button",{name:/Begin battle/}).click();
  await page.getByRole("button",{name:"Got it"}).click();
  const first=page.getByRole("navigation",{name:"Friendly formations"}).getByRole("button",{name:/B1 INF/});
  await first.click();
  await page.keyboard.press("Shift+1");
  await expect(page.getByRole("button",{name:/Group 1: recall 1 formations/})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(first).toHaveAttribute("aria-pressed","false");
  await page.keyboard.press("1");
  await expect(first).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("a");
  await expect(page.getByRole("button",{name:"ATTACK",exact:true})).toHaveClass(/active/);
  const ordered=page.waitForResponse((response)=>response.url().endsWith("/orders")&&response.request().method()==="POST");
  await page.keyboard.press("h");
  expect((await ordered).status()).toBe(200);
  await expect(page.getByText(/HOLD · HP/)).toBeVisible();
  await page.locator(".war-header h1").click();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button",{name:"Resume"})).toBeVisible();
  await page.screenshot({path:"../docs/phase18_command_hud.png",fullPage:true});
});
