import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const path = resolve("node_modules/.cache/launch-capture");
await mkdir(path, { recursive: true });
const browser = await chromium.launch();
try {
  const viewport = { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport, recordVideo: { dir: path, size: viewport } });
  await context.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination && this.context instanceof AudioContext) {
        window.launchAudio = this.context.createMediaStreamDestination();
        connect.call(this, window.launchAudio);
      }
      return connect.call(this, destination, ...args);
    };
  });
  const page = await context.newPage();
  const started = performance.now();
  const time = () => Math.round(performance.now() - started) / 1000;
  const marks = {};
  await page.goto(process.env.FIELD_URL ?? "http://127.0.0.1:4196/field-command.html");
  await page.getByLabel("Battle size").selectOption("15");
  const catalog = page.getByRole("heading", { name: "Draft your army" });
  await catalog.scrollIntoViewIfNeeded();
  marks.draft = time();
  await page.getByRole("button", { name: "1. Line infantry", exact: true }).click();
  await page.getByRole("button", { name: /Pikemen.*Stops mounted charges/ }).click();
  await page.waitForTimeout(1900);
  await page.getByRole("button", { name: "Deploy Army" }).click();
  const canvas = page.getByLabel("Crossroads battlefield");
  const bounds = await canvas.boundingBox();
  const scale = Math.min(bounds.width / 152, bounds.height / 106);
  const map = (x, y) => ({ x: bounds.x + (bounds.width - 152 * scale) / 2 + x * scale,
    y: bounds.y + (bounds.height - 106 * scale) / 2 + y * scale });
  async function select(low, high) {
    const from = map(7, low), to = map(36, high);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
  }
  marks.deploy = time();
  await select(36, 71);
  const slot = map(27, 59);
  await page.mouse.click(slot.x, slot.y, { button: "right" });
  await page.waitForTimeout(1700);
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Music" }).click();
  await page.getByRole("button", { name: "Log", exact: true }).click();
  await canvas.evaluate(canvas => {
    const stream = canvas.captureStream(30);
    for (const track of window.launchAudio.stream.getAudioTracks()) stream.addTrack(track);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8,opus", videoBitsPerSecond: 3_500_000 });
    const chunks = [];
    const finished = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.start();
    window.launchRecording = { recorder, chunks, finished, started: performance.now(), stream };
  });
  const battleTime = () => page.evaluate(() => (performance.now() - window.launchRecording.started) / 1000);
  await page.getByRole("button", { name: "Begin Battle" }).click();
  marks.movement = await battleTime();
  for (const [low, high, y] of [[6, 36, 44], [36, 71, 53], [71, 102, 62]]) {
    await select(low, high);
    const goal = map(75, y);
    await page.mouse.click(goal.x, goal.y, { button: "right" });
  }
  const tick = seconds => page.waitForFunction(seconds => {
    const value = document.querySelector(".field-clock")?.textContent?.split(":").map(Number);
    return value && value[0] * 60 + value[1] >= seconds;
  }, seconds);
  await tick(35);
  await page.getByLabel("Battle speed").selectOption("2");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await tick(45);
  marks.engagement = await battleTime();
  await tick(52);
  await canvas.screenshot({ path: resolve(path, "engagement.png") });
  await page.waitForFunction(() => /· route(?:\s|$)/.test(document.querySelector(".field-log")?.innerText ?? ""), undefined, { timeout: 30000 });
  marks.routing = await battleTime();
  await page.waitForTimeout(4800);
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByText(/After-action report/).waitFor({ timeout: 120000 });
  marks.report = time();
  await page.screenshot({ path: resolve(path, "report.png") });
  await page.waitForTimeout(2200);
  await page.mouse.wheel(0, 320);
  await page.waitForTimeout(3800);
  const battle = await page.evaluate(async () => {
    const { recorder, chunks, finished, stream } = window.launchRecording;
    recorder.stop();
    await finished;
    for (const track of stream.getVideoTracks()) track.stop();
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return btoa(text);
  });
  await writeFile(resolve(path, "battle.webm"), Buffer.from(battle, "base64"));
  const screen = page.video();
  await context.close();
  await screen.saveAs(resolve(path, "interface.webm"));
  await writeFile(resolve(path, "markers.json"), JSON.stringify(marks, null, 2));
  console.log(marks);
} finally {
  await browser.close();
}
