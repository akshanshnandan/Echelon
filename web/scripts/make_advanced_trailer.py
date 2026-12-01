"""Cut a silent trailer from authentic large battle, trained Arena, and Lab clips."""
from pathlib import Path
import subprocess

import imageio_ffmpeg


ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
CLIPS = (("phase18_grand_command.webm", 4),
         ("phase21_trained_live_arena.webm", 4),
         ("phase21_final_laboratory.webm", 6))


def main():
    for name, seconds in CLIPS:
        path = DOCS / name
        if not path.is_file():
            raise FileNotFoundError(f"Capture the original browser clip first: {path}")
        _, duration = imageio_ffmpeg.count_frames_and_secs(str(path))
        if duration < seconds:
            raise ValueError(f"Source clip is shorter than its trailer segment: {path}")
    filters = [f"[{index}:v]trim=duration={seconds},setpts=PTS-STARTPTS,"
               f"fps=20,scale=960:600,setsar=1,format=yuv420p[v{index}]"
               for index, (_, seconds) in enumerate(CLIPS)]
    filters.append("".join(f"[v{index}]" for index in range(len(CLIPS))) +
                   f"concat=n={len(CLIPS)}:v=1:a=0[out]")
    output = DOCS / "phase21_trained_research_trailer.webm"
    command = [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error"]
    for name, _ in CLIPS:
        command.extend(["-i", str(DOCS / name)])
    command.extend(["-filter_complex", ";".join(filters), "-map", "[out]",
                    "-an", "-c:v", "libvpx-vp9", "-deadline", "realtime",
                    "-cpu-used", "8", "-b:v", "900k", str(output)])
    subprocess.run(command, check=True)
    frames, duration = imageio_ffmpeg.count_frames_and_secs(str(output))
    if output.stat().st_size < 100_000 or not 13.5 <= duration <= 14.5 or frames < 250:
        raise RuntimeError("Trailer output did not pass duration and size checks")
    print(f"Created {output} ({frames} source-derived frames, {duration:.1f}s, no audio)")


if __name__ == "__main__":
    main()
