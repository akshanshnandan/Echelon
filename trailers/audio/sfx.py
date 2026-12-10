"""Sound-effects layer: recorded SFX library (see SFX_SOURCES.md / ASSETS.md)
plus *designed* layers built from processed noise, used to reinforce or fill
gaps in the recordings (all designed layers are original, generated here).

Every function returns float32 stereo (n, 2) at 48 kHz.
"""
from __future__ import annotations

import glob
import json
import os
from functools import lru_cache

import numpy as np

import dsp
from samplelib import SR, load

MEDIA = os.environ.get("ECHELON_MEDIA", r"C:\Users\aksha\Desktop\Echelon-media")
RAW = os.path.join(MEDIA, "audio", "sfx", "raw")


# ----------------------------------------------------------------- recorded library
@lru_cache(maxsize=1)
def catalogue() -> dict:
    """category -> sorted list of 48 kHz WAVs under sfx/raw/<category>/ (originals/ excluded).
    Optional raw/selection.json can map a category to curated files / trims."""
    cats = {}
    if not os.path.isdir(RAW):
        return cats
    for d in sorted(os.listdir(RAW)):
        p = os.path.join(RAW, d)
        if os.path.isdir(p) and d != "originals":
            fs = sorted(glob.glob(os.path.join(p, "*.wav")))
            if fs:
                cats[d] = fs
    return cats


@lru_cache(maxsize=1)
def _manifest_rates() -> dict:
    """wav basename -> original sample rate (from sfx-sourcing's manifest.json)."""
    import re
    p = os.path.join(RAW, "manifest.json")
    out = {}
    if os.path.exists(p):
        for e in json.load(open(p, encoding="utf-8")):
            m = re.search(r"(\d{4,6}) Hz", e.get("original_format", ""))
            if m and e.get("wav_path"):
                out[os.path.basename(e["wav_path"])] = int(m.group(1))
    return out


@lru_cache(maxsize=1)
def _manifest_licenses() -> dict:
    """wav basename -> licence string (from sfx-sourcing's manifest.json)."""
    p = os.path.join(RAW, "manifest.json")
    out = {}
    if os.path.exists(p):
        for e in json.load(open(p, encoding="utf-8")):
            if e.get("wav_path"):
                out[os.path.basename(e["wav_path"])] = e.get("license") or ""
    return out


# Trailer curation policy: ShareAlike (BY-SA) and NonCommercial (NC) recordings are
# never used automatically -- SA could force the whole trailer under BY-SA, NC
# forbids commercial use. Set True only for an explicitly licensed experiment.
ALLOW_RESTRICTED = False


def restricted_license(basename: str) -> bool:
    """True if the manifest licence of `basename` is ShareAlike or NonCommercial."""
    import re
    lic = _manifest_licenses().get(basename, "")
    return bool(re.search(r"\bBY-SA\b|ShareAlike|\bNC\b|NonCommercial", lic, re.I))


def _allowed(path) -> bool:
    return ALLOW_RESTRICTED or not restricted_license(os.path.basename(path))


@lru_cache(maxsize=64)
def _load_clean(path):
    """Load a recorded file; band-limit lo-fi originals just below their Nyquist so
    resampling edges/aliasing are removed (designed layers supply the highs)."""
    x = load(path)
    sr0 = _manifest_rates().get(os.path.basename(path), 48000)
    if sr0 < 40000:
        x = dsp.lowpass(x, sr0 * 0.45, 6)
    return x


def recorded(cat: str, n: int = 0, start: float = 0.0, dur: float | None = None, match: str | None = None,
             prefer: str | None = None):
    """Load a recorded file of `cat` (optionally filtered by regex `match`, default
    DEFAULT_MATCH[cat]). Reads only the needed frames (some field recordings are
    10+ minutes). With start == 0 and no dur, uses the curated selection.json
    segment of kind `prefer` (e.g. 'loop_bed') when one exists."""
    import re
    fs = [f for f in catalogue().get(cat, []) if _allowed(f)]
    match = match or DEFAULT_MATCH.get(cat)
    if match:
        fs = [f for f in fs if re.search(match, os.path.basename(f), re.I)] or fs
    if not fs:
        return None
    f = fs[n % len(fs)]
    if start == 0 and dur is None:
        segs = [s for s in selection().get(cat, []) if s["file"] == os.path.basename(f)
                and (prefer is None or s.get("kind") == prefer)]
        if segs:
            return read_segment(f, segs[0]["start"], segs[0]["dur"]).copy()
        return read_segment(f, 0.0, 30.0).copy()
    return read_segment(f, start, dur if dur else 30.0).copy()


@lru_cache(maxsize=1)
def selection() -> dict:
    """sfx-sourcing's curated segments: {category: [{file, start, dur, kind, notes}]}.
    Found by onset/RMS analysis (not by listening)."""
    p = os.path.join(RAW, "selection.json")
    if not os.path.exists(p):
        return {}
    d = json.load(open(p, encoding="utf-8"))
    return {k: v for k, v in d.items() if isinstance(v, list)}


USED: dict = {}  # basename -> number of times a recorded file was used (for credits)


def read_segment(path, start, dur):
    """Partial read of [start, start+dur) s as 48 kHz stereo float32 (logged in USED)."""
    b = os.path.basename(path)
    USED[b] = USED.get(b, 0) + 1
    return _read_segment(path, float(start), float(dur))


def credits(used=None):
    """[{file, author, license, url, attribution}] for recorded files used, from manifest.json."""
    p = os.path.join(RAW, "manifest.json")
    man = {}
    if os.path.exists(p):
        for e in json.load(open(p, encoding="utf-8")):
            if e.get("wav_path"):
                man[os.path.basename(e["wav_path"])] = e
    out = []
    for b in sorted(used if used is not None else USED):
        e = man.get(b, {})
        out.append({"file": b, "author": e.get("author"), "license": e.get("license"),
                    "url": e.get("page") or e.get("url"), "attribution": e.get("attribution")})
    return out


@lru_cache(maxsize=96)
def _read_segment(path, start, dur):
    """Partial read of [start, start+dur) s as 48 kHz stereo float32, band-limited
    like _load_clean for low-rate originals."""
    import soundfile as sf
    info = sf.info(path)
    a = max(0, int(start * info.samplerate))
    b = min(info.frames, a + int(dur * info.samplerate))
    x, sr = sf.read(path, start=a, stop=b, dtype="float32", always_2d=True)
    if x.shape[1] == 1:
        x = np.repeat(x, 2, 1)
    x = x[:, :2]
    if sr != SR:
        from math import gcd
        from scipy.signal import resample_poly
        g = gcd(SR, sr)
        x = resample_poly(x, SR // g, sr // g, axis=0).astype(np.float32)
    sr0 = _manifest_rates().get(os.path.basename(path), 48000)
    if sr0 < 40000:
        x = dsp.lowpass(x, sr0 * 0.45, 6)
    return x.astype(np.float32)


# category default filters: avoid modern / voice-heavy / huge files unless asked
DEFAULT_MATCH = {
    "battle_ambience": r"nps_battle",        # re-enactment gunfire + yelling (bed)
    "night": r"sb365|wolfgang|dklon",        # clean cricket beds
    "thunder": r"sb2015|inspectorj|sb907",
    "drums": r"sb1512",                      # (clngre snare is BY-SA: excluded)
    "musket": r"sb913|kurt_black_powder",    # no spoken commands / modern rifles
    "cannon": r"thimras_cannon_fire|sb909|fort_mchenry",
    "horses": r"alanmcki_horse_gallop|sb1302|six_horses",
    "wind": r"sb1247|open_field|sb634",
    "campfire": r"silent_campfire|glaneur|sb1159|sb2178|pagdev",
    "flags_cloth": r"lisbon|katwijk",        # (ulverston is BY-SA: excluded)
}

# recorded layers used inside designed generators: (category, kinds accepted)
POOLS = {
    "volley_layer": ("musket", ("single_shot", "volley", "shot", "oneshot")),
    "cannon_layer": ("cannon", ("boom",)),
    "gallop": ("horses", ("oneshot",)),
    "wind": ("wind", ("loop_bed",)),
    "campfire": ("campfire", ("loop_bed",)),
    "flags": ("flags_cloth", ("loop_bed",)),
}


def pool(role):
    """[(path, start, dur)] curated candidates for a generator layer."""
    import re
    cat, kinds = POOLS[role]
    files = {os.path.basename(f): f for f in catalogue().get(cat, [])
             if re.search(DEFAULT_MATCH.get(cat, "."), os.path.basename(f), re.I) and _allowed(f)}
    out = [(files[s["file"]], s["start"], s["dur"]) for s in selection().get(cat, [])
           if s["file"] in files and s.get("kind") in kinds]
    have = {p for p, _, _ in out}
    out += [(p, 0.0, 30.0) for p in files.values() if p not in have]  # unsegmented short files
    return sorted(out)


def pick(role, rng, min_dur=0.0):
    c = [x for x in pool(role) if x[2] >= min_dur] or pool(role)
    if not c:
        return None
    p, a, d = c[int(rng.integers(0, len(c)))]
    return read_segment(p, a, d).copy()


def normalize_peak(x, peak_db=-6.0):
    pk = np.abs(x).max()
    return x * (dsp.db(peak_db) / pk) if pk > 0 else x


def fade(x, fin=0.005, fout=0.05):
    x = x.copy()
    a, b = int(fin * SR), int(fout * SR)
    if a + b > len(x):  # short sound: shrink both fades proportionally instead of skipping one
        s = len(x) / max(1, a + b)
        a, b = int(a * s), int(b * s)
    if a:
        x[:a] *= np.linspace(0, 1, a)[:, None]
    if b:
        x[-b:] *= np.linspace(1, 0, b)[:, None]
    return x


# ----------------------------------------------------------------- designed layers
def _noise(n, rng, ch=2):
    return rng.standard_normal((n, ch)).astype(np.float32)


def _expenv(n, tau, attack=0.0005):
    t = np.arange(n) / SR
    e = np.exp(-t / tau)
    a = int(attack * SR)
    if a:
        e[:a] *= np.linspace(0, 1, a)
    return e.astype(np.float32)[:, None]


@lru_cache(maxsize=8)
def outdoor_ir(seed=5, rt=1.6):
    """Open-field 'slap + diffuse' IR for gunfire: sparse discrete echoes (tree lines,
    buildings) over a dark diffuse tail."""
    rng = np.random.default_rng(seed)
    n = int(rt * 1.4 * SR)
    ir = dsp.hall_ir(rt60=rt, predelay=0.03, length=rt * 1.4, seed=seed, damping=0.85) * 0.5
    for _ in range(9):
        d = rng.uniform(0.08, 0.9)
        i = int(d * SR)
        ir[i, rng.integers(0, 2)] += rng.uniform(0.6, 1.6) * np.exp(-d * 2.2) * 8
    ir = dsp.lowpass(ir, 3500, 2)
    return (ir / np.sqrt((ir ** 2).sum() / 2)).astype(np.float32)


def musket_shot(rng, dist=0.0):
    """Flintlock shot: pan-flash crack + muzzle blast body + low thump + outdoor tail."""
    n = int(0.35 * SR)
    crack = dsp.highpass(_noise(n, rng), 2500, 2) * _expenv(n, 0.0025) * 1.4
    body = dsp.bandpass(_noise(n, rng), 250, 2400, 2) * _expenv(n, 0.028, 0.001) * 1.2
    thump = dsp.lowpass(_noise(n, rng), 160, 2) * _expenv(n, 0.06, 0.002) * 3.0
    flash = np.zeros_like(body)  # priming-pan 'fsst' ~40 ms before the main report
    pre = int(rng.uniform(0.02, 0.05) * SR)
    pan_n = int(0.03 * SR)
    flash[:pan_n] = dsp.bandpass(_noise(pan_n, rng), 2000, 9000, 2) * _expenv(pan_n, 0.01) * 0.25
    shot = crack + body + thump
    out = np.zeros((n + pre, 2), np.float32)
    out[:pan_n] += flash[:pan_n]
    out[pre:] += shot
    if dist > 0:
        out = dsp.lowpass(out, 9000 - 7500 * dist, 2) * dsp.db(-14 * dist)
    return out


def volley(rng, n_guns=36, spread=0.45, dist=0.2, width=0.8, tail=2.2):
    """Ragged infantry volley: many shots inside `spread` seconds, spatialised,
    with outdoor reverb tail. Layers a recorded musket/volley file when present."""
    L = int((spread + tail) * SR)
    out = np.zeros((L, 2), np.float32)
    for _ in range(n_guns):
        t = abs(rng.normal(0, spread / 2.5))
        d = np.clip(dist + rng.normal(0, 0.12), 0, 1)
        s = musket_shot(rng, d) * rng.uniform(0.5, 1.0)
        s = dsp.place(s, pan=float(np.clip(rng.normal(0, width / 2), -1, 1)), width=0.3)
        i = int(t * SR)
        k = min(len(s), L - i)
        out[i:i + k] += s[:k]
    out = out / np.sqrt(n_guns) * 2.0
    wet = dsp.convolve(out, outdoor_ir())
    res = out + wet * (0.35 + 0.4 * dist)
    rec = pick("volley_layer", rng)
    if rec is not None:
        rec = normalize_peak(rec[: L], -8)
        res[: len(rec)] += fade(rec, 0.002, 0.3) * 0.6
    return fade(res, 0, 0.4)


def cannon(rng, dist=0.0, tail=3.5):
    """Field gun: very short supersonic crack, chesty blast, sub-heavy boom and a
    long rolling outdoor tail. Layers a recorded cannon (if any) for realism."""
    n = int(tail * SR)
    crack = dsp.highpass(_noise(n, rng), 1800, 2) * _expenv(n, 0.004) * 1.5
    blast = dsp.bandpass(_noise(n, rng), 90, 1400, 2) * _expenv(n, 0.09, 0.001) * 2.2
    # sub boom: lowpassed noise, then slowed by 2x for a deeper body
    sub = dsp.lowpass(_noise(n, rng), 90, 4) * _expenv(n, 0.35, 0.004) * 9.0
    rumble = dsp.lowpass(_noise(n, rng), 300, 2) * _expenv(n, 0.9, 0.05) * 0.8
    dry = crack + blast + sub + rumble
    wet = dsp.convolve(dry, outdoor_ir(rt=2.6, seed=9))
    out = dry + wet * (0.5 + 0.6 * dist)
    rec = pick("cannon_layer", rng)
    if rec is not None:
        rec = normalize_peak(rec[:n], -6)
        out[: len(rec)] += dsp.highpass(rec, 120, 2) * 0.9  # recorded mids/highs over designed sub
    if dist > 0:
        out = dsp.lowpass(out, 6000 - 5400 * dist, 2) * dsp.db(-12 * dist)
        d = int(dist * 0.25 * SR)  # sound travel delay is applied by the caller via t
    return fade(out, 0, 0.6)


def impact(rng, size=1.0, tail=2.0):
    """Round-shot/earth impact: thud + dirt debris granules."""
    n = int(tail * SR)
    thud = dsp.lowpass(_noise(n, rng), 140, 3) * _expenv(n, 0.12 * size, 0.002) * 7
    hit = dsp.bandpass(_noise(n, rng), 300, 3000, 2) * _expenv(n, 0.02, 0.0005) * 1.6
    debris = np.zeros((n, 2), np.float32)
    for _ in range(int(60 * size)):
        t = rng.exponential(0.25)
        i = int(t * SR)
        g = int(rng.uniform(0.002, 0.012) * SR)
        if i + g < n:
            debris[i:i + g] += dsp.bandpass(_noise(g, rng), 1500, 8000, 1) * np.exp(-t * 2.5) * rng.uniform(0.05, 0.3)
    out = thud + hit + debris
    out += dsp.convolve(out, outdoor_ir()) * 0.3
    return fade(out, 0, 0.4)


def sub_boom(rng, dur=2.5, depth=1.0):
    """Trailer 'braam' sub layer under a picture hit (filtered noise, slowed)."""
    n = int(dur * SR)
    x = dsp.lowpass(_noise(n, rng), 70, 4) * _expenv(n, 0.6, 0.01) * 12 * depth
    return fade(x, 0.002, 0.5)


def whoosh(rng, dur=1.2, rise=True):
    """Transition whoosh: bandpass-swept noise swelling into the cut."""
    from scipy.signal import stft, istft
    n = int(dur * SR)
    x = _noise(n, rng)
    # click-free time-varying band-pass: log-frequency gaussian mask swept in the STFT domain
    f, tt, Z = stft(x.T, SR, nperseg=1024, noverlap=768)
    fc = np.geomspace(250, 5000, len(tt)) if rise else np.geomspace(5000, 250, len(tt))
    lf = np.log2(np.maximum(f, 20.0))[:, None]
    mask = np.exp(-0.5 * ((lf - np.log2(fc)[None, :]) / 0.55) ** 2)
    _, y = istft(Z * mask[None], SR, nperseg=1024, noverlap=768)
    out = np.zeros((n, 2), np.float32)
    m = min(n, y.shape[1])
    out[:m] = y.T[:m]
    env = (np.linspace(0, 1, n) ** 2.5 if rise else np.linspace(1, 0, n) ** 1.5)[:, None]
    return (out * env * 3.0).astype(np.float32)


def hooves(rng, dur=4.0, horses=12, gait="gallop", dist=0.2):
    """Cavalry: recorded gallop if available, reinforced by designed hoof clops in
    a 3-beat gallop rhythm (~2.4 strides/s) for each horse, summing into a rumble."""
    n = int(dur * SR)
    out = np.zeros((n, 2), np.float32)
    stride = 1 / 2.4 if gait == "gallop" else 1 / 1.6
    for h in range(horses):
        t = rng.uniform(0, stride)
        pan = float(np.clip(rng.normal(0, 0.45), -1, 1))
        d = np.clip(dist + rng.normal(0, 0.15), 0, 1)
        while t < dur:
            for off in (0.0, 0.07, 0.16):
                i = int((t + off + rng.normal(0, 0.004)) * SR)
                g = int(0.05 * SR)
                if i < 0 or i + g >= n:
                    continue
                clop = dsp.bandpass(_noise(g, rng, 1), 120, 1800, 2)[:, 0] * np.exp(-np.arange(g) / (0.009 * SR))
                thump = dsp.lowpass(_noise(g, rng, 1), 120, 2)[:, 0] * np.exp(-np.arange(g) / (0.02 * SR)) * 3
                c = (clop + thump) * rng.uniform(0.5, 1.0) * dsp.db(-10 * d)
                gl, gr = dsp.pan_gains(pan)
                out[i:i + g, 0] += c * gl
                out[i:i + g, 1] += c * gr
            t += stride * rng.uniform(0.95, 1.05)
    out /= np.sqrt(horses)
    out = dsp.lowpass(out, 7000 - 4000 * dist, 2)
    out += dsp.convolve(out, outdoor_ir()) * 0.25
    rec = pick("gallop", rng, min_dur=2.0)
    if rec is not None and len(rec) > SR:
        rec = _loop_to(normalize_peak(rec, -8), n)
        out = out * 0.6 + rec * 0.8
    return fade(out, 0.3, 0.6)


def _loop_to(x, n):
    if len(x) >= n:
        return x[:n]
    xf = int(min(0.3 * SR, len(x) * 0.2))
    out = x.copy()
    ramp = np.linspace(0, 1, xf)[:, None]
    while len(out) < n:
        out = np.concatenate([out[:-xf], out[-xf:] * (1 - ramp) + x[:xf] * ramp, x[xf:]])
    return out[:n]


def wind(rng, dur=10.0, strength=0.5):
    """Gusting wind: noise through a slowly modulated bandpass/lowpass with gusts."""
    n = int(dur * SR)
    base = dsp.lowpass(_noise(n, rng), 900, 2) * 0.6
    whistle = dsp.bandpass(_noise(n, rng), 500, 2200, 2) * 0.25
    t = np.arange(n) / SR
    gust = 0.55 + 0.45 * np.sin(2 * np.pi * 0.11 * t + rng.uniform(0, 6)) * np.sin(2 * np.pi * 0.047 * t + 1)
    gust += 0.15 * dsp.lowpass(rng.standard_normal(n), 0.8, 1) * 30
    gust = np.clip(gust, 0.1, 1.4)[:, None]
    out = (base + whistle * gust ** 2) * gust * strength
    rec = pick("wind", rng, min_dur=4.0)
    if rec is not None and len(rec) > 2 * SR:
        out = out * 0.5 + _loop_to(normalize_peak(rec, -12), n) * 0.8
    return fade(out, 1.0, 1.0)


def flags(rng, dur=6.0, intensity=0.6):
    """Flag/cloth flapping: band-limited noise gated by an irregular 6-14 Hz flutter."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    rate = 9 + 3 * np.sin(2 * np.pi * 0.3 * t)
    ph = np.cumsum(rate) / SR
    flutter = np.clip(np.sin(2 * np.pi * ph), 0, 1) ** 3
    swell = 0.5 + 0.5 * np.sin(2 * np.pi * 0.17 * t + rng.uniform(0, 6))
    x = dsp.bandpass(_noise(n, rng), 350, 4500, 2) * (flutter * swell)[:, None] * intensity
    snaps = np.zeros_like(x)
    for _ in range(int(dur * 1.5)):
        i = int(rng.uniform(0, dur - 0.05) * SR)
        g = int(0.03 * SR)
        snaps[i:i + g] += dsp.bandpass(_noise(g, rng), 800, 6000, 2) * _expenv(g, 0.006) * rng.uniform(0.2, 0.6)
    out = x + snaps
    rec = pick("flags", rng, min_dur=4.0)
    if rec is not None and len(rec) > 2 * SR:  # real flag field recording carries the bed
        out = out * 0.45 + _loop_to(normalize_peak(rec, -10), n)
    return fade(out, 0.3, 0.3)


def campfire(rng, dur=10.0, size=0.6):
    """Campfire: low roar + Poisson crackles/pops of varying brightness."""
    n = int(dur * SR)
    roar = dsp.lowpass(_noise(n, rng), 400, 2) * 0.15 * size
    out = roar.copy()
    lam = 14 * size
    t = 0.0
    while t < dur - 0.05:
        t += rng.exponential(1 / lam)
        i = int(t * SR)
        g = int(rng.uniform(0.001, 0.008) * SR)
        if i + g >= n:
            break
        fc = rng.uniform(1500, 7000)
        c = dsp.bandpass(_noise(g, rng), fc * 0.5, min(fc * 2, 20000), 1) * rng.lognormal(-1.6, 0.8)
        out[i:i + g] += c * np.hanning(g)[:, None]
    rec = pick("campfire", rng, min_dur=4.0)
    if rec is not None and len(rec) > 2 * SR:
        out = out * 0.4 + _loop_to(normalize_peak(rec, -10), n)
    return fade(out, 0.5, 0.5)


def ambience(cat, rng, dur, gain_db=-12):
    rec = recorded(cat, n=int(rng.integers(0, 99)), prefer="loop_bed")
    if rec is None:
        return None
    return fade(_loop_to(normalize_peak(rec, gain_db), int(dur * SR)), 0.5, 0.5)


def musket_event(rng, dist=0.1):
    """One shot plus its outdoor reflection (same shot, so the layers line up whatever its length)."""
    dry = musket_shot(rng, dist)
    dry = np.concatenate([dry, np.zeros((int(0.8 * SR), 2), np.float32)])  # room for the tail
    wet = dsp.convolve(dry, outdoor_ir()) * 0.4
    return fade(dsp.place(dry + wet, 0, 0.5), 0.0, 0.3)


# event type -> generator (callable(rng, **params) -> stereo)
GENERATORS = {
    "volley": lambda rng, **k: volley(rng, **k),
    "musket": lambda rng, dist=0.1, **k: musket_event(rng, dist),
    "cannon": lambda rng, **k: cannon(rng, **k),
    "cannon_far": lambda rng, **k: cannon(rng, dist=0.75, **k),
    "impact": lambda rng, **k: impact(rng, **k),
    "boom": lambda rng, **k: sub_boom(rng, **k),
    "whoosh": lambda rng, **k: whoosh(rng, **k),
    "charge": lambda rng, dur=4.0, **k: hooves(rng, dur=dur, horses=k.get("horses", 18), dist=k.get("dist", 0.1)),
    "hooves": lambda rng, dur=4.0, **k: hooves(rng, dur=dur, horses=k.get("horses", 6), dist=k.get("dist", 0.3)),
    "wind": lambda rng, dur=10.0, **k: wind(rng, dur=dur, **k),
    "flags": lambda rng, dur=6.0, **k: flags(rng, dur=dur, **k),
    "campfire": lambda rng, dur=10.0, **k: campfire(rng, dur=dur, **k),
}
