import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const url = process.env.PLAYER_REVIEW_URL ?? "http://127.0.0.1:4211";
const out = resolve("../docs/player-review");
const scratch = resolve("node_modules/.cache/player-review");
await mkdir(out, { recursive: true });
await mkdir(scratch, { recursive: true });
const browser = await chromium.launch();

async function play(width, height, capture = false) {
  const mobile = width < 700;
  const id = `${width}x${height}`;
  const browserContext = await browser.newContext({ viewport: { width, height }, hasTouch: mobile,
    isMobile: mobile, reducedMotion: "reduce", ...(capture ? { recordVideo: { dir: scratch, size: { width, height } } } : {}) });
  const began = Date.now();
  const page = await browserContext.newPage();
  const button = name => page.getByRole("button", { name, exact: true });
  const marks = {};
  const stamp = label => { marks[label] = (Date.now() - began) / 1000; };
  const shot = name => page.screenshot({ path: resolve(out, `${id}-${name}.jpg`), type: "jpeg", quality: 87, animations: "disabled", timeout: 75_000 });
  if (capture) await browserContext.addInitScript(() => {
    const original = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination instanceof AudioDestinationNode) {
        if (!window.playerAudio) {
          const stream = this.context.createMediaStreamDestination();
          const recorder = new MediaRecorder(stream.stream, { mimeType: "audio/webm;codecs=opus" });
          const parts = [];
          recorder.ondataavailable = event => parts.push(event.data);
          recorder.start();
          window.playerAudio = { stream, context: this.context, time: Date.now(), read: () => new Promise(resolve => {
            recorder.onstop = async () => resolve(Array.from(new Uint8Array(await new Blob(parts).arrayBuffer())));
            recorder.stop();
          }) };
        }
        if (window.playerAudio.context === this.context) original.call(this, window.playerAudio.stream);
      }
      return original.call(this, destination, ...args);
    };
  });
  await page.goto(url);
  await page.getByRole("link", { name: "Play Battle", exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  stamp("menu");
  await shot("menu");
  await button("Field Manual").click();
  await page.getByRole("heading", { name: "Field Manual", exact: true }).waitFor();
  await shot("manual");
  await button("Close").click();
  await page.getByRole("link", { name: "Play Battle", exact: true }).click();
  await page.getByRole("heading", { name: "Recruit an army" }).waitFor();
  await page.locator(".recruit-card img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
  stamp("recruitment");
  await shot("recruitment");
  await button("1. Line infantry").click();
  await page.getByRole("button", { name: /Pikemen, Stops mounted charges/ }).click();
  await button("1. Pikemen").waitFor();
  if (capture) await page.waitForTimeout(700);
  if (!capture) await page.clock.install();
  await button("Deploy Army").click();
  const canvas = page.getByLabel("Crossroads battlefield", { exact: true });
  await canvas.waitFor();
  if (!capture) await page.evaluate(() => {
    window.requestAnimationFrame = draw => window.setTimeout(() => draw(performance.now()), 80);
    window.cancelAnimationFrame = clearTimeout;
  });
  const coordinate = async (x, y) => {
    const area = await canvas.boundingBox();
    const scale = Math.min(area.width / 108, area.height / 64);
    return { x: area.x + (area.width - 108 * scale) / 2 + x * scale,
      y: area.y + (area.height - 64 * scale) / 2 + y * scale };
  };
  const issue = async (x, y) => {
    if (mobile) await button("Order").tap();
    const p = await coordinate(x, y);
    if (mobile) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y, { button: "right" });
  };
  stamp("deploy");
  await shot("deployment");
  await button("Select all").click();
  await issue(20, 32);
  await page.getByLabel("Battle speed").selectOption("4");
  await button("Begin Battle").click();
  await issue(54, 32);
  stamp("battle");
  if (capture) await page.waitForTimeout(7500);
  else await page.clock.runFor(7500);
  await shot("battle");
  stamp("combat");
  if (process.argv.includes("--live-shots")) { await browserContext.close(); return; }
  if (!capture) await page.clock.runFor(47_000);
  await page.getByText(/After-action report/).waitFor({ timeout: 75_000 });
  stamp("report");
  await shot("report");
  if (capture) await page.waitForTimeout(1250);
  await button("Watch Replay").click();
  await button("+5s").click();
  await shot("replay");
  stamp("replay");
  if (capture) await page.waitForTimeout(800);
  await button("Menu").click();
  await button("Report").click();
  await button("Rematch").click();
  await button("Begin Battle").waitFor();
  stamp("rematch");
  if (capture) {
    await page.waitForTimeout(950);
    const audio = await page.evaluate(async () => ({ time: window.playerAudio.time, bytes: await window.playerAudio.read() }));
    await writeFile(resolve(scratch, "audio.webm"), Buffer.from(audio.bytes));
    marks.audio = (audio.time - began) / 1000;
  }
  if (!capture) {
    await page.getByLabel("Battle speed").selectOption("4");
    await button("Begin Battle").click();
    await button("Select all").click();
    await issue(54, 32);
    await page.clock.runFor(47_000);
    await page.getByText(/After-action report/).waitFor();
    await button("Watch Replay").click();
    await page.getByLabel("Replay position").waitFor();
  }
  const video = page.video();
  await browserContext.close();
  if (video) {
    await video.saveAs(resolve(scratch, "video.webm"));
    await writeFile(resolve(scratch, "marks.json"), JSON.stringify(marks, null, 2));
  }
  console.log(`Completed recruitment, deployment, battle, report, replay, and rematch at ${id}`);
}

try {
  if (process.argv.includes("--video")) await play(1440, 900, true);
  else if (process.argv[2]) {
    const [width, height] = process.argv[2].split("x").map(Number);
    await play(width, height);
  } else {
    await play(1920, 1080);
    await play(1440, 900);
    await play(390, 844);
  }
} finally { await browser.close(); }
