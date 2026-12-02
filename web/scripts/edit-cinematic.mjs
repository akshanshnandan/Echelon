import { execFileSync } from "node:child_process";
import { copyFileSync, writeFileSync } from "node:fs";
import { scoreSamples } from "../src/gameplay/score.ts";

const work = "node_modules/.cache/cinematic";
const ffmpeg = process.env.FFMPEG_EXE ?? "ffmpeg";
const font = process.env.LAUNCH_FONT ?? (process.platform === "win32"
  ? `${process.env.WINDIR ?? "C:/Windows"}/Fonts/georgiab.ttf`
  : "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf");
copyFileSync(font, `${work}/title.ttf`);
const hudStart = Number(process.env.CINEMATIC_HUD_START ?? "9.6");
const image = `${work}/breaking-0080.jpg`;
const grade = "eq=contrast=1.12:brightness=-0.045:saturation=1.17,vignette=PI/5";
const bars = "drawbox=x=0:y=0:w=iw:h=74:color=0x111210:t=fill,drawbox=x=0:y=ih-74:w=iw:h=74:color=0x111210:t=fill";
const title = (text, y, size, wait) => `drawtext=fontfile=${work}/title.ttf:text='${text}':x=(w-tw)/2:y=${y}:fontsize=${size}:fontcolor=0xefe0b6:alpha='clip((t-${wait})*1.8,0,1)'`;
function wav(path, seconds) {
  const rate = 32000, samples = scoreSamples(rate, seconds);
  const pcm = Buffer.alloc(44 + samples.length * 2);
  pcm.write("RIFF", 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write("WAVEfmt ", 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28);
  pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(samples.length * 2, 40);
  for (const [i, sample] of samples.entries()) pcm.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  writeFileSync(path, pcm);
}

const march = { name: "march", length: 3.5 };
const contact = { name: "contact", length: 5.2 };
const charge = { name: "charge", length: 4 };
const selection = { from: hudStart, length: 3.3, capture: "hud" };
const roster = { from: 1.1, length: 2.2, capture: "draft", crop: "crop=1400:788:20:0" };
const breaking = { name: "breaking", length: 6.7 };
const climax = { name: "climax", length: 5.4 };
const reveal = { length: 4.2, title: true };

function render(parts, output, name) {
  const duration = parts.reduce((sum, part) => sum + part.length, 0);
  const score = `${work}/${name}-score.wav`;
  wav(score, duration);
  const args = [], graph = [], labels = [];
  let input = 0;
  for (const [index, part] of parts.entries()) {
    const video = input++;
    if (part.title) args.push("-loop", "1", "-framerate", "30", "-i", image);
    else if (part.capture) args.push("-ss", String(part.from), "-t", String(part.length + .3), "-i", `${work}/${part.capture}.webm`);
    else args.push("-framerate", "30", "-i", `${work}/${part.name}-%04d.jpg`);
    const filters = [part.crop, "scale=1920:1080:out_range=tv", "setsar=1", "settb=AVTB", `trim=duration=${part.length}`, "setpts=PTS-STARTPTS", part.capture ? undefined : grade, part.capture ? undefined : bars];
    if (part.title) filters.push("drawbox=x=0:y=0:w=iw:h=ih:color=0x131810@0.63:t=fill",
      title("ECHELON", 406, 142, .15), title("playechelon.org", 587, 49, .55));
    graph.push(`[${video}:v]${filters.filter(Boolean).join(",")}[v${index}]`);
    const trim = `atrim=duration=${part.length},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo`;
    if (part.title || part.capture) graph.push(`anullsrc=r=48000:cl=stereo,${trim}[a${index}]`);
    else {
      const audio = input++;
      args.push("-i", `${work}/${part.name}.wav`);
      graph.push(`[${audio}:a]apad,${trim},volume=1.25,afade=t=in:d=0.06,afade=t=out:st=${part.length - .1}:d=0.1[a${index}]`);
    }
    labels.push(`[v${index}][a${index}]`);
  }
  graph.push(`${labels.join("")}concat=n=${parts.length}:v=1:a=1[v][effects]`,
    `[${input}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=1.44[score]`,
    "[effects][score]amix=inputs=2:normalize=0,alimiter=limit=.84:level=false[a]");
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...args, "-i", score,
    "-filter_complex", graph.join(";"), "-map", "[v]", "-map", "[a]", "-fps_mode", "vfr",
    "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-g", "60", "-maxrate", "9M", "-bufsize", "18M", "-pix_fmt", "yuv420p", "-color_range", "tv", "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart", output], { stdio: "inherit" });
}

render([contact, charge, march, selection, roster, breaking, climax, reveal], "public/launch/echelon-trailer.mp4", "main");
render([{ ...contact, length: 4.2 }, { ...charge, length: 3.2 }, { ...selection, length: 3 },
  { ...breaking, length: 3.8 }, { ...reveal, length: 3.4 }], "../docs/launch/echelon-x.mp4", "short");

const social = ["scale=1200:630:force_original_aspect_ratio=increase", "crop=1200:630", grade,
  "drawbox=x=0:y=450:w=iw:h=180:color=0x11151b@0.9:t=fill",
  "drawbox=x=52:y=473:w=82:h=2:color=0xb69255:t=fill",
  `drawtext=fontfile=${work}/title.ttf:text='ECHELON':x=52:y=490:fontsize=67:fontcolor=0xefe0b6`,
  `drawtext=fontfile=${work}/title.ttf:text='playechelon.org':x=55:y=570:fontsize=24:fontcolor=0xe1c38d`];
execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-i", image,
  "-vf", social.join(","), "-frames:v", "1", "-q:v", "3", "public/launch/echelon-og.jpg"], { stdio: "inherit" });
