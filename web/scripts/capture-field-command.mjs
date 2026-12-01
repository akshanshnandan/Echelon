import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../../docs/field-command/", import.meta.url));
const browser = await chromium.launch();
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination && this.context instanceof AudioContext) {
        window.fieldCaptureAudio = this.context.createMediaStreamDestination();
        connect.call(this, window.fieldCaptureAudio);
      }
      return connect.call(this, destination, ...args);
    };
  });
  await page.goto(process.env.FIELD_URL ?? "http://127.0.0.1:4180/field-command.html");
  await page.getByLabel("Battle size", { exact: true }).selectOption("15");
  await page.getByRole("button", { name: "Quick Battle" }).click();
  const canvas = page.getByLabel("Crossroads battlefield");
  await page.waitForFunction(() => document.querySelector("canvas")?.width > 300);
  await page.screenshot({ path: resolve(output, "deployment.png") });
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: "Music" }).click();
  const rect = await canvas.boundingBox();
  if (!rect || rect.x !== 0 || rect.width !== 1440) throw new Error("Battlefield is clipped");
  const scale = Math.min(rect.width / 152, rect.height / 106);
  const map = (x, y) => ({ x: rect.x + (rect.width - 152 * scale) / 2 + x * scale,
    y: rect.y + (rect.height - 106 * scale) / 2 + y * scale });
  for (const [low, high, dy] of [[6, 36, -7], [36, 71, 0], [71, 102, 7]]) {
    const a = map(7, low), b = map(24, high), target = map(74, 53 + dy);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y);
    await page.mouse.up();
    if (await page.getByText(/formations selected/).count() !== 1) throw new Error("Unable to select the capture group");
    await page.mouse.click(target.x, target.y, { button: "right" });
  }
  await page.waitForFunction(() => document.querySelector(".field-clock")?.textContent === "0:28");
  await page.getByLabel("Battle speed").selectOption("2");
  await page.getByRole("button", { name: "Zoom in" }).click();
  const capture = canvas.evaluate(async canvas => {
    const audio = window.fieldCaptureAudio;
    if (!audio) throw new Error("Browser audio capture unavailable");
    const combined = canvas.captureStream(30);
    for (const track of audio.stream.getAudioTracks()) combined.addTrack(track);
    const chunks = [];
    const recorder = new MediaRecorder(combined, { mimeType: "video/webm;codecs=vp8,opus", videoBitsPerSecond: 2_500_000 });
    const finished = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.ondataavailable = event => chunks.push(event.data);
    const intervals = [];
    let last = 0;
    await new Promise(resolve => {
      recorder.start();
      const measure = now => {
        if (last) intervals.push(now - last);
        last = now;
        if (recorder.state === "recording") requestAnimationFrame(measure);
      };
      requestAnimationFrame(measure);
      setTimeout(resolve, 26_000);
    });
    recorder.stop();
    await finished;
    for (const track of combined.getVideoTracks()) track.stop();
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 4096) binary += String.fromCharCode(...bytes.subarray(offset, offset + 4096));
    intervals.sort((a, b) => a - b);
    return { video: btoa(binary), frames: intervals.length,
      fps: 1000 * intervals.length / intervals.reduce((a, b) => a + b, 0),
      p95: intervals[Math.floor(intervals.length * 0.95)], audio: combined.getAudioTracks().length };
  });
  await page.waitForFunction(() => document.querySelector(".field-clock")?.textContent === "0:55");
  await page.screenshot({ path: resolve(output, "engagement.png") });
  const { video, ...metrics } = await capture;
  await writeFile(resolve(output, "crossroads-trailer.webm"), Buffer.from(video, "base64"));
  console.log(JSON.stringify(metrics));
} finally {
  await browser.close();
}
