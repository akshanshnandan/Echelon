// Offline frame renderer: drives the trailer viewer in headless Chromium, one deterministic frame per call.
// node trailers/render/render.mjs --film=one --fps=30 [--from=0 --to=29] [--times=1.5,4,9] [--out=<dir>] [--png]
import { mkdir, writeFile, access } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serve, mediaRoot } from "./serve.mjs";

const root = resolve(import.meta.dirname, "../..");
const { chromium } = await import(pathToFileURL(resolve(root, "web/node_modules/@playwright/test/index.mjs")).href);
const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const film = arg("film", "one"), fps = Number(arg("fps", 30));
const out = resolve(arg("out", resolve(mediaRoot, `frames-${film}`)));
const png = process.argv.includes("--png");
const times = arg("times") ? arg("times").split(",").map(Number) : null;
const from = Number(arg("from", 0)), to = Number(arg("to", 0));
const width = Number(arg("width", 1920)), height = Number(arg("height", 1080));
const timelineOut = arg("timeline"), resume = process.argv.includes("--resume");
const t00 = Date.now();
await mkdir(out, { recursive: true });
const server = await serve();
const port = server.address().port;
const browser = await chromium.launch({ headless: true,
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" || m.text().startsWith("[film]")) console.log(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/trailers/viewer/index.html?film=${film}&w=${width}&h=${height}`);
  await page.waitForFunction(() => window.filmReady === true || window.filmError, null, { timeout: 180000 });
  const failure = await page.evaluate(() => window.filmError);
  if (failure) throw new Error(failure);
  console.log("GPU:", await page.evaluate(() => window.gpuInfo), `startup ${((Date.now() - t00) / 1000).toFixed(1)} s`);
  if (timelineOut) {
    const tl = await page.evaluate(() => window.filmTimeline());
    await writeFile(resolve(timelineOut), JSON.stringify(tl, null, 1)); console.log(`timeline -> ${timelineOut}`);
    if (!times && !to && process.argv.includes("--timeline-only")) process.exit(0);
  }
  const duration = await page.evaluate(() => window.filmDuration);
  const list = times ?? Array.from({ length: Math.round(((to || duration) - from) * fps) }, (_, i) => from + i / fps);
  const started = Date.now();
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    const data = await page.evaluate(([time, usePng]) => window.renderFrame(time, usePng), [t, png]);
    const index = times ? `t${String(t.toFixed(2)).replace(".", "_")}` : String(Math.round(t * fps)).padStart(5, "0");
    const file = resolve(out, `${index}.${png ? "png" : "jpg"}`);
    if (resume && await access(file).then(() => true, () => false)) continue;
    await writeFile(file, Buffer.from(data, "base64"));
    if (i % 30 === 0) console.log(`frame ${i + 1}/${list.length} t=${t.toFixed(2)} ${((Date.now() - started) / (i + 1)).toFixed(0)} ms/frame`);
    if (errors.length) throw new Error(errors.join("\n"));
  }
  console.log(`done ${list.length} frames -> ${out}`);
} finally { await browser.close(); server.close(); }
