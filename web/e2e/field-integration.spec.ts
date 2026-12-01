import { expect, test } from "@playwright/test";
import { gunzipSync } from "node:zlib";

test.use({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36" });

test("links the production Field Command entry from home, setup and replays", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Quick Battle", exact: true }).click();
  await expect(page.getByRole("button", { name: "Begin Battle" })).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Play Battle" }).click();
  await expect(page.getByRole("heading", { name: "Recruit an army" })).toBeVisible();
  await page.getByRole("link", { name: "Research Laboratory" }).click();
  await expect(page).toHaveURL(/view=lab/);
  await expect(page.getByRole("button", { name: "Research", exact: true })).toHaveClass(/nav-active/);
  await page.getByRole("button", { name: "Open Legacy Simulators", exact: true }).click();
  await expect(page.getByRole("link", { name: "Play Field Command" })).toHaveAttribute("href", "./field-command.html");
  await page.getByRole("button", { name: "Replays", exact: true }).click();
  await page.getByRole("link", { name: "Open Field Command replay" }).click();
  await expect(page.getByLabel("Open Replay")).toBeVisible();
  await expect(page).toHaveURL(/field-command\.html#replay-upload$/);
});

test("uses the main site's consent choice for Field Command", async ({ page }) => {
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
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(seen).toHaveLength(0);
  await page.goto("/?view=privacy");
  await page.getByRole("region", { name: "Privacy and analytics" }).getByRole("button", { name: "Enable analytics" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("echelon-analytics"))).toBe("on");
  await page.goto("/field-command.html?quick=1");
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await expect.poll(() => seen.map(event => event.event), { timeout: 15_000 }).toEqual(expect.arrayContaining([
    "field_draft_completed", "field_speed_selected", "battle_started",
  ]));
  const speed = seen.find(event => event.event === "field_speed_selected")?.properties;
  expect(speed).toMatchObject({ mode: "field_command", speed: 4, battle_size: 4 });
  expect(speed).not.toHaveProperty("$current_url");
});
