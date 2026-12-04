import { spawn, execFileSync } from "node:child_process";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const output = "../docs/phase34b-preview/";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", "dist-local-preview",
  "--host", "127.0.0.1", "--port", "4283", "--strictPort"], { stdio: "ignore" });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
try {
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch("http://127.0.0.1:4283/field-command.html")).ok) break; } catch { /* starting */ }
    await sleep(250);
  }

  await mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: false });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    localStorage.setItem("field-briefing-dismissed", "true");
    localStorage.setItem("field-guidance-dismissed", "true");
  });
  await page.goto("http://127.0.0.1:4283/field-command.html?army=custom&v2preview=1");
  await page.getByLabel("Battle size").selectOption("8");
  await page.getByLabel("Battle map").selectOption("generated");
  await page.getByLabel("Terrain archetype").selectOption("river");
  await page.getByLabel("Map seed").fill("34021");
  await page.getByLabel("Victory mode").selectOption("multiple");
  await page.getByLabel("Your faction").selectOption("france");
  await page.getByLabel("Opponent faction").selectOption("prussia");
  await page.screenshot({ path: `${output}recruitment-map-factions.png`, fullPage: true });
  await page.getByRole("button", { name: "Quick Battle" }).first().click();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  await page.getByRole("button", { name: "Column", exact: true }).click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Bayonet", exact: true }).waitFor({ state: "visible" });
  await sleep(1600);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Bayonet", exact: true }).click();
  await page.screenshot({ path: `${output}battle-targeting-desktop.png` });
  await page.getByRole("region", { name: "Charge targets" }).getByRole("button", { name: /Approach/ }).first().click();
  await page.screenshot({ path: `${output}battle-charge-preparation.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${output}battle-mobile.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const canvas = page.locator("canvas[aria-label$='battlefield']");
  const base64 = await canvas.evaluate(async element => {
    const stream = element.captureStream(24);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 2_000_000 });
    const chunks = [];
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.start();
    await new Promise(resolve => setTimeout(resolve, 8000));
    recorder.stop(); await stopped; stream.getTracks().forEach(track => track.stop());
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 4096)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 4096));
    return btoa(binary);
  });
  const raw = "node_modules/.cache/phase34b-capture.webm";
  await writeFile(raw, Buffer.from(base64, "base64"));
  execFileSync(process.env.FFMPEG_EXE ?? "ffmpeg", ["-y", "-loglevel", "error", "-fflags", "+genpts",
    "-i", raw, "-vf", "fps=24", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p",
    "-an", "-movflags", "+faststart", `${output}generated-battle-gameplay.mp4`], { stdio: "inherit" });
  await unlink(raw);
  console.log(JSON.stringify({ screenshots: 4, recordingBytes: Buffer.from(base64, "base64").length }));
} finally { await browser?.close(); server.kill(); }
