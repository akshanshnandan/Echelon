// Composes the two passes from capture-2d3d.mjs into 1920x1080 side-by-side frames:
// 2D tactical map on the left, 3D battlefield on the right, the replay tick and clock, and a permanent
// "in development" tag. Drawn on a canvas in headless Chromium with the repo's OFL fonts.
//
//   node trailers/tools/compose-2d3d.mjs --dir=<capture dir> [--still=<frame index>]
import { readFile, writeFile, readdir, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertComposable } from "./sbs-lib.mjs";

const root = resolve(import.meta.dirname, "../..");
const { chromium } = await import(pathToFileURL(resolve(root, "web/node_modules/@playwright/test/index.mjs")).href);
const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const dir = resolve(arg("dir", "capture-2d3d"));
const manifest = JSON.parse(await readFile(resolve(dir, "manifest.json"), "utf8"));
const log = assertComposable(manifest);
const files = (await readdir(resolve(dir, "3d"))).filter(f => /^\d+\.png$/.test(f)).sort();
await mkdir(resolve(dir, "sbs"), { recursive: true });
const font = async f => (await readFile(resolve(root, "web/public/fonts", f))).toString("base64");
// The Imperial design-system faces (web/public/fonts, SIL OFL): Cinzel for titles, EB Garamond for text.
const fonts = { display: await font("cinzel-variable-latin.woff2"), text: await font("eb-garamond-variable-latin.woff2") };

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.setContent("<canvas id=c width=1920 height=1080></canvas>");
  await page.evaluate(async fonts => {
    const load = async (family, b64, weight) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const face = new FontFace(family, bytes.buffer, { weight });
      document.fonts.add(await face.load());
    };
    await load("Display", fonts.display, "400 900");
    await load("Text", fonts.text, "400 800");
  }, fonts);
  for (let i = 0; i < files.length; i++) {
    const [a, b] = await Promise.all(["2d", "3d"].map(async m => (await readFile(resolve(dir, m, files[i]))).toString("base64")));
    const data = await page.evaluate(async ([a, b, tick, clock]) => {
      const img = src => new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = "data:image/png;base64," + src; });
      const [left, right] = await Promise.all([img(a), img(b)]);
      const c = document.getElementById("c"), g = c.getContext("2d");
      g.fillStyle = "#0b0d10"; g.fillRect(0, 0, 1920, 1080);
      const cover = (im, x, w) => {
        const s = Math.max(w / im.width, 1080 / im.height), dw = im.width * s, dh = im.height * s;
        g.save(); g.beginPath(); g.rect(x, 0, w, 1080); g.clip();
        g.drawImage(im, x + (w - dw) / 2, (1080 - dh) / 2, dw, dh); g.restore();
      };
      cover(left, 0, 957); cover(right, 963, 957);
      const band = (y0, y1, up) => {
        const gr = g.createLinearGradient(0, y0, 0, y1);
        gr.addColorStop(0, up ? "rgba(8,9,11,.82)" : "rgba(8,9,11,0)"); gr.addColorStop(1, up ? "rgba(8,9,11,0)" : "rgba(8,9,11,.82)");
        g.fillStyle = gr; g.fillRect(0, y0, 1920, y1 - y0);
      };
      band(0, 190, true); band(860, 1080, false);
      // The divider stops above the caption block so the centred text never crosses it.
      g.fillStyle = "#c9a54e"; g.fillRect(957, 0, 6, 922);
      g.fillRect(560, 922, 800, 2);
      g.textAlign = "center"; g.textBaseline = "alphabetic";
      g.shadowColor = "rgba(0,0,0,.65)"; g.shadowBlur = 12;
      g.fillStyle = "#f3ead6"; g.font = "700 60px Display";
      g.fillText("2D TACTICAL MAP", 478, 96); g.fillText("3D BATTLEFIELD", 1442, 96);
      g.font = "600 26px Text"; g.fillStyle = "#e0c98f";
      g.letterSpacing = "4px";
      g.fillText("IN DEVELOPMENT \u00B7 NOT YET LIVE", 1442, 140);
      g.fillText("DEVELOPMENT BUILD", 478, 140);
      g.font = "600 40px Text"; g.fillStyle = "#f3ead6"; g.letterSpacing = "6px";
      g.fillText("SAME BATTLE \u00B7 SAME MOMENT", 960, 990);
      g.font = "500 28px Text"; g.fillStyle = "#e0c98f"; g.letterSpacing = "3px";
      g.fillText(`REPLAY ${clock} \u00B7 TICK ${tick}`, 960, 1036);
      return c.toDataURL("image/jpeg", 0.95).split(",")[1];
    }, [a, b, log[i].tick, log[i].clock]);
    await writeFile(resolve(dir, "sbs", files[i].replace(".png", ".jpg")), Buffer.from(data, "base64"));
    if (i % 60 === 0) console.log(`composed ${i + 1}/${files.length}`);
  }
  console.log(`done -> ${resolve(dir, "sbs")}`);
} finally { await browser.close(); }
