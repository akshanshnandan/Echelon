import { expect, test, type Browser, type Page } from "@playwright/test";

// M-A5 (battlefield-3d): the 3D battlefield in online battles, for both players and a spectator.
// Needs the online server with spectators (ECHELON_MULTIPLAYER_SEAMLESS=1) behind the dev server's
// /api/multiplayer proxy, so it runs only when asked: ECHELON_ONLINE_3D_TEST=1. Presentation only:
// orders go through the normal online path, and nothing here depends on or changes battle rules.
test.skip(process.env.ECHELON_ONLINE_3D_TEST !== "1", "Needs a seamless online server (ECHELON_ONLINE_3D_TEST=1)");

type Probe = { rig: { pose: { yaw: number; pitch: number; distance: number } };
  frame?: { phase: string; units: { id: number; side: string; x: number; y: number; alive: boolean | number }[] };
  toClient(x: number, y: number, lift?: number): { x: number; y: number; visible: boolean } };
declare global { interface Window { __echelon3d?: Probe } }

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(`${page.url()}: ${error.message}`));
  return errors;
}
/** Smallest angle between two yaws (radians). */
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const pose = (page: Page) => page.evaluate(() => window.__echelon3d!.rig.pose);
async function ready3d(page: Page, label: string, timeout = 30_000) {
  await expect(page.getByLabel(label)).toHaveAttribute("data-renderer", "3d", { timeout });
  await page.waitForFunction(() => !!window.__echelon3d?.frame, undefined, { timeout });
}
/** Opens the header's View menu (camera presets and the Graphics setting) if it is closed. */
async function viewMenu(page: Page) {
  const menu = page.getByRole("group", { name: "View options" });
  if (!(await menu.evaluate(element => (element as HTMLDetailsElement).open))) await menu.locator("summary").click();
}

test("online players see the 3D battlefield, pick and order through it", async ({ browser, page }) => {
  test.setTimeout(360_000);
  const started = Date.now(), mark = (label: string) => console.log(`[online-3d] ${((Date.now() - started) / 1000).toFixed(1)}s ${label}`);
  const errors = collectErrors(page);
  await page.goto("/multiplayer.html?renderer=3d-low");
  await page.getByRole("button", { name: "Create private room" }).click();
  await expect(page.getByRole("heading", { name: "Battle room" })).toBeVisible();
  const invite = new URL((await page.getByRole("link", { name: "Invitation link" }).getAttribute("href"))!, page.url());
  const code = invite.searchParams.get("room")!;
  invite.searchParams.set("renderer", "3d-low");
  const guestContext = await (browser as Browser).newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const guest = await guestContext.newPage();
    errors.push(...collectErrors(guest));
    await guest.goto(invite.href);
    await guest.getByRole("button", { name: "Join room" }).click();
    await expect(guest.getByRole("heading", { name: "Battle room" })).toBeVisible();
    await page.getByRole("button", { name: "Ready to fight" }).click();
    await guest.getByRole("button", { name: "Ready to fight" }).click();
    await expect(page.getByRole("button", { name: "Start match" })).toBeEnabled();
    await page.getByRole("button", { name: "Start match" }).click();

    // Issue the live order before loading and exercising a second WebGL context.
    // On software WebGL, opening that context can outlast an entire match.
    await ready3d(page, "Multiplayer battlefield");
    await page.getByRole("button", { name: "Select all" }).click();
    const before = await page.evaluate(() => window.__echelon3d!.frame!.units.filter(u => u.side === "blue" && u.alive).reduce((s, u) => s + u.x, 0));
    const ahead = await page.evaluate(() => {
      const view = window.__echelon3d!, own = view.frame!.units.filter(u => u.side === "blue" && u.alive);
      const x = own.reduce((s, u) => s + u.x, 0) / own.length, y = own.reduce((s, u) => s + u.y, 0) / own.length;
      return view.toClient(x + 14, y);
    });
    expect(ahead.visible).toBe(true);
    await page.mouse.click(ahead.x, ahead.y, { button: "right" });
    await expect.poll(() => page.evaluate(() => window.__echelon3d!.frame!.units.filter(u => u.side === "blue" && u.alive).reduce((s, u) => s + u.x, 0)),
      { timeout: 45_000 }).toBeGreaterThan(before + 2);
    mark("blue order moved the army");
    await page.keyboard.press("Escape");

    // Each player's 3D camera opens behind their own army, looking at the enemy: Blue (west)
    // looks east, Red (east) looks west.
    for (const [player, own] of [[page, "blue"], [guest, "red"]] as const) {
      await ready3d(player, "Multiplayer battlefield");
      mark(`${own} 3D ready`);
      await player.waitForTimeout(400);
      const opening = await pose(player);
      expect(turn(opening.yaw, own === "blue" ? Math.PI : 0)).toBeLessThan(0.35);
      // Picking: clicking one of your regiments on the 3D ground selects it (the inspection opens).
      // The regiment nearest the middle of the battlefield canvas, clear of the HUD panels.
      const box = (await player.getByLabel("Multiplayer battlefield").boundingBox())!;
      const at = await player.evaluate(([side, cx, cy]) => {
        const view = window.__echelon3d!;
        return view.frame!.units.filter(u => u.side === side && u.alive).map(u => view.toClient(u.x, u.y, 0.6))
          .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
      }, [own, box.x + box.width / 2, box.y + box.height / 2] as const);
      expect(at.visible).toBe(true);
      await expect(player.getByText("Select a formation to inspect it.")).toBeVisible();
      await player.mouse.click(at.x, at.y);
      await expect(player.getByText("Select a formation to inspect it.")).toHaveCount(0);
      await viewMenu(player);
      await expect(player.getByRole("button", { name: "Follow" })).toBeEnabled();
      // Reset view returns to the opening view after the camera has been turned (the glide is
      // time-stepped per frame, so wait for it to settle on a loaded machine).
      await player.getByRole("button", { name: "Rotate left" }).click();
      await player.getByRole("button", { name: "Reset view" }).click();
      await expect.poll(async () => turn((await pose(player)).yaw, opening.yaw), { timeout: 15_000 }).toBeLessThan(0.08);
    }

    mark("players picked and reset");
  } finally { await guestContext.close(); }
  expect(errors).toEqual([]);
});

test("spectator sees a read-only delayed 3D battlefield and can switch to 2D", async ({ browser, page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await page.goto("/multiplayer.html?renderer=2d");
  await page.getByRole("button", { name: "Create private room" }).click();
  const invite = new URL((await page.getByRole("link", { name: "Invitation link" }).getAttribute("href"))!, page.url());
  const code = invite.searchParams.get("room")!;
  const guestContext = await (browser as Browser).newContext();
  const watchContext = await (browser as Browser).newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const guest = await guestContext.newPage();
    errors.push(...collectErrors(guest));
    await guest.goto(invite.href);
    await guest.getByRole("button", { name: "Join room" }).click();
    await page.getByRole("button", { name: "Ready to fight" }).click();
    await guest.getByRole("button", { name: "Ready to fight" }).click();
    await page.getByRole("button", { name: "Start match" }).click();

    // Keep player views in 2D so software WebGL does not consume the match before the spectator loads.
    const watcher = await watchContext.newPage();
    errors.push(...collectErrors(watcher));
    await watcher.goto(`/multiplayer.html?spectate=${code}&renderer=3d-low`);
    await ready3d(watcher, "Spectated battlefield", 90_000);
    const neutral = await pose(watcher);
    expect(turn(neutral.yaw, Math.PI / 2)).toBeLessThan(0.05);
    const sides = await watcher.evaluate(() => {
      const view = window.__echelon3d!, mean = (side: string) => {
        const list = view.frame!.units.filter(u => u.side === side && u.alive).map(u => view.toClient(u.x, u.y));
        return list.reduce((s, p) => s + p.x, 0) / list.length;
      };
      return { blue: mean("blue"), red: mean("red") };
    });
    expect(sides.blue).toBeLessThan(sides.red);
    await expect(watcher.getByRole("button", { name: "Select all" })).toHaveCount(0);
    await viewMenu(watcher);
    await watcher.getByRole("button", { name: "Overhead" }).click();
    await expect.poll(async () => (await pose(watcher)).pitch, { timeout: 15_000 }).toBeGreaterThan(1.3);
    await watcher.getByRole("button", { name: "Reset view" }).click();
    await expect.poll(async () => turn((await pose(watcher)).yaw, Math.PI / 2) + Math.abs((await pose(watcher)).pitch - 0.66),
      { timeout: 15_000 }).toBeLessThan(0.05);
    await watcher.getByLabel("Graphics").selectOption("2d");
    await expect(watcher.getByLabel("Spectated battlefield")).not.toHaveAttribute("data-renderer", "3d");
  } finally { await guestContext.close(); await watchContext.close(); }
  expect(errors).toEqual([]);
});
