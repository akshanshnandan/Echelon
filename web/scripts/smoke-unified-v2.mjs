import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const origin = process.env.ECHELON_DEMO_URL ?? "http://127.0.0.1:8791";
const captures = new URL("../../docs/phase39a/", import.meta.url);
await mkdir(captures, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  desktop.on("pageerror", error => errors.push(`desktop: ${error.message}`));
  await desktop.goto(origin, { waitUntil: "networkidle" });
  assert.equal(await desktop.getByRole("link", { name: /Play against AI/ }).count(), 1);
  assert.equal(await desktop.getByRole("link", { name: /Play with a friend/ }).count(), 1);
  assert.equal(await desktop.getByRole("link", { name: /Watch AI generals compete/ }).count(), 1);
  await desktop.screenshot({ path: fileURLToPath(new URL("home-desktop.png", captures)) });
  await desktop.getByRole("link", { name: /Build an army/ }).click();
  await desktop.waitForURL(/field-command\.html\?v2preview=1&army=custom/);
  assert.ok(await desktop.getByRole("option", { name: "France" }).count() >= 1);
  await desktop.screenshot({ path: fileURLToPath(new URL("v2-recruitment.png", captures)) });
  await desktop.goto(origin + "/multiplayer.html", { waitUntil: "networkidle" });
  await desktop.getByRole("button", { name: "Create private room" }).click();
  await desktop.getByText(/Room [0-9A-F]{12}/).first().waitFor();
  await desktop.screenshot({ path: fileURLToPath(new URL("multiplayer-lobby.png", captures)) });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  mobile.on("pageerror", error => errors.push(`mobile: ${error.message}`));
  await mobile.goto(origin, { waitUntil: "networkidle" });
  assert.equal(await mobile.getByRole("link", { name: /Play against AI/ }).count(), 1);
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, `mobile horizontal overflow: ${overflow}px`);
  await mobile.screenshot({ path: fileURLToPath(new URL("home-mobile.png", captures)), fullPage: true });
  await mobile.getByRole("button", { name: "Learn about Echelon" }).click();
  await mobile.getByRole("button", { name: "Research", exact: true }).waitFor({ timeout: 10000 });
  await mobile.goto(origin + "/multiplayer.html", { waitUntil: "networkidle" });
  await mobile.getByRole("button", { name: "Create private room" }).click();
  await mobile.getByText(/Room [0-9A-F]{12}/).first().waitFor();
  const lobbyOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(lobbyOverflow <= 1, `mobile lobby horizontal overflow: ${lobbyOverflow}px`);
  await mobile.screenshot({ path: fileURLToPath(new URL("multiplayer-mobile.png", captures)), fullPage: true });
  assert.deepEqual(errors, []);
  console.log("Unified browser smoke passed; desktop/mobile home and private lobby, V2 recruitment, research; no page errors");
} finally {
  await browser.close();
}
