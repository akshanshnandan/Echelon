import { spawn, execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { duration, fps, moment } from "./cinematic-timeline.mjs";
import { integrated, mediaDirectory, renderDirectory, sourceFile } from "./cinematic-files.mjs";

const root = resolve(import.meta.dirname, "../..");
const source = resolve(root, sourceFile);
const work = resolve(root, renderDirectory);
const stills = resolve(root, mediaDirectory);
const unedited = process.argv.includes("--unedited");
if (unedited && !integrated) throw new Error("Unedited capture requires ECHELON_INTEGRATED_TRAILER=1");
const sampleOnly = process.argv.includes("--sample");
await mkdir(work, { recursive: true });
await mkdir(stills, { recursive: true });
const framesPath = resolve(work, "verified-frames.json");
const verification = execFileSync(process.execPath, ["web/field-arena/run.mjs", "--verify", source, "--frames", framesPath],
  { cwd: root, encoding: "utf8" }).trim();
const recording = JSON.parse(await readFile(source, "utf8"));
const reproduced = JSON.parse(await readFile(framesPath, "utf8"));
if (reproduced.digest !== recording.digest || reproduced.frames.at(-1)?.tick !== recording.final.tick)
  throw new Error("Recording verification and complete snapshot reproduction disagree");
process.stdout.write(`${verification}; ${reproduced.frames.length} full snapshots\n`);

const port = integrated ? "4391" : "5184";
const preview = `http://127.0.0.1:${port}/experimental/battlefield/`;
const server = spawn(process.execPath, ["web/experimental/battlefield/serve.mjs"],
  { cwd: root, env: { ...process.env, ECHELON_ARENA_PORT: port }, stdio: "ignore" });
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if(server.exitCode!==null)throw new Error("Arena server exited during startup");
    try { ready = (await fetch(preview)).ok; } catch { /* startup */ }
    if (ready) break;
    await new Promise(resolveWait => setTimeout(resolveWait, 250));
  }
  if (!ready) throw new Error("Local Arena preview did not start");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(preview);
  await page.waitForFunction(() => !!window.loadCinematicRecording);
  await page.addStyleTag({ content: `body{margin:0!important} .theater{position:fixed!important;inset:0!important;
    width:1920px!important;height:1080px!important;max-width:none!important;aspect-ratio:auto!important;
    border:0!important;outline:0!important} .theater canvas{width:1920px!important;height:1080px!important}` });
  await page.evaluate(payload => window.loadCinematicRecording(payload.recording, payload.frames),
    { recording, frames: integrated ? reproduced.frames.slice(0,260) : reproduced.frames });
  await page.evaluate(() => {
    const output = document.createElement("canvas");
    output.width = 1920; output.height = 1080;
    window.cinematicOutput = output;
  });

  async function render(time, png = false) {
    const state = unedited ? {tick:128+time*5, x:77, y:54, zoom:1.85} : moment(time);
    const data = await page.evaluate(({ time, state, png, integrated, unedited }) => {
      window.previewBattlefield({ tick: state.tick, x: state.x, y: state.y, zoom: state.zoom,
        pitch: .66, renderer: "sprites", fidelity: "high", effects: true, cinema: true, lockedCamera: true });
      const output = window.cinematicOutput;
      const ctx = output.getContext("2d", { alpha: false });
      ctx.drawImage(document.querySelector("#sprites"), 0, 0, 1920, 1080);
      if(unedited)return output.toDataURL("image/jpeg",.91).split(",")[1];
      const vignette = ctx.createRadialGradient(960, 500, 240, 960, 520, 1120);
      vignette.addColorStop(0, "#10192300"); vignette.addColorStop(1, integrated?"#0a111978":"#0a1119ac");
      ctx.fillStyle = vignette; ctx.fillRect(0, 0, 1920, 1080);
      const shade = ctx.createLinearGradient(0, 0, 0, 1080);
      shade.addColorStop(0, "#0b111fc0"); shade.addColorStop(.22, "#0b111f00");
      shade.addColorStop(.76, "#0b111f00"); shade.addColorStop(1, "#0b111fc4");
      ctx.fillStyle = shade; ctx.fillRect(0, 0, 1920, 1080);
      if(integrated){
        ctx.textBaseline="middle";
        if(time<2.6){
          ctx.fillStyle="#e3caa0";ctx.font="700 21px Georgia";
          ctx.fillText("ECHELON  /  V2 GAMEPLAY PREVIEW",64,64);
        }
        if(time>=20.5){
          const alpha=Math.min(1,(time-20.5)/.65);
          ctx.fillStyle="rgba(11,17,25,"+(.71*alpha)+")";ctx.fillRect(0,0,1920,1080);
          ctx.save();ctx.globalAlpha=alpha;ctx.textAlign="center";
          ctx.fillStyle="#f3e5c9";ctx.font="700 112px Georgia";ctx.fillText("ECHELON",960,485);
          ctx.fillStyle="#decba5";ctx.font="600 26px Arial";ctx.fillText("V2 IN DEVELOPMENT",960,596);
          ctx.font="22px Arial";ctx.fillText("playechelon.org",960,646);ctx.restore();
        }
        return output.toDataURL(png?"image/png":"image/jpeg",png?undefined:.91).split(",")[1];
      }
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#e9d4a5"; ctx.font = "700 23px Georgia";
      ctx.fillText("ECHELON  /  ARENA", 64, 68);
      ctx.fillStyle = "#c6c0ad"; ctx.font = "16px Arial";
      ctx.fillText("RECORDED AI BATTLE   ·   CROSSROADS 15v15", 65, 98);
      const labels = [
        { x: 65, color: "#a5c9eb", caption: "BLUE GENERAL", name: "NATIVE COMMANDER", align: "left" },
        { x: 1855, color: "#e9a18a", caption: "RED GENERAL", name: "OBJECTIVE STRATEGY", align: "right" },
      ];
      for (const label of labels) {
        ctx.textAlign = label.align; ctx.fillStyle = label.color; ctx.font = "700 16px Arial";
        ctx.fillText(label.caption, label.x, 151);
        ctx.fillStyle = "#f5e9ce"; ctx.font = "700 23px Georgia";
        ctx.fillText(label.name, label.x, 181);
      }
      ctx.textAlign = "left";
      if (time >= 13 && time < 20) {
        const frame = window.cinematicFrameAt(state.tick);
        ctx.fillStyle = "#ddc495"; ctx.font = "700 18px Arial";
        ctx.fillText(frame.objective === "blue" ? "CROSSROADS  ·  BLUE HOLDS" :
          frame.objective === "red" ? "CROSSROADS  ·  RED HOLDS" : "CROSSROADS  ·  CONTESTED", 65, 1009);
      } else if (time < 13) {
        ctx.fillStyle = "#ddc495"; ctx.font = "700 18px Arial";
        ctx.fillText(["TWO ARMIES. ONE CROSSROADS.", "THE LINES ADVANCE", "THE CENTER IGNITES"][Math.min(state.shot, 2)], 65, 1009);
      }
      if (time >= 19.6) {
        const fade = Math.min(1, Math.max(0, (time - 19.6) / .85));
        ctx.fillStyle = `rgba(8, 15, 25, ${.78 * fade})`;
        ctx.fillRect(0, 0, 1920, 1080);
        ctx.save(); ctx.globalAlpha = fade;
        ctx.textAlign = "center";
        ctx.fillStyle = "#b99763"; ctx.font = "700 23px Arial";
        ctx.fillText("THE NEXT FRONTIER OF TACTICAL AI", 960, 421);
        ctx.fillStyle = "#f3e5c9"; ctx.font = "700 108px Georgia";
        ctx.fillText("ECHELON ARENA", 960, 535);
        ctx.fillStyle = "#e1c58f"; ctx.font = "700 37px Arial";
        ctx.fillText("IN DEVELOPMENT", 960, 613);
        ctx.restore();
      }
      return output.toDataURL(png ? "image/png" : "image/jpeg", png ? undefined : .93).split(",")[1];
    }, { time, state, png, integrated, unedited });
    return Buffer.from(data, "base64");
  }
  const selectedTime = process.argv.find(value => value.startsWith("--time="));
  const samples = selectedTime ? [Number(selectedTime.slice(7))] : integrated ?
    [0.7, 1.6, 4.8, 8.4, 10.8, 14.0, 16.4, 19.3, 22.1] : [1.5, 5.4, 9.5, 15.8, 18.3, 21.5];
  if (sampleOnly) {
    for (const time of samples) {
      const filename = resolve(work, `sample-${String(time).replace(".", "-")}.png`);
      await writeFile(filename, await render(time, true));
      process.stdout.write(`Sample ${filename}\n`);
    }
  } else {
    const frameDir = resolve(work, unedited ? "unedited" : "frames");
    await mkdir(frameDir, { recursive: true });
    const start = Number(process.argv.find(value => value.startsWith("--start="))?.slice(8) ?? 0);
    const frameRate = unedited ? 30 : fps;
    const frameCount = unedited ? 18 * frameRate : duration * fps;
    const limit = Number(process.argv.find(value => value.startsWith("--limit="))?.slice(8) ?? frameCount);
    for (let index = start; index < Math.min(frameCount, start + limit); index++) {
      const time = index / frameRate;
      const filename = resolve(frameDir, `${String(index).padStart(5, "0")}.jpg`);
      await writeFile(filename, await render(time));
      if (index % 60 === 0) process.stdout.write(`Rendered ${index}/${frameCount} genuine frames\n`);
    }
    if (!unedited && start + limit >= frameCount) for (const [name, time] of integrated ?
      [["armies-at-the-crossing.png",4.95],["cavalry-impact.png",1.15],["line-engagement.png",15.6]] :
      [["arena-armies.png",1.5],["arena-engagement.png",9.5],["arena-crossroads.png",16.5]])
      await writeFile(resolve(stills, name), await render(time, true));
    if(unedited && start===0 && limit>=frameCount) execFileSync(process.env.FFMPEG_EXE??"ffmpeg",
      ["-y","-v","error","-framerate","30","-i",resolve(frameDir,"%05d.jpg"),"-c:v","libx264","-preset","fast",
        "-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",resolve(stills,"integrated-gameplay.mp4")],{stdio:"inherit"});
  }
  if (pageErrors.length) throw new Error(pageErrors.join("\n"));
} finally {
  await browser?.close();
  server.kill();
}
