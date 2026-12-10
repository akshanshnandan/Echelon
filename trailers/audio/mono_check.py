"""Mono-compatibility analysis: correlation by band, side/mid, mono fold-down loss."""
import sys, json
import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy.signal import butter, sosfiltfilt

BANDS = [(20, 150), (150, 1000), (1000, 5000), (5000, 20000)]


def band(x, lo, hi, sr):
    sos = butter(4, [lo, min(hi, sr / 2 * 0.95)], btype="band", fs=sr, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def corr(x):
    l, r = x[:, 0], x[:, 1]
    d = np.sqrt((l * l).sum() * (r * r).sum()) + 1e-20
    return float((l * r).sum() / d)


def report(path):
    x, sr = sf.read(path, dtype="float64", always_2d=True)
    meter = pyln.Meter(sr)
    st = meter.integrated_loudness(x)
    mono = (x[:, 0] + x[:, 1]) / 2
    mo = meter.integrated_loudness(np.stack([mono, mono], 1))  # mono played on 2 speakers
    m, s = mono, (x[:, 0] - x[:, 1]) / 2
    out = {"file": path.split("\\")[-1], "lufs": round(st, 2), "mono_fold_loss_db": round(mo - st, 2),
           "mono1ch_lufs": round(meter.integrated_loudness(mono), 2),
           "corr": round(corr(x), 3),
           "side_minus_mid_db": round(10 * np.log10((s * s).sum() / ((m * m).sum() + 1e-20)), 2),
           "band_corr": {f"{lo}-{hi}": round(corr(band(x, lo, hi, sr)), 3) for lo, hi in BANDS}}
    # worst 1 s windows (lowest correlation, weighted to loud windows)
    w = sr
    win = []
    for i in range(0, len(x) - w, w // 2):
        seg = x[i:i + w]
        e = (seg ** 2).mean()
        if e > 1e-6:
            win.append((round(i / sr, 1), round(corr(seg), 2)))
    win.sort(key=lambda t: t[1])
    out["lowest_corr_windows"] = win[:6]
    return out


if __name__ == "__main__":
    for p in sys.argv[1:]:
        print(json.dumps(report(p)))
