"""Assemble a silent 20-second trailer from five authentic Echelon captures."""
from pathlib import Path
import subprocess

import imageio_ffmpeg


ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
CLIPS = (
    "phase18_grand_command.webm",
    "phase18_ai_arena.webm",
    "phase18_ai_duel.webm",
    "phase18_routing_morale.webm",
    "phase18_research_lab.webm",
)


def main():
    inputs = [DOCS / name for name in CLIPS]
    missing = [str(path) for path in inputs if not path.is_file()]
    if missing:
        raise FileNotFoundError(f"Capture the browser clips first: {missing}")
    output = DOCS / "phase18_original_trailer.webm"
    filters = []
    for index in range(len(inputs)):
        filters.append(f"[{index}:v]trim=duration=4,setpts=PTS-STARTPTS,"
                       f"fps=20,scale=960:600,setsar=1,format=yuv420p[v{index}]")
    filters.append("".join(f"[v{index}]" for index in range(len(inputs))) +
                   f"concat=n={len(inputs)}:v=1:a=0[out]")
    command = [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error"]
    for path in inputs:
        command.extend(["-i", str(path)])
    command.extend(["-filter_complex", ";".join(filters), "-map", "[out]",
                    "-an", "-c:v", "libvpx-vp9", "-deadline", "realtime",
                    "-cpu-used", "8", "-b:v", "900k", str(output)])
    subprocess.run(command, check=True)
    if output.stat().st_size < 100_000:
        raise RuntimeError("Trailer output is unexpectedly small")
    print(f"Created {output} ({output.stat().st_size:,} bytes, no audio)")


if __name__ == "__main__":
    main()
