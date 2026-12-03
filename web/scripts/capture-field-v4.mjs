import { chromium } from "@playwright/test";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../../docs/field-v4-preview/", import.meta.url));
const { createServer } = await import("vite");
const server = await createServer({ server: { host: "127.0.0.1", port: 4187, strictPort: true } });
await server.listen();
const browser = await chromium.launch();
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    localStorage.setItem("field-briefing-dismissed", "true");
    localStorage.setItem("field-guidance-dismissed", "true");
  });
  await page.goto("http://127.0.0.1:4187/field-command.html?v2preview=1&quick=1");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  await page.getByRole("button", { name: "Column", exact: true }).click();
  await page.screenshot({ path: `${output}4v4-formation.png` });

  await page.goto("http://127.0.0.1:4187/field-command.html?v2preview=1");
  await page.getByRole("button", { name: "Build a custom army" }).click();
  await page.getByLabel("Battle size", { exact: true }).selectOption("8");
  await page.getByRole("button", { name: "Quick Battle" }).first().click();
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: /1\. Line infantry/ }).first().click();
  await page.getByRole("button", { name: "Square", exact: true }).click();
  await page.screenshot({ path: `${output}8v8-square.png` });

  await page.goto("http://127.0.0.1:4187/field-command.html?v2preview=1");
  await page.getByRole("button", { name: "Build a custom army" }).click();
  await page.getByLabel("Battle size", { exact: true }).selectOption("15");
  await page.getByRole("button", { name: "Quick Battle" }).first().click();
  await page.getByLabel("Battle speed").selectOption("4");
  await page.getByRole("button", { name: "Begin Battle" }).click();
  await page.getByRole("button", { name: "Select all" }).click();
  const canvas = page.getByLabel("Crossroads battlefield");
  const rect = await canvas.boundingBox();
  if (!rect) throw new Error("Battlefield canvas is missing");
  await page.mouse.click(rect.x + rect.width * 0.51, rect.y + rect.height * 0.48, { button: "right" });
  const captured = await canvas.evaluate(async element => {
    const stream = element.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 2_000_000 });
    const chunks = [];
    const finished = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.start();
    await new Promise(resolve => setTimeout(resolve, 8000));
    recorder.stop();
    await finished;
    stream.getTracks().forEach(track => track.stop());
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 4096)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 4096));
    return btoa(binary);
  });
  await page.screenshot({ path: `${output}15v15-engagement.png` });
  const raw = "node_modules/.cache/field-v4-capture.webm";
  await writeFile(raw, Buffer.from(captured, "base64"));
  execFileSync(process.env.FFMPEG_EXE ?? "ffmpeg", ["-y", "-loglevel", "error", "-fflags", "+genpts",
    "-i", raw, "-vf", "fps=30", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p",
    "-an", "-movflags", "+faststart", `${output}15v15-gameplay.mp4`], { stdio: "inherit" });
  await unlink(raw);
  console.log(JSON.stringify({ screenshots: 3, recordingBytes: Buffer.from(captured, "base64").length,
    battleClock: await page.locator(".field-clock").textContent() }));
} finally {
  await browser.close();
  await server.close();
}
