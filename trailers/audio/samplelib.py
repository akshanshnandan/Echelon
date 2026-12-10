"""Sample library index for the VSCO-2 Community Edition (CC0-1.0) subset.

Scans the downloaded sample folders, parses note / velocity / round-robin from
file names, calibrates each instrument's octave numbering against measured pitch
(VSCO folders do not all use the same octave convention) and serves resampled,
pitch-shifted stereo float32 buffers at the project rate (48 kHz).

Source: https://github.com/sgossner/VSCO-2-CE  (CC0-1.0, Versilian Studios)
"""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from fractions import Fraction
from functools import lru_cache

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

SR = 48000
MEDIA = os.environ.get("ECHELON_MEDIA", r"C:\Users\aksha\Desktop\Echelon-media")
VSCO = os.path.join(MEDIA, "assets", "vsco2ce")
CACHE = os.path.join(MEDIA, "audio", "cache")

NOTE_RE = re.compile(r"(?<![A-Za-z])([A-G])(#|b)?(-?\d)(?=_)")
VEL_RE = re.compile(r"_v(\d)")
NOTE_INDEX = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

# instrument key -> (relative folder, release seconds, kind)
PITCHED = {
    "violins_sus": ("Strings/Violin Section/susVib", 0.45, "sus"),
    "violins_trem": ("Strings/Violin Section/Trem", 0.40, "sus"),
    "violins_spic": ("Strings/Violin Section/Spic", 0.12, "short"),
    "violas_sus": ("Strings/Viola Section/susvib", 0.45, "sus"),
    "violas_trem": ("Strings/Viola Section/trem", 0.40, "sus"),
    "celli_sus": ("Strings/Cello Section/susvib", 0.50, "sus"),
    "celli_trem": ("Strings/Cello Section/trem", 0.45, "sus"),
    "celli_spic": ("Strings/Cello Section/spic", 0.12, "short"),
    "bass_sus": ("Strings/Solo Contrabass/SusVib", 0.50, "sus"),
    "bass_spic": ("Strings/Solo Contrabass/Spic", 0.12, "short"),
    "horn_sus": ("Brass/F Horn/sus", 0.35, "sus"),
    "horn_stac": ("Brass/F Horn/stac", 0.15, "short"),
    "trombone_sus": ("Brass/Tenor Trombone/sus", 0.30, "sus"),
    "trombone_stac": ("Brass/Tenor Trombone/stac", 0.15, "short"),
    "trumpet_sus": ("Brass/Trumpet/sus", 0.30, "sus"),
    "trumpet_stac": ("Brass/Trumpet/stac", 0.15, "short"),
    "tuba_sus": ("Brass/Tuba/sus", 0.35, "sus"),
    "bassoon_sus": ("Woodwinds/Bassoon/sus", 0.30, "sus"),
    "clarinet_sus": ("Woodwinds/Clarinet/susLong", 0.30, "sus"),
    "flute_sus": ("Woodwinds/Flute/susvib", 0.30, "sus"),
    "oboe_sus": ("Woodwinds/Oboe/Vib", 0.30, "sus"),
}

PERC_DIRS = {
    "timpani": "Percussion/Timpani",
    "timpani_roll": "Percussion/Timpani/Rolls",
    "bdrum": "VSCO 1 Percussion/drums/bass",
    "snare": "VSCO 1 Percussion/drums/snare/drum3_marching",
    "crash": "VSCO 1 Percussion/varMetal/Cymbals/clash",
    "susp": "VSCO 1 Percussion/varMetal/Cymbals/susp",
    "gong": "VSCO 1 Percussion/varMetal/Gong",
}
DYN_ORDER = ["pppp", "ppp", "pp", "p", "mp", "mp-mf", "mf", "f", "ff", "fff"]


@dataclass
class Zone:
    path: str
    midi: int  # calibrated (scientific pitch, C4 = 60)
    vel: int
    rr: int = 1


@dataclass
class Instrument:
    key: str
    release: float
    kind: str
    zones: list[Zone] = field(default_factory=list)

    @property
    def vel_layers(self):
        return sorted({z.vel for z in self.zones})


def _parse_note(name):
    m = NOTE_RE.search(name)
    if not m:
        return None
    letter, acc, octv = m.groups()
    semi = NOTE_INDEX[letter] + (1 if acc == "#" else -1 if acc == "b" else 0)
    return 12 * (int(octv) + 1) + semi


def _rr(name):
    m = re.search(r"_(?:rr|RR)?(\d)(?:_|\.wav)", name)
    return int(m.group(1)) if m else 1


def yin_f0(x, sr, fmin=27.0, fmax=1800.0):
    """YIN-style f0 estimate (cumulative mean normalised difference)."""
    x = x - x.mean()
    n = len(x)
    tau_max = min(int(sr / fmin), n // 2)
    tau_min = max(2, int(sr / fmax))
    f = np.fft.rfft(x, 2 * n)
    acf = np.fft.irfft(f * np.conj(f))[:tau_max + 1]
    energy = np.cumsum(x[::-1] ** 2)[::-1]
    e0 = energy[0]
    et = np.concatenate([energy, [0]])[:tau_max + 1]
    d = e0 + et - 2 * acf
    d[0] = 0
    cmnd = np.ones_like(d)
    cs = np.cumsum(d[1:])
    cmnd[1:] = d[1:] * np.arange(1, len(d)) / np.maximum(cs, 1e-12)
    cand = np.where(cmnd[tau_min:] < 0.15)[0]
    if len(cand):
        tau = cand[0] + tau_min
        while tau + 1 < len(cmnd) and cmnd[tau + 1] < cmnd[tau]:
            tau += 1
    else:
        tau = int(np.argmin(cmnd[tau_min:]) + tau_min)
    if 1 <= tau < len(cmnd) - 1:  # parabolic refinement
        a, b, c = cmnd[tau - 1], cmnd[tau], cmnd[tau + 1]
        den = a - 2 * b + c
        tau = tau + (0.5 * (a - c) / den if den != 0 else 0)
    return sr / tau


def _measure_midi(path):
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    m = x.mean(1)
    a = int(0.25 * sr)
    seg = m[a:a + int(0.5 * sr)]
    if len(seg) < sr * 0.2 or np.abs(seg).max() < 1e-4:
        seg = m[: int(0.5 * sr)]
    f0 = yin_f0(seg, sr)
    return 69 + 12 * np.log2(f0 / 440.0)


def build_index(force=False):
    os.makedirs(CACHE, exist_ok=True)
    cpath = os.path.join(CACHE, "vsco_index.json")
    if os.path.exists(cpath) and not force:
        return json.load(open(cpath))
    index = {"pitched": {}, "perc": {}, "calibration": {}}
    for key, (rel, rel_t, kind) in PITCHED.items():
        folder = os.path.join(VSCO, *rel.split("/"))
        if not os.path.isdir(folder):
            continue
        files = sorted(f for f in os.listdir(folder) if f.lower().endswith(".wav"))
        zones = []
        for f in files:
            midi = _parse_note(f)
            if midi is None:
                continue
            vm = VEL_RE.search(f)
            zones.append({"path": os.path.join(folder, f), "midi": midi,
                          "vel": int(vm.group(1)) if vm else 1, "rr": _rr(f)})
        # octave calibration: median of (measured - named), rounded to octaves
        diffs = []
        for z in zones[:: max(1, len(zones) // 14)]:
            try:
                diffs.append(_measure_midi(z["path"]) - z["midi"])
            except Exception:
                pass
        diffs = np.array(diffs)
        octs = np.round(diffs / 12.0) * 12
        vals, counts = np.unique(octs, return_counts=True)
        off = int(vals[np.argmax(counts)]) if len(vals) else 0
        for z in zones:
            z["midi"] += off
        index["calibration"][key] = {"octave_offset": off,
                                     "residual_cents_median": float(np.median((diffs - off) * 100)) if len(diffs) else 0}
        index["pitched"][key] = {"release": rel_t, "kind": kind, "zones": zones}
    for key, rel in PERC_DIRS.items():
        folder = os.path.join(VSCO, *rel.split("/"))
        if os.path.isdir(folder):
            index["perc"][key] = sorted(os.path.join(folder, f) for f in os.listdir(folder)
                                        if f.lower().endswith(".wav"))
    # timpani drum pitches (Timpani1..5): spectral peak 40-260 Hz on the sustain
    tp = {}
    for p in index["perc"].get("timpani", []):
        m = re.search(r"Timpani(\d)_Hit", os.path.basename(p))
        if not m or m.group(1) in tp:
            continue
        x, sr = sf.read(p, dtype="float32", always_2d=True)
        seg = x.mean(1)[int(0.08 * sr): int(1.2 * sr)]
        spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), 1 << 17))
        fr = np.fft.rfftfreq(1 << 17, 1 / sr)
        band = (fr > 40) & (fr < 260)
        f0 = fr[band][np.argmax(spec[band])]
        tp[m.group(1)] = float(69 + 12 * np.log2(f0 / 440))
    index["timpani_midi"] = tp
    index["trim_db"] = _level_trims(index)
    json.dump(index, open(cpath, "w"), indent=1)
    return index


def _rms_db(path, secs=1.0):
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    a = np.abs(x).max(1)
    i0 = int(np.argmax(a > a.max() * 0.03)) if a.max() > 0 else 0
    seg = x[i0:i0 + int(secs * sr)]
    return 10 * np.log10((seg ** 2).mean() + 1e-12), 20 * np.log10(a.max() + 1e-12)


def _level_trims(index):
    """Per-instrument gain trims so libraries recorded at different levels line up.

    Pitched: median 1 s RMS of the loudest velocity layer -> -18 dBFS.
    Percussion: loudest peak of the kind -> -3 dBFS."""
    trims = {}
    for key, d in index["pitched"].items():
        top = max(z["vel"] for z in d["zones"])
        zs = [z for z in d["zones"] if z["vel"] == top]
        vals = [_rms_db(z["path"])[0] for z in zs[:: max(1, len(zs) // 8)]]
        trims[key] = float(-18.0 - np.median(vals))
    for key, files in index["perc"].items():
        fs = [f for f in files if "Roll" not in os.path.basename(f)] if key == "timpani" else files
        peaks = [_rms_db(f, 0.5)[1] for f in fs]
        trims[key] = float(-3.0 - max(peaks))
    return trims


@lru_cache(maxsize=None)
def load(path) -> np.ndarray:
    """Load a WAV as float32 stereo (n, 2) at SR."""
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    if x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    if sr != SR:
        fr = Fraction(SR, sr).limit_denominator(1000)
        x = resample_poly(x, fr.numerator, fr.denominator, axis=0).astype(np.float32)
    return x


@lru_cache(maxsize=4096)
def shifted(path, cents: int) -> np.ndarray:
    """Varispeed pitch shift by `cents` (like a hardware sampler)."""
    x = load(path)
    if cents == 0:
        return x
    ratio = 2 ** (cents / 1200.0)  # >1 means higher pitch -> shorter
    fr = Fraction(1 / ratio).limit_denominator(400)
    return resample_poly(x, fr.numerator, fr.denominator, axis=0).astype(np.float32)


class Library:
    def __init__(self):
        self.index = build_index()
        self.instruments = {}
        for key, d in self.index["pitched"].items():
            self.instruments[key] = Instrument(key, d["release"], d["kind"],
                                               [Zone(**z) for z in d["zones"]])
        self.perc = self.index["perc"]
        self._rr_counter = {}

    def pick(self, key, midi, vel):
        """Return (path, cents) for nearest zone; vel in 0..1 selects layer."""
        inst = self.instruments[key]
        layers = inst.vel_layers
        want = layers[min(len(layers) - 1, int(vel * len(layers)))]
        cands = [z for z in inst.zones if z.vel == want] or inst.zones
        best = min(abs(z.midi - midi) for z in cands)
        # prefer sampling from above-or-equal notes slightly less (downshift sounds darker but cleaner)
        near = [z for z in cands if abs(z.midi - midi) == best]
        c = self._rr_counter.get((key, midi), 0)
        self._rr_counter[(key, midi)] = c + 1
        z = near[c % len(near)]
        return z.path, int(round((midi - z.midi) * 100))

    def perc_file(self, kind, pattern=None, dyn=None, n=0):
        files = self.perc[kind]
        if pattern:
            files = [f for f in files if re.search(pattern, os.path.basename(f))] or files
        if dyn:
            dfiles = [f for f in files if re.search(rf"_{re.escape(dyn)}(_|\.wav)", os.path.basename(f))]
            files = dfiles or files
        return files[n % len(files)]


if __name__ == "__main__":
    idx = build_index(force=True)
    for k, v in idx["calibration"].items():
        zs = idx["pitched"][k]["zones"]
        print(f"{k:16s} off={v['octave_offset']:+d} resid={v['residual_cents_median']:+.0f}c "
              f"range={min(z['midi'] for z in zs)}-{max(z['midi'] for z in zs)} n={len(zs)}")
    print("timpani", idx["timpani_midi"])
