// Build a short before/after video from committed interface screenshots.
// Every frame is a real capture from docs/; this script only frames, labels and
// cross-wipes them. Uses Echelon's Cormorant display font and parchment texture.
// Usage: node web/scripts/make-phase40b-before-after.mjs [output.mp4]
// Set FFMPEG_EXE when FFmpeg is outside PATH.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { score, xEncode } from "./promo-cards-lib.mjs";

const root = resolve(import.meta.dirname, "../..");
const web = resolve(root, "web");
const destination = resolve(process.argv[2] ?? resolve(root, "docs/phase40b/promo/echelon-redesign-before-after.mp4"));
const ffmpeg = process.env.FFMPEG_EXE ?? "ffmpeg";
const b64 = async path => (await readFile(path)).toString("base64");
const font = await b64(resolve(web, "public/fonts/cormorant-garamond-700-latin.woff2"));
const paper = await b64(resolve(web, "public/textures/parchment.png"));

// Each comparison: [title, before capture, after capture, optional before/after labels].
// ECHELON_BEFORE_AFTER=m2, m3 or m4 selects a milestone checkpoint set.
const SETS = {
  default: {
    pairs: [
      ["Main menu", "docs/phase40/before/home-desktop.png", "docs/phase40b/home-desktop.png"],
      ["Recruitment", "docs/phase40/before/army-builder.png", "docs/phase40b/recruitment/ledger-desktop.png"],
    ],
    closeTitle: "Next: the battlefield",
    closeText: "Soldiers, terrain and a cleaner battle HUD · work in progress",
  },
  m2: {
    pairs: [
      ["Main menu", "docs/phase40/before/home-desktop.png", "docs/phase40b/design-system/home-desktop.png"],
      ["Replay archive", "docs/phase40/before/replays.png", "docs/phase40b/design-system/replays-desktop.png"],
    ],
    closeTitle: "One material language",
    closeText: "Parchment orders, two typefaces, one header · battle HUD next",
  },
  m3: {
    pairs: [
      ["Battle orders", "docs/phase40b/interface-modes/battle-simple-desktop.png", "docs/phase40b/interface-modes/battle-commander-desktop.png", "Simple Mode", "Commander Mode"],
      ["Advanced orders", "docs/phase40b/interface-modes/battle-simple-desktop.png", "docs/phase40b/interface-modes/battle-simple-more-orders-desktop.png", "Simple Mode", "More orders"],
    ],
    closeTitle: "Simple or Commander",
    closeText: "Same battle, same rules · switch any time, even mid-battle",
  },
  m4: {
    pairs: [
      ["Recruitment", "docs/phase40b/recruitment/before-m4/ledger-desktop.png", "docs/phase40b/recruitment/ledger-desktop.png"],
      ["Order of battle", "docs/phase40b/recruitment/before-m4/review-desktop.png", "docs/phase40b/recruitment/review-desktop.png"],
    ],
    closeTitle: "Muster your army",
    closeText: "Pick the field, recruit by card, review both armies, deploy",
  },
  m5: {
    pairs: [
      ["Battle HUD", "docs/phase40b/battle/before-m5/battle-commander-15-1920.png", "docs/phase40b/battle/battle-commander-15-1920.png"],
      ["Command table", "docs/phase40b/battle/before-m5/detail-command-table.png", "docs/phase40b/battle/detail-command-table.png"],
      ["After the battle", "docs/phase40b/battle/battle-simple-15-1920.png", "docs/phase40b/battle/after-action-1440.png", "Battle", "Report"],
    ],
    closeTitle: "Command the field",
    closeText: "Regiment cards, quiet notices, a real after-action report",
  },
  m6: {
    pairs: [
      ["The field", "docs/phase40b/graphics/before-m6/field-15-1920.png", "docs/phase40b/graphics/field-15-1920.png"],
      ["The clash", "docs/phase40b/graphics/before-m6/engagement-15-zoom.png", "docs/phase40b/graphics/engagement-15-zoom.png"],
      ["Close up", "docs/phase40b/graphics/before-m6/engagement-8-zoom.png", "docs/phase40b/graphics/engagement-8-zoom.png"],
    ],
    closeTitle: "Soldiers on the field",
    closeText: "Regiments of soldiers, natural woods and roads · same rules, same replays",
  },
  m7: {
    pairs: [
      ["Multiplayer battle", "docs/phase40b/multiplayer/before-m7/battle-1920.png", "docs/phase40b/multiplayer/battle-1920.png"],
      ["Multiplayer lobby", "docs/phase40b/multiplayer/before-m7/lobby-1920.png", "docs/phase40b/multiplayer/lobby-1920.png"],
      ["Tournament Arena", "docs/phase40b/arena/before-m7/arena-1920.png", "docs/phase40b/arena/arena-1920.png"],
      ["Research headquarters", "docs/phase40b/research-hq/before-m7/arena-recorded-1440.png", "docs/phase40b/research-hq/arena-recorded-1440.png"],
    ],
    closeTitle: "One war council",
    closeText: "Multiplayer, Arena and research share the battle screen and parchment orders",
  },
};
const SET = SETS[process.env.ECHELON_BEFORE_AFTER ?? "default"] ?? SETS.default;
export const PAIRS = SET.pairs;
const HOLD = 2.8, WIPE = 0.8, CLOSE = 3.4;

const css = `
@font-face { font-family: Display; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 700; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1920px; height: 1080px; overflow: hidden; background: #191b1b; }
body { font-family: Display, Georgia, serif; font-weight: 700; color: #ead8ae; font-variant-numeric: lining-nums;
  background: radial-gradient(circle at 50% 40%, #28221c, #141515 75%); }
.shot { position: absolute; left: 50%; top: 150px; width: 1488px; height: 930px; transform: translateX(-50%);
  border: 4px solid #9b8153; box-shadow: 0 24px 70px #000d; object-fit: cover; }
.head { position: absolute; top: 34px; left: 0; right: 0; text-align: center; font-size: 84px; line-height: 1; }
.tag { position: absolute; top: 190px; left: 260px; padding: 16px 30px 18px; color: #382c21; font-size: 60px; line-height: 1;
  background: url(data:image/png;base64,${paper}) center / 512px 256px, #d6bf91; border: 2px solid #89704d;
  box-shadow: 0 10px 30px #0a0807aa; clip-path: polygon(0 4%, 4% 0, 96% 3%, 100% 0, 99% 96%, 95% 100%, 3% 97%, 0 100%); }
.tag.before { background: url(data:image/png;base64,${paper}) center / 512px 256px, #b6a17d; color: #4b3b2b; }
.tag.after { box-shadow: inset 0 -6px 0 #763d35, 0 10px 30px #0a0807aa; }
.center { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; gap: 30px; }
.center h1 { font-size: 120px; line-height: 1; }
.center p { font: 600 50px/1.3 "Segoe UI", Arial, sans-serif; color: #d6bf91; }
.brand { font-size: 96px; letter-spacing: .14em; margin-top: 40px; }
.brand small { display: block; margin-top: 10px; font: 600 44px/1 "Segoe UI", Arial, sans-serif; letter-spacing: .06em; color: #f3c46e; }
`;

function slides() {
  // Open directly on the first real screenshot for a strong first second.
  const list = [];
  PAIRS.forEach(([title, before, after, beforeLabel = "Before", afterLabel = "Now"], index) => {
    for (const [kind, path, label] of [["before", before, beforeLabel], ["after", after, afterLabel]]) {
      list.push({ name: `${index}-${kind}`, seconds: HOLD, src: resolve(root, path),
        html: `<div class="head">Echelon redesign · ${title}</div><img class="shot" src="__SRC__"><div class="tag ${kind}">${label}</div>` });
    }
  });
  list.push({ name: "close", seconds: CLOSE, html: `<div class="center"><h1>${SET.closeTitle}</h1><p>${SET.closeText}</p><div class="brand">ECHELON<small>playechelon.org</small></div></div>` });
  return list;
}

const work = await mkdtemp(join(tmpdir(), "echelon-before-after-"));
try {
  const list = slides();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    for (const slide of list) {
      const src = slide.src ? `data:image/png;base64,${await b64(slide.src)}` : "";
      await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body>${slide.html.replace("__SRC__", src)}</body></html>`);
      await page.evaluate(() => document.fonts.ready);
      if (!(await page.evaluate(() => document.fonts.check("700 64px Display")))) throw new Error("Display font failed to load");
      await page.screenshot({ path: join(work, `${slide.name}.png`) });
    }
  } finally { await browser.close(); }
  // Before -> after uses a left wipe; every other cut is a short fade.
  const inputs = list.flatMap(slide => ["-loop", "1", "-framerate", "30", "-t", String(slide.seconds + WIPE), "-i", join(work, `${slide.name}.png`)]);
  let graph = list.map((_, i) => `[${i}:v]format=yuv420p,setsar=1[s${i}]`).join(";");
  let previous = "s0", offset = list[0].seconds;
  for (let i = 1; i < list.length; i++) {
    const transition = list[i].name.endsWith("-after") ? "wipeleft" : "fade";
    const label = i === list.length - 1 ? "joined" : `x${i}`;
    graph += `;[${previous}][s${i}]xfade=transition=${transition}:duration=${WIPE}:offset=${offset.toFixed(3)}[${label}]`;
    previous = label; offset += list[i].seconds;
  }
  const total = offset + WIPE;
  graph += ";[joined]scale=in_range=full:out_range=tv,format=yuv420p[v]";
  await writeFile(join(work, "score.wav"), score(total, { beat: 0.8, notes: [98, 110, 130.81, 123.47] }));
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...inputs, "-i", join(work, "score.wav"),
    "-filter_complex", graph, "-map", "[v]", "-map", `${list.length}:a:0`, ...xEncode, "-t", total.toFixed(3),
    destination], { stdio: "inherit" });
  console.log(destination);
  console.log("duration_seconds", total.toFixed(2));
  console.log("video_sha256", createHash("sha256").update(await readFile(destination)).digest("hex"));
} finally { await rm(work, { recursive: true, force: true }); }
