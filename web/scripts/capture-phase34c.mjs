import { spawn, execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const work = "../runs/phase34c/", output = "../docs/phase34c-preview/";
const url = "http://127.0.0.1:4284/field-command.html";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", "dist-local-preview",
  "--host", "127.0.0.1", "--port", "4284", "--strictPort"], { stdio: "ignore" });
const ffmpeg = process.env.FFMPEG_EXE ?? "ffmpeg";
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(url)).ok) break; } catch { /* starting */ }
    if (attempt >= 60) throw Error("Optimized local preview did not start");
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: false, args: ["--disable-backgrounding-occluded-windows"] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, acceptDownloads: true });
  await page.goto(url + "?army=custom&v2preview=1#replay-upload");
  await page.getByLabel("Open Replay").setInputFiles(work + "showcase.json");
  const canvas = page.locator("canvas[aria-label$='battlefield']");
  await canvas.waitFor({ timeout: 30_000 });
  await page.getByLabel("Replay position").fill("45");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.addStyleTag({ content: ".field-stage{position:absolute;inset:0}.field-stage>aside,.field-camera,.field-show-hud{visibility:hidden}" });
  const recording = page.waitForEvent("download", { timeout: 60_000 });
  const measurement = await canvas.evaluate(async source => {
    const stream = source.captureStream(60);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 10_000_000 });
    const chunks = [];
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.ondataavailable = event => chunks.push(event.data);
    const clock = document.querySelector(".field-clock");
    const control = document.querySelector(".field-control");
    if (!clock || !control) throw Error("Replay tactical indicators unavailable");
    const samples = [];
    function readHud() {
      samples.push({ time: clock.textContent,
        blue: control.querySelector(".blue span")?.textContent?.replace("You", "France"),
        red: control.querySelector(".red span")?.textContent?.replace("Opponent", "Prussia") });
    }
    recorder.start(1000);
    document.querySelector(".field-hud button.field-primary").click();
    readHud();
    const started = performance.now();
    const timer = setInterval(readHud, 1000);
    await new Promise(resolve => setTimeout(resolve, 28000));
    clearInterval(timer);
    const recordedMs = performance.now() - started;
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    const blob = new Blob(chunks, { type: "video/webm" });
    const download = document.createElement("a");
    download.href = URL.createObjectURL(blob);
    download.download = "phase34c.webm";
    download.click();
    return { bytes: blob.size, recordedMs, firstClock: samples[0].time, finalClock: clock.textContent, samples };
  });
  const download = await recording;
  await download.saveAs(work + "showcase.webm");
  if (!measurement.bytes) throw Error("Chromium did not produce a native canvas capture");
  const decoded = execFileSync(ffmpeg, ["-v", "error", "-progress", "pipe:1", "-i", work + "showcase.webm",
    "-map", "0:v:0", "-f", "null", "-"], { encoding: "utf8" });
  const frames = Number([...decoded.matchAll(/^frame=(\d+)/gm)].at(-1)?.[1]);
  const cadence = frames * 1000 / measurement.recordedMs;
  const fps = cadence >= 57 ? 60 : 30;
  console.log(JSON.stringify({ frames, cadence, firstClock: measurement.firstClock, finalClock: measurement.finalClock }));
  if (!(cadence >= 29)) throw Error("Native canvas capture averaged fewer than 29 frames per second");
  const assTime = seconds => "0:00:" + String(seconds).padStart(2, "0") + ".00";
  const ass = [
    "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1920", "PlayResY: 1080", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Title,Georgia,31,&H00C9E6F3,&H00C9E6F3,&H00221C18,&H80000000,-1,0,0,0,100,100,1,0,1,3,2,7,32,32,28,1",
    "Style: Control,Arial,25,&H00F1E6CD,&H00F1E6CD,&H00221C18,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,9,32,32,28,1",
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:00.00,0:00:28.00,Title,,0,0,0,,ECHELON / TACTICAL PREVIEW\\NGenerated countryside",
    ...measurement.samples.map((sample, index) =>
      "Dialogue: 0," + assTime(index) + "," + assTime(index + 1) + ",Control,,0,0,0,," +
      sample.blue + "  |  " + sample.red + "\\N" + sample.time + "  -  Uncontested objective time"),
  ].join("\n");
  await writeFile(work + "showcase.ass", ass, "utf8");
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-i", work + "showcase.webm", "-map", "0:v:0",
    "-vf", "fps=" + fps + ",scale=1920:1080,ass=" + work + "showcase.ass",
    "-c:v", "libx264", "-crf", "19", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart",
    output + "tactical-showcase.mp4"], { stdio: "inherit" });
  const evidence = JSON.parse(await readFile(work + "evidence.json", "utf8"));
  evidence.capture = { ...measurement, frames, cadence, fps, headed: true, resolution: [1920, 1080] };
  await writeFile(output + "evidence.json", JSON.stringify(evidence, null, 2) + "\n");
} finally { await browser?.close(); server.kill(); }
