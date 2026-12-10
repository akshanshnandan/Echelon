// Side-by-side visual QA sheets for Operation Imperial (Workstream F).
// Usage: node scripts/compose-comparison.mjs <outFile> <mockup.png> <screenshot.png> [caption]
//        node scripts/compose-comparison.mjs --batch <list.json>
//   list.json: [{ "out": "...png", "mockup": "...png", "shot": "...png", "caption": "..." }, ...]
// The approved mockup is drawn on the left at the screenshot's height and the real browser capture
// on the right at 1:1 pixels, so differences in composition, scale and material are easy to judge.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, basename } from "node:path";

const args = process.argv.slice(2);
const jobs = args[0] === "--batch"
  ? JSON.parse(readFileSync(args[1], "utf8"))
  : [{ out: args[0], mockup: args[1], shot: args[2], caption: args[3] }];

const dataUri = (file) => `data:image/png;base64,${readFileSync(file).toString("base64")}`;
const pngSize = (file) => {
  const buffer = readFileSync(file);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
};

const browser = await chromium.launch();
for (const job of jobs) {
  const shot = pngSize(job.shot);
  const mock = pngSize(job.mockup);
  const mockWidth = Math.round((mock.width / mock.height) * shot.height);
  const gap = 24;
  const bar = 44;
  const width = mockWidth + gap + shot.width;
  const height = shot.height + bar;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#120c08;font:600 20px Georgia,serif;color:#e7cf9f">
    <div style="display:flex;height:${bar}px;align-items:center;gap:${gap}px">
      <div style="width:${mockWidth}px;padding-left:14px;box-sizing:border-box">Approved mockup · ${basename(job.mockup)}</div>
      <div style="width:${shot.width}px;padding-left:14px;box-sizing:border-box;overflow:hidden;white-space:nowrap">${job.caption ?? basename(job.shot)}</div>
    </div>
    <div style="display:flex;gap:${gap}px">
      <img src="${dataUri(job.mockup)}" style="width:${mockWidth}px;height:${shot.height}px;display:block">
      <img src="${dataUri(job.shot)}" style="width:${shot.width}px;height:${shot.height}px;display:block">
    </div></body></html>`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  mkdirSync(dirname(job.out), { recursive: true });
  await page.screenshot({ path: job.out });
  console.log(`${job.out}  ${width}x${height}`);
  await page.close();
}
await browser.close();
