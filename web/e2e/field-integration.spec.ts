import { expect, test } from "@playwright/test";

test("production Field Command ignores the experimental preview query", async ({ page }) => {
  await page.goto("/field-command.html?quick=1&v2preview=1");
  await expect(page.getByText("V2 tactical preview", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bayonet", exact: true })).toHaveCount(0);
});
import { gunzipSync } from "node:zlib";

test.use({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36" });

test("links the production Field Command entry from home, setup and replays", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://playechelon.org/");
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", "https://playechelon.org/launch/echelon-og.jpg");
  const playChoice = page.getByRole("dialog", { name: "Choose your battle" });
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("button", { name: "Play", exact: true }).click();
  await playChoice.getByRole("link", { name: "Quick Battle", exact: true }).click();
  await page.getByRole("button", { name: "Continue to deployment" }).click();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeVisible();
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("button", { name: "Play", exact: true }).click();
  await playChoice.getByRole("link", { name: "Custom Battle" }).click();
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://playechelon.org/field-command.html");
  const fieldNav = page.getByRole("navigation", { name: "Echelon", exact: true });
  await expect(fieldNav.getByRole("link", { name: "Play", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(fieldNav.getByRole("link", { name: "Replays", exact: true })).toHaveAttribute("href", "./?view=replays");
  await fieldNav.getByRole("link", { name: "Research", exact: true }).click();
  await expect(page).toHaveURL(/view=lab/);
  const siteNav = page.getByRole("navigation", { name: "Echelon", exact: true });
  await expect(siteNav.getByRole("link", { name: "Research", exact: true })).toHaveAttribute("aria-current", "page");
  await page.goto("/?view=lab&tab=experiments");
  await page.getByRole("button", { name: "Open Legacy Simulators", exact: true }).click();
  await expect(page.getByRole("link", { name: "Play Field Command" })).toHaveAttribute("href", "./field-command.html");
  await siteNav.getByRole("link", { name: "Replays", exact: true }).click();
  await page.getByRole("link", { name: "Open Field Command replay" }).click();
  await expect(page.getByLabel("Open Replay")).toBeVisible();
  await expect(page).toHaveURL(/field-command\.html#replay-upload$/);
});

test("uses the main site's consent choice for Field Command", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 80);
    window.cancelAnimationFrame = id => window.clearTimeout(id);
  });
  const api = await page.request.get("/api/config");
  const config = await api.json();
  await page.route("**/api/config", route => route.fulfill({ json: {
    ...config, analytics: { token: "public-test-token", host: "https://us.i.posthog.com" },
  } }));
  const seen: Record<string, unknown>[] = [];
  await page.route("https://us.i.posthog.com/**", async route => {
    const request = route.request();
    if (request.method() === "POST") {
      const body = request.postDataBuffer();
      if (body) try {
        const compression = new URL(request.url()).searchParams.get("compression");
        const encoded = new URLSearchParams(body.toString()).get("data");
        const json = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body).toString()
          : encoded || compression === "base64" ? Buffer.from(encoded ?? body.toString(), "base64").toString() : body.toString();
        const value = JSON.parse(json);
        if (value.event) seen.push(value);
        else if (Array.isArray(value.batch)) seen.push(...value.batch);
      } catch { /* Non-event payload. */ }
    }
    await route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, json: { status: 1 } });
  });
  await page.goto("/field-command.html?quick=1");
  await page.getByRole("button", { name: "Continue to deployment" }).click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(seen).toHaveLength(0);
  await page.goto("/?view=privacy");
  await page.getByRole("region", { name: "Privacy and analytics" }).getByRole("button", { name: "Enable analytics" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("echelon-analytics"))).toBe("on");
  await page.goto("/field-command.html?quick=1");
  await page.getByRole("button", { name: "Continue to deployment" }).click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await expect.poll(() => seen.map(event => event.event), { timeout: 15_000 }).toEqual(expect.arrayContaining([
    "page_view", "field_draft_completed", "field_speed_selected", "battle_started",
  ]));
  const speed = seen.find(event => event.event === "field_speed_selected")?.properties;
  expect(speed).toMatchObject({ mode: "field_command", speed: 4, battle_size: 4 });
  expect(speed).not.toHaveProperty("$current_url");
  await page.clock.runFor(57_000);
  await expect(page.getByText(/After-action report/)).toBeVisible();
  const replay = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Replay" }).click();
  expect((await replay).suggestedFilename()).toBe("field-command-replay.json");
  await page.getByRole("button", { name: "Rematch" }).click();
  await expect.poll(() => seen.map(event => event.event)).toEqual(expect.arrayContaining([
    "battle_completed", "replay_downloaded", "field_rematch",
  ]));

  await page.goto("/field-command.html");
  await page.getByRole("button", { name: "Field Training" }).click();
  await page.getByRole("button", { name: "Continue to deployment" }).click();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: /1\. Line infantry/ }).click();
  const canvas = (await page.getByLabel("Crossroads battlefield").boundingBox())!;
  const scale = Math.min(canvas.width / 108, canvas.height / 64);
  await page.mouse.click(canvas.x + (canvas.width - 108 * scale) / 2 + 96 * scale,
    canvas.y + (canvas.height - 64 * scale) / 2 + 12.8 * scale, { button: "right" });
  await page.getByRole("button", { name: "Finish training" }).click();
  await expect.poll(() => seen.filter(event => event.event === "field_tutorial").map(event => event.properties))
    .toEqual(expect.arrayContaining([expect.objectContaining({ kind: "started" }), expect.objectContaining({ kind: "completed" })]));

  await page.goto("/?view=privacy");
  await page.getByRole("button", { name: "Turn analytics off" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("echelon-analytics"))).toBe("off");
  await page.goto("/field-command.html?quick=1");
  await page.getByRole("button", { name: "Continue to deployment" }).click();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  expect(seen.filter(event => event.event === "battle_started")).toHaveLength(2);
});
