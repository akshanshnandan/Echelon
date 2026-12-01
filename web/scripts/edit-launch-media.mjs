import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";

const work = "node_modules/.cache/launch-capture";
const publicPath = "public/launch";
const ffmpeg = process.env.FFMPEG_EXE ?? "ffmpeg";
const font = process.env.LAUNCH_FONT ?? (process.platform === "win32"
  ? `${process.env.WINDIR ?? "C:/Windows"}/Fonts/georgiab.ttf`
  : "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf");
const marks = JSON.parse(readFileSync(`${work}/markers.json`, "utf8"));
const battle = `${work}/battle.webm`;
const screen = `${work}/interface.webm`;
mkdirSync(publicPath, { recursive: true });
mkdirSync("../docs/launch", { recursive: true });
copyFileSync(font, `${work}/title.ttf`);

function ff(args) {
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
}

function duration(path) {
  const output = spawnSync(ffmpeg, ["-hide_banner", "-i", path], { encoding: "utf8" }).stderr;
  const match = /Duration: (\d+):(\d+):([\d.]+)/.exec(output);
  if (!match) throw new Error(`No duration reported for ${path}`);
  return +match[1] * 3600 + +match[2] * 60 + +match[3];
}

const title = (copy, x, y, size) => `drawtext=fontfile=${work}/title.ttf:text='${copy}':x=${x}:y=${y}:fontsize=${size}:fontcolor=0xefe0b6`;
const label = (copy, subtitle) => [
  "drawbox=x=38:y=556:w=420:h=112:color=0x161b15@0.92:t=fill",
  "drawbox=x=38:y=556:w=4:h=112:color=0xe5c687:t=fill",
  title(copy, 60, 573, 37), title(subtitle, 61, 622, 21),
].join(",");
const fit = "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:0x171b15,setsar=1,fps=25:start_time=0";
const cropFocus = "crop=850:478:300:128";
ff(["-i", `${work}/engagement.png`, "-vf", `${cropFocus},scale=1280:720`, "-frames:v", "1", "-q:v", "3",
  `${publicPath}/field-command.jpg`]);
ff(["-i", `${work}/engagement.png`, "-vf", [
  "crop=1120:588:100:118", "scale=1200:630",
  "drawbox=x=34:y=36:w=492:h=139:color=0x151a14@0.93:t=fill",
  "drawbox=x=34:y=36:w=5:h=139:color=0xe5c687:t=fill",
  title("ECHELON", 61, 52, 63), title("FIELD COMMAND", 64, 125, 24),
].join(","), "-frames:v", "1", "-q:v", "3", `${publicPath}/echelon-og.jpg`]);

// The report cue begins just after the browser changes to the report view.
const resultAudio = duration(battle) - 5.8;
const screenStart = Number(process.env.LAUNCH_REPORT_START ?? marks.report + 2);
const offset = duration(screen) - duration(battle);
const clips = [
  { name: "opening", source: screen, from: offset + marks.engagement, audio: marks.engagement, seconds: 5,
    crop: "crop=1056:594:210:115", overlay: label("FIELD COMMAND", "CROSSROADS   /   15 VS 15") },
  { name: "draft", source: screen, from: marks.draft + 0.10, audio: 7.4, seconds: 1.8, crop: "crop=1120:630:100:260" },
  { name: "deployment", source: screen, from: marks.deploy + 0.10, audio: 8.9, seconds: 1.9 },
  { name: "movement", source: screen, from: offset + 0.55, audio: 0.55, seconds: 3.5 },
  { name: "routing", source: screen, from: offset + marks.routing - 1.6, audio: marks.routing - 1.6, seconds: 5 },
  { name: "report", source: screen, from: screenStart, audio: resultAudio, seconds: 2.1, crop: "crop=1220:686:105:0" },
  { name: "end", source: `${publicPath}/field-command.jpg`, audio: resultAudio + 2.1, seconds: 3.7, still: true,
    overlay: [
      "drawbox=x=0:y=0:w=iw:h=ih:color=0x161b15@0.78:t=fill",
      title("ECHELON", "(w-tw)/2", 259, 100), title("PLAY FIELD COMMAND", "(w-tw)/2", 374, 31),
    ].join(",") },
];

for (const clip of clips) {
  const picture = clip.still ? ["-loop", "1", "-i", clip.source] : ["-ss", String(clip.from), "-i", clip.source];
  ff([...picture, "-ss", String(clip.audio), "-i", battle, "-t", String(clip.seconds), "-map", "0:v:0", "-map", "1:a:0",
    "-vf", [clip.crop, fit, clip.overlay].filter(Boolean).join(","),
    "-af", `volume=6dB,alimiter=limit=0.85:level=false,apad,afade=t=in:d=0.045,afade=t=out:st=${clip.seconds - .1}:d=0.1`,
    "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-ar", "48000", `${work}/${clip.name}.mp4`]);
}
function edit(parts, destination) {
  const cuts = parts.map(({ seconds, name }, index) => ({
    input: `${work}/${name}.mp4`,
    filters: `[${index}:v]trim=duration=${seconds},setpts=PTS-STARTPTS[v${index}];[${index}:a]atrim=duration=${seconds},asetpts=PTS-STARTPTS[a${index}]`,
    labels: `[v${index}][a${index}]`,
  }));
  const concat = cuts.map(cut => cut.filters).join(";") + ";" + cuts.map(cut => cut.labels).join("") +
    `concat=n=${parts.length}:v=1:a=1[v][a]`;
  ff([...cuts.flatMap(cut => ["-i", cut.input]), "-filter_complex", concat, "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-r", "25", "-pix_fmt", "yuv420p", "-c:a", "aac",
    "-b:a", "160k", "-movflags", "+faststart", destination]);
}
edit(clips, `${publicPath}/echelon-trailer.mp4`);
edit([clips[0], clips[4], { ...clips[6], seconds: 2.2 }], "../docs/launch/echelon-x.mp4");
