"""Edit the verified Phase 38C candidate capture into a mobile-readable X video (v2).

v2 keeps the v1 footage and score but replaces the small drawtext captions with
large Playwright-rendered cards (Echelon's own Cormorant display font), adds the
500k continuation result and states that the experimental setup changed.

Source frames (600 x 1920x1080 JPEG, 30 FPS) come from:
  node web/field-arena/capture-gameplay.mjs --candidates
This script only edits rendered frames of a recorded replay. It never simulates
or invents a match.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "docs" / "phase40b" / "promo"
SOURCE = ROOT / "docs" / "phase38c" / "material-replay.json"
CARDS = ROOT / "web" / "scripts" / "render-phase40b-promo-cards.mjs"

# (card, start, end) in output seconds.
TIMELINE = [
    ("01-hook", 0, 3),
    ("02-change", 3, 7),
    ("03-replay", 7, 15.5),
    ("04-results", 15.5, 20.5),
    ("05-closing", 20.5, 25),
]
ZOOM = "crop=1440:810:240:120,scale=1920:1080:flags=lanczos"


def load_v1():
    spec = importlib.util.spec_from_file_location("promo_v1", Path(__file__).with_name("make-phase40b-promo.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--frames", type=Path, required=True)
    parser.add_argument("--ffmpeg", default=os.environ.get("FFMPEG_EXE", "ffmpeg"))
    args = parser.parse_args()
    frames = args.frames.resolve()
    files = sorted(frames.glob("[0-9][0-9][0-9][0-9].jpg"))
    if len(files) != 600 or any(p.name != f"{i:04}.jpg" for i, p in enumerate(files)):
        raise SystemExit("Expected 600 consecutive, 30 FPS verified capture frames")
    if not SOURCE.exists():
        raise SystemExit("Missing verified replay")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        load_v1().original_score(work / "score.wav")
        subprocess.run(["node", str(CARDS), str(work / "cards")], check=True, cwd=ROOT / "web")
        inputs = ["-framerate", "30", "-i", str(frames / "%04d.jpg"), "-i", str(work / "score.wav")]
        for name, _, _ in TIMELINE:
            inputs += ["-loop", "1", "-framerate", "30", "-i", str(work / "cards" / f"{name}.png")]
        graph = (
            "[0:v]fps=30,format=yuv420p,split=4[raw1][raw2][raw3][last];"
            f"[raw1]trim=start=9:end=12,setpts=PTS-STARTPTS,{ZOOM}[combat];"
            "[raw2]trim=start=0:end=4,setpts=PTS-STARTPTS[approach];"
            f"[raw3]trim=start=7:end=20,setpts=PTS-STARTPTS,{ZOOM}[battle];"
            f"[last]trim=start_frame=599:end_frame=600,setpts=PTS-STARTPTS,loop=149:1:0,{ZOOM}[plate];"
            # loop= emits the held frames with collapsed timestamps; renumber them so the
            # timed card overlays see a clean 30 FPS timeline.
            "[combat][approach][battle][plate]concat=n=4:v=1:a=0,setpts=N/(30*TB),format=yuv420p[base0];"
        )
        previous = "base0"
        for index, (_, start, end) in enumerate(TIMELINE):
            label = f"base{index + 1}" if index + 1 < len(TIMELINE) else "composited"
            graph += (f"[{previous}][{index + 2}:v]overlay=0:0:shortest=0:eof_action=pass:"
                      f"enable='between(t,{start},{end - 0.001})'[{label}];")
            previous = label
        graph += "[composited]scale=in_range=full:out_range=tv,format=yuv420p[v]"
        destination = OUTPUT / "echelon-learning-x-v2.mp4"
        subprocess.run([
            args.ffmpeg, "-y", "-hide_banner", "-loglevel", "error", *inputs,
            "-filter_complex", graph, "-map", "[v]", "-map", "1:a:0",
            "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-profile:v", "high",
            "-r", "30", "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709",
            "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "192k",
            "-t", "25", "-movflags", "+faststart", str(destination),
        ], check=True)
    subprocess.run([args.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
                    "-ss", "17", "-i", str(destination), "-frames:v", "1",
                    str(OUTPUT / "promotional-still-v2.png")], check=True)
    print(destination)
    print("video_sha256", hashlib.sha256(destination.read_bytes()).hexdigest())
    print("source_replay_sha256", hashlib.sha256(SOURCE.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
