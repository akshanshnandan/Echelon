import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const base = process.env.ECHELON_DEMO_URL ?? "http://127.0.0.1:4190";
// ECHELON_DEMO_QUERY="?transport=ws" opens the host page on the WebSocket transport (PROTOCOL.md §9).
const query = process.env.ECHELON_DEMO_QUERY ?? "";
const work = "../runs/multiplayer" + (process.env.ECHELON_DEMO_TAG ? "-" + process.env.ECHELON_DEMO_TAG : "");
const output = "../docs/phase37a";
const raw = { dir: work, size: { width: 960, height: 800 } };
const capture = !process.argv.includes("--no-video");
await mkdir(work, { recursive: true });
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const [blue, red] = await Promise.all([browser.newContext({ viewport: raw.size, ...(capture ? { recordVideo: raw } : {}) }),
  browser.newContext({ viewport: raw.size, ...(capture ? { recordVideo: raw } : {}) })]);
const [host, guest] = await Promise.all([blue.newPage(), red.newPage()]);
const replayPath = work + "/demo-replay.json";
const errors = [];
for (const page of [host, guest]) page.on("pageerror", error => errors.push(error.message));
// Right-click orders the selection (left-click on open ground clears it, as in single player).
async function clickPoint(page, x, y) {
  const box = await page.locator("canvas:not(.battlefield-preview)").boundingBox();
  const scale = Math.min(box.width / 108, box.height / 64);
  await page.mouse.click(box.x + box.width / 2 + (x - 54) * scale, box.y + box.height / 2 + (y - 32) * scale, { button: "right" });
}
async function state(page) {
  return page.evaluate(async () => {
    const seat = JSON.parse(sessionStorage.getItem("echelon-online-seat"));
    const response = await fetch("/api/multiplayer/" + seat.code + "/state", { headers: { Authorization: "Bearer " + seat.token } });
    return response.json();
  });
}
try {
  await Promise.all([host.goto(base + "/multiplayer.html" + query), guest.goto(base + "/multiplayer.html")]);
  await host.getByRole("button", { name: "Create private room" }).click();
  const invite = host.getByRole("link", { name: "Invitation link" });
  await invite.waitFor();
  await guest.goto(new URL(await invite.getAttribute("href"), base).href);
  await guest.getByRole("button", { name: "Join room" }).click();
  await guest.getByText("You command red").waitFor();
  // The lobby shows battlefields as buttons (the guest sees only the chosen one); Ready saves the army.
  await host.getByRole("group", { name: "Battlefield" }).getByRole("button", { name: /Orchard Vale/ }).click();
  await guest.getByRole("group", { name: "Battlefield" }).getByRole("button", { name: /Orchard Vale/ }).waitFor();
  await guest.getByRole("group", { name: "Preset armies" }).getByRole("button", { name: "Outriders" }).click();
  await Promise.all([host.getByRole("button", { name: "Ready to fight" }).click(), guest.getByRole("button", { name: "Ready to fight" }).click()]);
  await host.getByRole("button", { name: "Start match" }).click();
  await Promise.all([host.locator("canvas:not(.battlefield-preview)").waitFor(), guest.locator("canvas:not(.battlefield-preview)").waitFor()]);
  const status = await guest.evaluate(async () => {
    const seat = JSON.parse(sessionStorage.getItem("echelon-online-seat"));
    const response = await fetch("/api/multiplayer/" + seat.code + "/action", {
      method: "POST", headers: { Authorization: "Bearer " + seat.token, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "command", match: 1, action: { type: "order", ids: [0], point: { x: 40, y: 32 } } }),
    });
    return response.status;
  });
  assert.equal(status, 422);
  await host.getByRole("button", { name: /Line infantry/ }).first().click();
  await clickPoint(host, 54, 32);
  await guest.getByRole("button", { name: /Light cavalry/ }).first().click();
  await clickPoint(guest, 71, 51);
  // Each seat sees its own orders; the opponent's orders are hidden during the battle (PROTOCOL.md §4).
  await expect.poll(async () => {
    const [own, enemy] = await Promise.all([state(host), state(guest)]);
    return own.match.frame.units[0].orders.length > 0 &&
      enemy.match.frame.units.some(unit => unit.side === "red" && unit.orders.length);
  }, { timeout: 15_000, intervals: [200, 400, 800] }).toBe(true);
  const first = await state(host);
  assert.ok(first.match.frame.units[0].orders.length);
  assert.ok(first.match.frame.units.every(unit => unit.side === "blue" || !unit.orders.length), "red orders leaked to blue");
  await red.setOffline(true);
  await host.getByText("Opponent disconnected", { exact: false }).waitFor({ timeout: 16000 });
  await red.setOffline(false);
  await guest.reload();
  await guest.locator("canvas:not(.battlefield-preview)").waitFor();
  await host.getByText("Opponent disconnected", { exact: false }).waitFor({ state: "hidden", timeout: 6000 });
  const reopened = await state(guest);
  assert.equal(reopened.side, "red");
  assert.ok(reopened.match.frame.tick > first.match.frame.tick);
  assert.equal(reopened.match.id, first.match.id);
  console.log("Verified both order streams, seat isolation and reconnect");
  // Either side may win (or the time limit may decide a draw); the two seats must agree.
  const outcome = page => page.getByRole("heading", { name: /^(Victory|Defeat|Draw)$/ });
  await Promise.all([outcome(host).waitFor({ timeout: 420000 }), outcome(guest).waitFor({ timeout: 420000 })]);
  const titles = await Promise.all([outcome(host).textContent(), outcome(guest).textContent()]);
  const mirror = { Victory: "Defeat", Defeat: "Victory", Draw: "Draw" };
  assert.equal(titles[1], mirror[titles[0]], "result headings disagree: " + titles.join(" / "));
  console.log("Result: blue " + titles[0] + ", red " + titles[1]);
  const [endBlue, endRed] = await Promise.all([state(host), state(guest)]);
  assert.deepEqual(endBlue.match.frame, endRed.match.frame);
  // On a busy host the result-screen click (3-7 s) plus the server-side /replay verification (5-6 s) can
  // exceed Playwright's 30 s default, so both waits get 90 s.
  const download = host.waitForEvent("download", { timeout: 90_000 });
  await host.getByRole("button", { name: "Download verified replay" }).click({ timeout: 90_000 });
  await (await download).saveAs(replayPath);
  const record = JSON.parse(await readFile(replayPath, "utf8"));
  assert.deepEqual(new Set(record.commands.map(command => command.side)), new Set(["blue", "red"]));
  execFileSync(process.execPath, ["dist-online/server.js", replayPath], { stdio: "inherit" });
  await host.getByRole("button", { name: "Return both players to lobby" }).click();
  await Promise.all([host.getByRole("heading", { name: "Battle room" }).waitFor(), guest.getByRole("heading", { name: "Battle room" }).waitFor()]);
  assert.equal(errors.length, 0, errors.join("\n"));
} finally {
  await Promise.all([blue.close(), red.close()]);
  await browser.close();
}

if (capture) execFileSync(process.env.FFMPEG_EXE ?? "ffmpeg", ["-y", "-loglevel", "error",
  "-i", await host.video().path(), "-i", await guest.video().path(),
  "-filter_complex", "hstack=inputs=2", "-c:v", "libx264", "-preset", "fast", "-crf", "22",
  "-pix_fmt", "yuv420p", "-movflags", "+faststart", output + "/two-browser-match.mp4"], { stdio: "inherit" });
console.log("Two independent browser sessions completed a battle and returned to the lobby.");
