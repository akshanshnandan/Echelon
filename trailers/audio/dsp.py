"""DSP utilities: filters, synthetic hall IR, convolution reverb, bus compressor,
true-peak limiter and loudness measurement. Pure numpy/scipy."""
from __future__ import annotations

import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample_poly, lfilter

SR = 48000


def db(x):
    return 10 ** (x / 20.0)


def to_db(x):
    return 20 * np.log10(np.maximum(np.abs(x), 1e-12))


def lowpass(x, fc, order=2, sr=SR):
    sos = butter(order, min(fc, sr * 0.45), "low", fs=sr, output="sos")
    return sosfilt(sos, x, axis=0).astype(np.float32)


def highpass(x, fc, order=2, sr=SR):
    sos = butter(order, fc, "high", fs=sr, output="sos")
    return sosfilt(sos, x, axis=0).astype(np.float32)


def bandpass(x, lo, hi, order=2, sr=SR):
    sos = butter(order, [lo, min(hi, sr * 0.45)], "band", fs=sr, output="sos")
    return sosfilt(sos, x, axis=0).astype(np.float32)


def shelf(x, fc, gain_db, kind="low", sr=SR):
    """RBJ shelving biquad."""
    A = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * fc / sr
    alpha = np.sin(w0) / 2 * np.sqrt(2)
    cw = np.cos(w0)
    sA = 2 * np.sqrt(A) * alpha
    if kind == "low":
        b = [A * ((A + 1) - (A - 1) * cw + sA), 2 * A * ((A - 1) - (A + 1) * cw), A * ((A + 1) - (A - 1) * cw - sA)]
        a = [(A + 1) + (A - 1) * cw + sA, -2 * ((A - 1) + (A + 1) * cw), (A + 1) + (A - 1) * cw - sA]
    else:
        b = [A * ((A + 1) + (A - 1) * cw + sA), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - sA)]
        a = [(A + 1) - (A - 1) * cw + sA, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - sA]
    b = np.array(b) / a[0]
    a = np.array(a) / a[0]
    return lfilter(b, a, x, axis=0).astype(np.float32)


def peaking(x, fc, gain_db, q=1.0, sr=SR):
    A = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * fc / sr
    alpha = np.sin(w0) / (2 * q)
    b = np.array([1 + alpha * A, -2 * np.cos(w0), 1 - alpha * A])
    a = np.array([1 + alpha / A, -2 * np.cos(w0), 1 - alpha / A])
    return lfilter(b / a[0], a / a[0], x, axis=0).astype(np.float32)


def pan_gains(pan):
    """Constant-power pan, pan in [-1, 1]."""
    th = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    return np.cos(th), np.sin(th)


def place(x, pan=0.0, width=1.0):
    """Stereo placement of a stereo/mono buffer: mid/side width then pan."""
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    m = (x[:, 0] + x[:, 1]) * 0.5
    s = (x[:, 0] - x[:, 1]) * 0.5 * width
    l, r = m + s, m - s
    gl, gr = pan_gains(pan)
    # balance-style pan that keeps the stereo image (unity at centre)
    return np.stack([l * np.sqrt(2) * gl, r * np.sqrt(2) * gr], 1).astype(np.float32)


def hall_ir(rt60=2.6, predelay=0.022, length=None, seed=7, damping=0.55, early=True, sr=SR):
    """Synthesised stereo concert-hall impulse response.

    Decorrelated noise with exponential decay, frequency-dependent damping
    (high bands decay faster), a sparse early-reflection cluster and a soft
    onset. Normalised to unit energy."""
    rng = np.random.default_rng(seed)
    length = length or rt60 * 1.3
    n = int(length * sr)
    t = np.arange(n) / sr
    bands = [(20, 250, 1.15), (250, 1000, 1.0), (1000, 4000, 0.8), (4000, 12000, 0.55 * (1 - damping) + 0.25)]
    ir = np.zeros((n, 2), np.float32)
    for lo, hi, k in bands:
        noise = rng.standard_normal((n, 2)).astype(np.float32)
        nb = bandpass(noise, lo, hi, order=2, sr=sr)
        env = np.exp(-6.91 * t / (rt60 * k))
        ir += nb * env[:, None]
    onset = np.clip(t / 0.06, 0, 1) ** 1.5
    ir *= onset[:, None]
    if early:
        for i in range(14):
            d = predelay + rng.uniform(0.004, 0.075)
            g = rng.uniform(0.2, 0.6) * np.exp(-d * 12)
            idx = int(d * sr)
            ch = rng.integers(0, 2)
            ir[idx, ch] += g * 6
            ir[min(n - 1, idx + rng.integers(5, 60)), 1 - ch] += g * 4
    pd = int(predelay * sr)
    ir = np.concatenate([np.zeros((pd, 2), np.float32), ir])[:n]
    ir /= np.sqrt((ir ** 2).sum() / 2)
    return ir.astype(np.float32)


def convolve(x, ir):
    out = np.stack([fftconvolve(x[:, 0], ir[:, 0]), fftconvolve(x[:, 1], ir[:, 1])], 1)
    return out[: len(x)].astype(np.float32)


def envelope_follower(level, attack, release, sr=SR):
    """One-pole attack/release smoothing of a non-negative control signal (dB domain ok)."""
    a_att = np.exp(-1.0 / (attack * sr))
    a_rel = np.exp(-1.0 / (release * sr))
    out = np.empty_like(level)
    # vectorised approximation: process in blocks of 32 samples for speed
    y = level[0]
    blk = 32
    for i in range(0, len(level), blk):
        seg = level[i:i + blk]
        mx = seg.max()
        a = a_att if mx > y else a_rel
        aa = a ** len(seg)
        y = aa * y + (1 - aa) * mx
        out[i:i + blk] = y
    return out


def compressor(x, threshold_db=-18, ratio=2.0, attack=0.03, release=0.25, knee_db=6, makeup_db=0.0, sr=SR):
    lvl = to_db(np.sqrt(lowpass((x ** 2).mean(1), 30, 1, sr) + 1e-12))
    over = lvl - threshold_db
    gr = np.where(over <= -knee_db / 2, 0,
                  np.where(over >= knee_db / 2, over * (1 - 1 / ratio),
                           (1 - 1 / ratio) * (over + knee_db / 2) ** 2 / (2 * knee_db)))
    gr_s = envelope_follower(gr.astype(np.float64), attack, release, sr)
    g = db(-gr_s + makeup_db)
    return (x * g[:, None]).astype(np.float32), gr_s


def true_peak_db(x, os=4):
    up = resample_poly(x, os, 1, axis=0)
    return float(to_db(np.abs(up).max()))


def limiter(x, ceiling_db=-1.5, lookahead=0.005, release=0.12, os=4, sr=SR):
    """Look-ahead brickwall limiter on a 4x oversampled detector (true-peak aware)."""
    ceil = db(ceiling_db)
    up = resample_poly(x, os, 1, axis=0)
    pk = np.abs(up).max(1).reshape(-1, os).max(1)[: len(x)]
    if len(pk) < len(x):
        pk = np.pad(pk, (0, len(x) - len(pk)))
    need = np.minimum(1.0, ceil / np.maximum(pk, 1e-9))
    la = int(lookahead * sr)
    # minimum over look-ahead window (moving min via reversed cumulative trick)
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    need = minimum_filter1d(need, size=2 * la + 1, origin=0)
    need = np.concatenate([need[la:], np.full(la, need[-1])])
    # smooth: instant attack (already looked ahead), exponential release
    g = np.empty_like(need)
    a_rel = np.exp(-1.0 / (release * sr))
    y = 1.0
    for i in range(0, len(need), 16):
        m = need[i:i + 16].min()
        y = m if m < y else a_rel ** 16 * y + (1 - a_rel ** 16) * m
        g[i:i + 16] = min(y, m) if m < y else y
    g = uniform_filter1d(g, size=la + 1)  # remove zipper
    g = np.minimum(g, minimum_filter1d(need, size=la + 1))
    out = (x * g[:, None]).astype(np.float32)
    # final safety: iterate if residual true-peak overs remain
    for _ in range(3):
        tp = true_peak_db(out)
        if tp <= ceiling_db + 0.05:
            break
        out *= db(ceiling_db - tp - 0.05)
    return out


def lufs(x, sr=SR):
    import pyloudnorm as pyln
    return float(pyln.Meter(sr).integrated_loudness(x.astype(np.float64)))


def master(x, target_lufs=-14.0, ceiling_db=-1.2, comp=True, sr=SR):
    """Gentle glue compression + loudness normalisation + true-peak limiting.

    Iterates gain so the post-limiter integrated loudness lands on target."""
    y = x.astype(np.float32)
    y = highpass(y, 28, 2, sr)
    if comp:
        y, _ = compressor(y, threshold_db=-20, ratio=1.8, attack=0.04, release=0.35, knee_db=8)
    g = target_lufs - lufs(y, sr)
    out = None
    for _ in range(4):
        out = limiter(y * db(g), ceiling_db=ceiling_db)
        err = target_lufs - lufs(out, sr)
        if abs(err) < 0.15:
            break
        g += err
    return out


def report(x, sr=SR):
    return {"lufs_i": round(lufs(x, sr), 2), "true_peak_dbtp": round(true_peak_db(x), 2),
            "sample_peak_dbfs": round(float(to_db(np.abs(x).max())), 2),
            "rms_dbfs": round(float(to_db(np.sqrt((x ** 2).mean()))), 2)}
