import { spawn, execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const input = "../runs/phase34c/";
const output = "../docs/phase35b-movement/";
const port = "4385";
const url = "http://127.0.0.1:" + port + "/field-command.html";
const ffmpeg = process.env.FFMPEG_EXE ?? "ffmpeg";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", "dist-local-preview",
  "--host", "127.0.0.1", "--port", port, "--strictPort"], { stdio: "ignore" });
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    if (server.exitCode !== null) throw Error("Optimized local preview exited before capture");
    try { if ((await fetch(url)).ok) break; } catch { /* starting */ }
    if (attempt === 60) throw Error("Optimized local preview did not start");
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  await mkdir(output, { recursive: true });
  const captures = [];
  const cases = [["archived", "before"], ["stable-v1", "after"]];
  if (process.argv.includes("--reverse")) cases.reverse();
  for (const [revision, name] of cases) {
    browser = await chromium.launch({ headless: false, args: ["--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-features=CalculateNativeWinOcclusion"] });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.goto(url + "?army=custom&v2preview=1&comparison=" + name + "#replay-upload");
    await page.getByLabel("Open Replay").setInputFiles(input + revision + ".json");
    const canvas = page.locator("canvas[aria-label$='battlefield']");
    await canvas.waitFor({ timeout: 30_000 });
    await page.getByLabel("Replay position").fill("45");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.addStyleTag({ content: ".field-stage{position:absolute;inset:0}.field-stage>aside,.field-camera{visibility:hidden}" });
    await page.bringToFront();
    const download = page.waitForEvent("download", { timeout: 45_000 });
    const summary = await canvas.evaluate(async source => {
      const stream = source.captureStream(60);
      const recording = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 9_000_000 });
      const chunks = [];
      recording.ondataavailable = event => chunks.push(event.data);
      const stopped = new Promise(resolve => { recording.onstop = resolve; });
      const clock = document.querySelector(".field-clock");
      const start = clock.textContent;
      recording.start(1000);
      document.querySelector(".field-hud button.field-primary").click();
      const started = performance.now();
      await new Promise(resolve => setTimeout(resolve, 24000));
      const durationMs = performance.now() - started;
      const end = clock.textContent;
      recording.stop();
      await stopped;
      stream.getTracks().forEach(track => track.stop());
      const file = new Blob(chunks, { type: "video/webm" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "comparison.webm";
      link.click();
      return { start, end, durationMs, bytes: file.size, width: source.width, height: source.height };
    });
    const raw = input + name + ".webm";
    await (await download).saveAs(raw);
    await browser.close();
    browser = undefined;
    if (summary.bytes < 1000 || summary.start !== "0:09" || !["0:32", "0:33"].includes(summary.end) ||
        summary.width !== 1920 || summary.height !== 1080) throw Error("Incomplete 1080p canvas capture " + JSON.stringify(summary));
    const progress = execFileSync(ffmpeg, ["-v", "error", "-progress", "pipe:1", "-i", raw,
      "-f", "null", "-"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const sourceFrames = Number([...progress.matchAll(/^frame=(\d+)/gm)].at(-1)?.[1]);
    if (!(sourceFrames / (summary.durationMs / 1000) >= 29)) throw Error("Capture cadence below 29 FPS");
    captures.push({ revision, name, ...summary, sourceFrames });
    execFileSync(ffmpeg, ["-y", "-v", "error", "-i", raw, "-vf", "fps=30", "-preset", "veryfast",
      "-threads", "4", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-an",
      "-movflags", "+faststart", output + name + ".mp4"], { stdio: "inherit" });
  }
  await writeFile(output + "captures.json", JSON.stringify(captures, null, 2) + "\n");
  console.log(JSON.stringify(captures));
} finally { await browser?.close(); server.kill(); }
