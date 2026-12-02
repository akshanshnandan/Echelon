import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const folder = resolve("node_modules/.cache/cinematic");
const url = process.env.FIELD_URL ?? "http://127.0.0.1:4199/field-command.html";
await mkdir(folder, { recursive: true });
const browser = await chromium.launch();
try {
  const viewport = { width: 1440, height: 900 };
  async function muster(page) {
    await page.goto(url);
    await page.getByLabel("Battle size").selectOption("15");
    await page.getByRole("button", { name: "1. Line infantry", exact: true }).click();
    await page.getByRole("button", { name: /Pikemen.*Stops mounted charges/ }).click();
  }
  const hudViewport = { width: 1920, height: 1080 };
  const hudContext = await browser.newContext({ viewport: hudViewport, recordVideo: { dir: folder, size: hudViewport } });
  const hud = await hudContext.newPage();
  await muster(hud);
  await hud.getByRole("button", { name: "Deploy Army" }).click();
  await hud.getByRole("button", { name: "Dismiss battle guidance" }).click();
  await hud.getByLabel("Battle speed").selectOption("4");
  await hud.getByRole("button", { name: "Begin Battle" }).click();
  await hud.getByRole("button", { name: "Select all" }).click();
  const field = await hud.getByLabel("Crossroads battlefield").boundingBox();
  await hud.mouse.click(field.x + field.width / 2, field.y + field.height / 2, { button: "right" });
  await hud.waitForTimeout(6200);
  const hudVideo = hud.video();
  await hudContext.close();
  await hudVideo.saveAs(resolve(folder, "hud.webm"));

  if (!process.env.CINEMATIC_HUD_ONLY) {
    const draftContext = await browser.newContext({ viewport, recordVideo: { dir: folder, size: viewport } });
    const draft = await draftContext.newPage();
    await muster(draft);
    await draft.waitForTimeout(3100);
    const draftVideo = draft.video();
    await draftContext.close();
    await draftVideo.saveAs(resolve(folder, "draft.webm"));

    const page = await browser.newPage({ viewport });
    await page.clock.install();
    await muster(page);
    await page.evaluate(() => {
      window.requestAnimationFrame = draw => window.setTimeout(() => draw(performance.now()), 80);
      window.cancelAnimationFrame = clearTimeout;
    });
    await page.getByRole("button", { name: "Deploy Army" }).click();
    const bounds = await page.getByLabel("Crossroads battlefield").boundingBox();
    const scale = Math.min(bounds.width / 152, bounds.height / 106);
    const map = (x, y) => ({ x: bounds.x + (bounds.width - 152 * scale) / 2 + x * scale,
      y: bounds.y + (bounds.height - 106 * scale) / 2 + y * scale });
    const select = async (low, high) => {
      const from = map(7, low), to = map(36, high);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y);
      await page.mouse.up();
    };
    const order = (x, y) => { const point = map(x, y); return page.mouse.click(point.x, point.y, { button: "right" }); };
    await select(36, 71);
    await order(26, 54);
    await page.getByLabel("Battle speed").selectOption("4");
    await page.getByRole("button", { name: "Begin Battle" }).click();
    for (const [low, high, x, y] of [[6, 36, 74, 45], [36, 71, 78, 55], [71, 102, 75, 64]]) {
      await select(low, high);
      await order(x, y);
    }
    await page.clock.runFor(68_000);
    await page.getByText(/After-action report/).waitFor();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Replay" }).click();
    await (await downloaded).saveAs(resolve(folder, "recording.json"));
  }
} finally {
  await browser.close();
}
