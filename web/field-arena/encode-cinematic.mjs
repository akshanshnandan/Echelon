import { execFileSync } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { duration, fps } from "./cinematic-timeline.mjs";

const root = resolve(import.meta.dirname, "../..");
const work = resolve(root, "runs/field-arena/phase35c-render");
const frames = resolve(work, "frames");
const files = (await readdir(frames)).filter(name => /^\d{5}\.jpg$/.test(name)).sort();
if (files.length !== duration * fps || files.some((name, index) => name !== `${String(index).padStart(5, "0")}.jpg`))
  throw new Error(`Expected ${duration * fps} consecutive offline-rendered 60 FPS frames, found ${files.length}`);
const hashes = new Set();
for (const file of files) hashes.add(createHash("sha256").update(await readFile(resolve(frames, file))).digest("hex"));
if (hashes.size !== files.length) throw new Error(`Only ${hashes.size} distinct frames out of ${files.length}`);
const output = resolve(root, "docs/experimental-battlefield/captures/arena-cinematic-v2.mp4");
const source = JSON.parse(await readFile(resolve(root, "docs/experimental-battlefield/captures/arena-cinematic-source.json")));
const ffmpeg = process.env.FFMPEG_EXE ?? "ffmpeg";
execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-framerate", String(fps),
  "-start_number", "0", "-i", resolve(frames, "%05d.jpg"), "-i", resolve(work, "arena-cinematic.wav"),
  "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
  "-vf", "scale=in_range=full:out_range=tv,format=yuv420p", "-pix_fmt", "yuv420p",
  "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-r", String(fps), "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
  "-t", String(duration), "-movflags", "+faststart", output], { cwd: root, stdio: "inherit" });
const bytes = (await stat(output)).size;
process.stdout.write(JSON.stringify({ output, bytes, frames: files.length, distinctSourceFrames: hashes.size,
  fps, seconds: duration, sourceDigest: source.digest }) + "\n");
