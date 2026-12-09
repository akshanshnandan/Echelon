// Private multiplayer captures for M7: a host and a guest in two browser contexts play a real
// server-authoritative match on the unified preview server.
//   node scripts/capture-phase40b-multiplayer.mjs [outdir]   (unified server on :8791)
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.ECHELON_BASE_URL ?? "http://127.0.0.1:8791";
const out = resolve(process.argv[2] ?? resolve(import.meta.dirname, "../../docs/phase40b/multiplayer"));
const mode = process.env.ECHELON_INTERFACE_MODE ?? "simple";
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const wait = ms => new Promise(done => setTimeout(done, ms));

async function seat(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(value => localStorage.setItem("echelon-interface-mode", value), mode);
  return context.newPage();
}
const shoot = async (page, name) => { await page.screenshot({ path: resolve(out, `${name}.png`) }); console.log(name); };

const host = await seat({ width: 1920, height: 1080 });
await host.goto(`${base}/multiplayer.html`);
await host.getByRole("button", { name: "Create private room" }).waitFor();
await shoot(host, "landing-1920");
await host.getByRole("button", { name: "Create private room" }).click();
await host.getByRole("heading", { name: "Battle room" }).waitFor();
const invite = await host.getByRole("link", { name: "Invitation link" }).getAttribute("href");

const guest = await seat({ width: 390, height: 844 });
await guest.goto(new URL(invite, base).href);
await guest.getByRole("button", { name: "Join room" }).click();
await guest.getByRole("heading", { name: "Battle room" }).waitFor();
await wait(1200);
await shoot(host, "lobby-1920");
await shoot(guest, "lobby-mobile");

await host.getByRole("button", { name: "Ready to fight" }).click();
await guest.getByRole("button", { name: "Ready to fight" }).click();
await host.getByRole("button", { name: "Start match" }).click();
await host.locator(".online-battle canvas").waitFor();
await guest.locator(".online-battle canvas").waitFor();
await wait(1500);
// Both commanders send their whole army at the centre so the capture shows a real engagement.
for (const page of [host, guest]) {
  await page.getByRole("button", { name: "Select all" }).click();
  const box = await page.locator(".online-battle canvas").boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
}
await wait(5000);
await host.getByRole("button", { name: /^1\./ }).first().click().catch(() => {});
await wait(9000);
await shoot(host, "battle-1920");
await shoot(guest, "battle-mobile");
await host.setViewportSize({ width: 1280, height: 720 });
await wait(1500);
await shoot(host, "battle-1280");
await browser.close();
