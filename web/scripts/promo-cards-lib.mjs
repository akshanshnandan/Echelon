// Shared helpers for Echelon promotional videos: Playwright-rendered text cards in
// Echelon's own Cormorant display face and parchment texture, plus an original
// procedurally generated score. Nothing here simulates or alters gameplay.
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const web = resolve(import.meta.dirname, "..");
const font = (await readFile(resolve(web, "public/fonts/cormorant-garamond-700-latin.woff2"))).toString("base64");
export const paper = (await readFile(resolve(web, "public/textures/parchment.png"))).toString("base64");

export const cardCss = `
@font-face { font-family: Display; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 700; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1920px; height: 1080px; background: transparent; overflow: hidden; }
body { font-family: Display, Georgia, serif; font-weight: 700; color: #ead8ae; font-variant-numeric: lining-nums; }
.band { position: absolute; left: 0; right: 0; background: linear-gradient(#191b1bf2, #191b1bd9); border-bottom: 3px solid #9b8153; }
.top { top: 0; padding: 44px 0 50px; text-align: center; }
.eyebrow { font: 600 34px/1 "Segoe UI", Arial, sans-serif; letter-spacing: .22em; color: #c9ad74; text-transform: uppercase; }
h1 { font-size: 118px; line-height: .98; margin-top: 18px; text-shadow: 0 4px 0 #0a0807; }
h1 em { font-style: normal; color: #f3c46e; }
.tag { position: absolute; top: 48px; left: 64px; padding: 22px 34px 24px; color: #382c21;
  background: url(data:image/png;base64,${paper}) center / 512px 256px, #d6bf91; border: 2px solid #89704d;
  box-shadow: inset 0 0 0 6px #e7d4ac55, 0 10px 30px #0a0807aa; clip-path: polygon(0 3%, 3% 0, 97% 2%, 100% 0, 99% 97%, 96% 100%, 2% 98%, 0 100%); }
.tag b { display: block; font: 700 30px/1 "Segoe UI", Arial, sans-serif; letter-spacing: .18em; color: #763d35; }
.tag span { display: block; margin-top: 10px; font-size: 72px; line-height: 1; }
.ledger { position: absolute; left: 50%; top: 50%; width: 1360px; transform: translate(-50%, -50%); padding: 54px 80px 60px; color: #382c21;
  background: url(data:image/png;base64,${paper}) center / 512px 256px, #e0cba0; border: 3px solid #89704d;
  box-shadow: inset 0 0 0 10px #e7d4ac55, 0 20px 60px #000c; clip-path: polygon(0 1%, 2% 0, 98% 1%, 100% 0, 99.5% 99%, 98% 100%, 1% 99%, 0 100%); }
.ledger .eyebrow { color: #763d35; }
.ledger h2 { font-size: 132px; line-height: 1; margin-top: 20px; }
.row { display: flex; align-items: baseline; justify-content: space-between; padding: 22px 0 18px; border-bottom: 3px solid #89704d88; }
.row span { font-size: 72px; }
.row strong { font-size: 128px; line-height: .9; }
.row.muted { color: #5c4936; }
.ledger p { margin-top: 26px; font: 600 40px/1.3 "Segoe UI", Arial, sans-serif; color: #4b3b2b; }
.dim { position: absolute; inset: 0; background: #0f0e0dc4; }
.closing { position: absolute; left: 0; right: 0; top: 200px; text-align: center; }
.closing h2 { font-size: 104px; line-height: 1.02; }
.closing p { margin-top: 34px; font: 600 52px/1.3 "Segoe UI", Arial, sans-serif; color: #d6bf91; }
.brand { position: absolute; left: 0; right: 0; bottom: 120px; text-align: center; font-size: 96px; letter-spacing: .14em; }
.brand small { display: block; margin-top: 10px; font: 600 44px/1 "Segoe UI", Arial, sans-serif; letter-spacing: .06em; color: #f3c46e; }
`;

/** Render {name: bodyHtml} as transparent 1920x1080 PNGs into directory. */
export async function renderCards(cards, directory, extraCss = "") {
  await mkdir(directory, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    for (const [name, body] of Object.entries(cards)) {
      await page.setContent(`<!doctype html><html><head><style>${cardCss}${extraCss}</style></head><body>${body}</body></html>`);
      await page.evaluate(() => document.fonts.ready);
      if (!(await page.evaluate(() => document.fonts.check("700 64px Display")))) throw new Error("Display font failed to load");
      await page.screenshot({ path: resolve(directory, `${name}.png`), omitBackground: true });
    }
  } finally { await browser.close(); }
}

/** Original drum and low brass bed as a 48 kHz stereo 16-bit PCM WAV buffer. */
export function score(seconds, { beat = 0.75, notes = [110, 130.81, 146.83, 98] } = {}) {
  const rate = 48_000, count = Math.round(rate * seconds), data = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) {
    const t = i / rate, phase = t % beat;
    const thump = Math.sin(2 * Math.PI * (63 - 23 * Math.min(phase, .18)) * phase) * Math.exp(-phase * 27);
    const march = Math.sin(2 * Math.PI * 160 * phase) * Math.exp(-phase * 36);
    const note = notes[Math.floor(t / 3) % notes.length];
    const horn = (Math.sin(2 * Math.PI * note * t) + .22 * Math.sin(4 * Math.PI * note * t)) * .09;
    const envelope = Math.min(1, t * 2, (seconds - t) * 1.5);
    const value = Math.round(Math.max(-1, Math.min(1, envelope * (thump * .33 + march * .12 + horn))) * 32767);
    data.writeInt16LE(value, i * 4); data.writeInt16LE(value, i * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 4, 28); header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Standard X-ready H.264/AAC output arguments. */
export const xEncode = ["-c:v", "libx264", "-preset", "medium", "-crf", "19", "-profile:v", "high", "-r", "30",
  "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"];
