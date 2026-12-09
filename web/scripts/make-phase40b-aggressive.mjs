// Edit the verified Phase 38A Arena showcase (Aggressive vs Defensive) into a short X video.
// Frames come from a recorded, digest-verified replay:
//   node web/field-arena/capture-gameplay.mjs --v2 --frames-only --clip=aggressive-clash:195:475:80:55:3.4
// This script re-verifies the replay, then only cuts, speeds up (labelled) and captions those frames.
// Usage: node web/scripts/make-phase40b-aggressive.mjs [frames-directory]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { renderCards, score, xEncode } from "./promo-cards-lib.mjs";

const root = resolve(import.meta.dirname, "../..");
const frames = resolve(process.argv[2] ?? resolve(root, "runs/arena-v2/capture/aggressive-clash"));
const source = resolve(root, "docs/phase38a/showcase.json");
const destination = resolve(root, "docs/phase40b/promo/echelon-aggressive-vs-defensive.mp4");
const ffmpeg = process.env.FFMPEG_EXE ?? "ffmpeg";
const FIRST_TICK = 195, FRAMES_PER_TICK = 6, SPEED = 5;

const recording = JSON.parse(await readFile(source, "utf8"));
const { scenario, battle } = recording;
const result = battle.final.result;
const redRouted = battle.final.units.filter(unit => unit.side === "red" && unit.routing).length;
const redTotal = battle.final.units.filter(unit => unit.side === "red").length;
if (scenario.blue !== "aggressive" || scenario.red !== "defensive" || result.winner !== "blue")
  throw new Error("Showcase no longer matches the Aggressive (Blue) victory over Defensive (Red)");
const verified = execFileSync(process.execPath, ["web/field-arena/run-v2.mjs", "--verify", source, join(tmpdir(), "echelon-aggressive-frames.json")],
  { cwd: root, encoding: "utf8" });
if (!verified.includes(battle.digest)) throw new Error("Replay verification failed");

const count = (await readdir(frames)).filter(name => /^\d{4}\.jpg$/.test(name)).length;
if (count < 1600) throw new Error(`Expected the 1680-frame aggressive-clash capture, found ${count}`);
const at = tick => (tick - FIRST_TICK) * FRAMES_PER_TICK;

const cards = {
  "01-hook": `<div class="band top"><div class="eyebrow">Echelon · AI Arena</div><h1>This AI general only<br>knows how to <em>attack</em></h1></div>`,
  "02-replay": `<div class="tag"><b>Recorded replay · ${SPEED}× speed</b><span>Blue: Aggressive · Red: Defensive</span></div>`,
  "03-result": `<div class="dim"></div><div class="ledger"><div class="eyebrow">Final result · verified replay</div><h2>Aggressive wins</h2>
    <p>${result.reason} at tick ${battle.final.tick}: ${redRouted} of ${redTotal} Defensive regiments routed.<br>15 v 15 · seed ${scenario.seed} · ${scenario.map}</p>
    <p>Development benchmark: Aggressive won 97 of 108 matches against three other programmed generals.</p></div>`,
  "04-closing": `<div class="dim"></div><div class="closing"><h2>Every Arena battle is a<br>deterministic, verifiable replay</h2><p>Open-source historical tactics and AI research</p></div>
    <div class="brand">ECHELON<small>playechelon.org</small></div>`,
};

const work = await mkdtemp(join(tmpdir(), "echelon-aggressive-"));
try {
  await renderCards(cards, join(work, "cards"));
  // A: 3.5 s at 1x from first contact. B: the main fight at a labelled 5x. C: 8 s hold of the last frame.
  const aStart = at(205), aEnd = aStart + 105, bEnd = count;
  const bFrames = Math.floor((bEnd - aEnd) / SPEED);
  const timeline = [["01-hook", 0, 3.5], ["02-replay", 3.5, 3.5 + bFrames / 30], ["03-result", 3.5 + bFrames / 30, 3.5 + bFrames / 30 + 4.6]];
  const total = 3.5 + bFrames / 30 + 8;
  timeline.push(["04-closing", timeline[2][2], total]);
  let graph = "[0:v]fps=30,format=yuv420p,split=3[r1][r2][r3];"
    + `[r1]trim=start_frame=${aStart}:end_frame=${aEnd},setpts=PTS-STARTPTS[a];`
    + `[r2]trim=start_frame=${aEnd}:end_frame=${bEnd},setpts=PTS-STARTPTS,select='not(mod(n\\,${SPEED}))',setpts=N/(30*TB)[b];`
    + `[r3]trim=start_frame=${bEnd - 1}:end_frame=${bEnd},setpts=PTS-STARTPTS,loop=${8 * 30 - 1}:1:0[c];`
    + "[a][b][c]concat=n=3:v=1:a=0,setpts=N/(30*TB),format=yuv420p[base0];";
  const inputs = ["-framerate", "30", "-i", join(frames, "%04d.jpg"), "-i", join(work, "score.wav")];
  let previous = "base0";
  timeline.forEach(([name, start, end], index) => {
    inputs.push("-loop", "1", "-framerate", "30", "-i", join(work, "cards", `${name}.png`));
    const label = index === timeline.length - 1 ? "composited" : `base${index + 1}`;
    graph += `[${previous}][${index + 2}:v]overlay=0:0:eof_action=pass:enable='between(t,${start.toFixed(3)},${(end - 0.001).toFixed(3)})'[${label}];`;
    previous = label;
  });
  graph += "[composited]scale=in_range=full:out_range=tv,format=yuv420p[v]";
  await writeFile(join(work, "score.wav"), score(total, { beat: 0.6, notes: [98, 110, 98, 146.83] }));
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...inputs, "-filter_complex", graph,
    "-map", "[v]", "-map", "1:a:0", ...xEncode, "-t", total.toFixed(3), destination], { stdio: "inherit" });
  console.log(destination);
  console.log("duration_seconds", total.toFixed(2));
  console.log("video_sha256", createHash("sha256").update(await readFile(destination)).digest("hex"));
  console.log("source_replay_sha256", createHash("sha256").update(await readFile(source)).digest("hex"));
  console.log("battle_digest", battle.digest);
} finally { await rm(work, { recursive: true, force: true }); }
