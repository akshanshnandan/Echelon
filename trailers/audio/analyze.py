"""Objective analysis of rendered audio (we cannot listen, so we measure).

  python analyze.py file.wav [more.wav ...] [--png out.png] [--marks 0,3,8,13,23]

Prints integrated loudness (pyloudnorm, BS.1770), true peak (4x oversampled),
short-term loudness per second, silence gaps and onset strength; optionally
draws a spectrogram + short-term-loudness plot for visual inspection.
Also runs ffmpeg ebur128 as an independent cross-check when --ffmpeg is given.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess

import numpy as np
import soundfile as sf

import dsp


def short_term(x, sr, win=3.0, hop=0.5):
    import pyloudnorm as pyln
    meter = pyln.Meter(sr, block_size=0.4)
    out = []
    n = int(win * sr)
    for i in range(0, max(1, len(x) - int(hop * sr)), int(hop * sr)):
        seg = x[max(0, i + int(hop * sr) - n): i + int(hop * sr)]
        if len(seg) < int(0.4 * sr):
            out.append(-70)
            continue
        v = meter.integrated_loudness(seg.astype(np.float64))
        out.append(max(-70, v) if np.isfinite(v) else -70)
    return np.array(out)


def momentary_rms(x, sr, win=0.1):
    n = int(win * sr)
    k = len(x) // n
    r = np.sqrt((x[: k * n] ** 2).mean(1).reshape(k, n).mean(1))
    return dsp.to_db(r)


def ffmpeg_ebur128(path):
    import imageio_ffmpeg
    exe = imageio_ffmpeg.get_ffmpeg_exe()
    p = subprocess.run([exe, "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True)
    tail = p.stderr[p.stderr.rfind("Summary:"):]
    i = re.search(r"I:\s+(-?[\d.]+) LUFS", tail)
    lra = re.search(r"LRA:\s+(-?[\d.]+) LU", tail)
    tp = re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail)
    return {"ffmpeg_I_lufs": float(i.group(1)) if i else None, "ffmpeg_LRA": float(lra.group(1)) if lra else None,
            "ffmpeg_true_peak_dbfs": float(tp.group(1)) if tp else None}


def analyze(path, png=None, marks=None, use_ffmpeg=False):
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    rep = {"file": path, "dur_s": round(len(x) / sr, 3), "sr": sr}
    rep.update(dsp.report(x, sr))
    mr = momentary_rms(x, sr)
    quiet = mr < -60
    gaps, run = [], 0
    for i, q in enumerate(quiet):
        run = run + 1 if q else 0
        if run == 5:  # 0.5 s of near-silence
            gaps.append(round((i - 4) * 0.1, 1))
    rep["silent_gaps_start_s"] = gaps
    st = short_term(x, sr)
    rep["short_term_lufs_per_0.5s"] = [round(float(v), 1) for v in st]
    if use_ffmpeg:
        rep.update(ffmpeg_ebur128(path))
    if png:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from scipy.signal import spectrogram
        mono = x.mean(1)
        f, t, S = spectrogram(mono, sr, nperseg=2048, noverlap=1536)
        fig, ax = plt.subplots(3, 1, figsize=(16, 9), sharex=True, gridspec_kw={"height_ratios": [3, 1, 1]})
        ax[0].pcolormesh(t, f, 10 * np.log10(S + 1e-12), shading="auto", vmin=-110, vmax=-30, cmap="magma")
        ax[0].set_yscale("symlog", linthresh=200)
        ax[0].set_ylim(30, 16000)
        ax[0].set_title(path.split("\\")[-1])
        ax[1].plot(np.arange(len(mr)) * 0.1, mr, lw=0.7)
        ax[1].set_ylabel("RMS 100ms dB")
        ax[1].set_ylim(-70, 0)
        ax[2].plot(np.arange(len(st)) * 0.5 + 0.5, st, lw=1)
        ax[2].set_ylabel("ST LUFS")
        ax[2].set_ylim(-45, -5)
        for a in ax:
            for mk in marks or []:
                a.axvline(mk, color="cyan", lw=0.8, alpha=0.7)
            a.grid(alpha=0.2)
        fig.tight_layout()
        fig.savefig(png, dpi=80)
        plt.close(fig)
        rep["png"] = png
    return rep


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--png")
    ap.add_argument("--marks", default="")
    ap.add_argument("--ffmpeg", action="store_true")
    a = ap.parse_args()
    marks = [float(v) for v in a.marks.split(",") if v]
    for i, fp in enumerate(a.files):
        png = a.png.replace(".png", f"_{i}.png") if a.png and len(a.files) > 1 else a.png
        print(json.dumps(analyze(fp, png, marks, a.ffmpeg)))
