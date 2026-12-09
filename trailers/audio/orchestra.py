"""Sample-based orchestral renderer (numpy).

A `Score` collects note / percussion events; `render(score)` turns them into
section buses (strings, brass, winds, perc), applies per-instrument stereo
seating, a shared synthetic-hall convolution reverb and returns stereo stems.

All sound comes from recorded VSCO-2 CE samples (CC0); no oscillator synthesis.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache

import numpy as np

import dsp
from samplelib import SR, Library, load, shifted

# seating: pan, reverb send, section bus, default layers, gain trim (dB)
SEATING = {
    "violins": (-0.45, 0.32, "strings", 2, 0.0),
    "violas": (0.15, 0.30, "strings", 2, -1.5),
    "celli": (0.35, 0.28, "strings", 2, 0.0),
    "bass": (0.55, 0.25, "strings", 2, -4.0),   # solo contrabass -> 2 layers ~ small section
    "horn": (-0.25, 0.42, "brass", 3, 0.0),
    "trombone": (0.30, 0.36, "brass", 2, 1.0),
    "trumpet": (0.05, 0.36, "brass", 2, -2.0),
    "tuba": (0.45, 0.30, "brass", 1, -1.0),
    "bassoon": (0.10, 0.30, "winds", 1, -4.0),
    "clarinet": (-0.10, 0.30, "winds", 1, -4.0),
    "flute": (-0.20, 0.35, "winds", 1, -4.0),
    "oboe": (0.05, 0.32, "winds", 1, -4.0),
}
# percussion balance relative to 'loudest sample peaks at -3 dBFS'
PERC_TRIM = {"timpani": 9.0, "timpani_roll": 4.0, "bdrum": 7.0, "snare": 0.0, "crash": -1.0,
             "susp": 3.0, "gong": 0.0}
PERC_SEAT = {"timpani": (0.0, 0.40), "timpani_roll": (0.0, 0.40), "bdrum": (0.1, 0.35),
             "snare": (-0.1, 0.30), "crash": (0.2, 0.40), "susp": (-0.15, 0.40), "gong": (0.15, 0.45)}

_lib = None
STAGE_DB = -15.0   # global gain staging so the raw music stem sits near -16 LUFS


def lib() -> Library:
    global _lib
    if _lib is None:
        _lib = Library()
    return _lib


@lru_cache(maxsize=None)
def onset_offset(path) -> int:
    """Samples before the attack (trim leading silence, keep 3 ms pre-roll)."""
    x = load(path)
    a = np.abs(x).max(1)
    pk = a.max()
    if pk <= 0:
        return 0
    idx = np.argmax(a > pk * 0.03)
    return max(0, idx - int(0.003 * SR))


@dataclass
class Note:
    inst: str            # e.g. "celli_spic", "horn_sus"
    t: float
    dur: float
    midi: int
    vel: float = 0.7
    pan: float | None = None
    send: float | None = None
    layers: int | None = None
    attack: float = 0.0          # fade-in seconds (swells / legato)
    cresc: tuple | None = None   # (start_db, end_db) gain ramp over the note
    release: float | None = None
    far: float = 0.0             # 0..1 distance: darker, more reverb, quieter dry
    filt: float | None = None    # optional lowpass Hz (e.g. muted horn)
    gain_db: float = 0.0
    bend: tuple | None = None    # (start_semitones, end_semitones) pitch glide
    bus: str | None = None


@dataclass
class Hit:
    kind: str            # timpani | timpani_roll | bdrum | snare | crash | susp | gong
    t: float
    vel: float = 0.8
    midi: int | None = None
    dur: float | None = None
    pattern: str | None = None
    dyn: str | None = None
    pan: float | None = None
    send: float | None = None
    far: float = 0.0
    gain_db: float = 0.0
    cresc: tuple | None = None
    n: int = 0


@dataclass
class Score:
    duration: float
    notes: list = field(default_factory=list)
    hits: list = field(default_factory=list)
    rng: np.random.Generator = field(default_factory=lambda: np.random.default_rng(11))

    def note(self, inst, t, dur, midi, vel=0.7, **kw):
        self.notes.append(Note(inst, t, dur, int(midi), vel, **kw))

    def chord(self, inst, t, dur, midis, vel=0.7, **kw):
        for m in midis:
            self.note(inst, t, dur, m, vel, **kw)

    def hit(self, kind, t, vel=0.8, **kw):
        self.hits.append(Hit(kind, t, vel, **kw))

    def line(self, inst, notes, vel=0.7, legato=0.06, **kw):
        """Legato melodic line: notes = [(t, dur, midi[, vel])]. Consecutive notes
        overlap by `legato` seconds with a soft re-attack (crossfade legato)."""
        for i, n in enumerate(notes):
            t, d, m = n[:3]
            v = n[3] if len(n) > 3 else vel
            att = kw.pop("first_attack", 0.0) if i == 0 else 0.045
            self.note(inst, t, d + legato, m, v, attack=att, **kw)

    def snare_roll(self, t, dur, v0=0.3, v1=0.8, rate=22.0, far=0.0, gain_db=0.0):
        n = int(dur * rate)
        for i in range(n):
            f = i / max(1, n - 1)
            v = v0 + (v1 - v0) * f
            jit = self.rng.normal(0, 0.003)
            self.hit("snare", t + i / rate + jit, v * (0.9 + 0.1 * (i % 2)), far=far, gain_db=gain_db, n=i)


def _env(n, attack, rel_start, rel_len, cresc=None):
    e = np.ones(n, np.float32)
    if attack > 0:
        a = min(n, int(attack * SR))
        e[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    rs = int(rel_start * SR)
    rl = max(1, int(rel_len * SR))
    if rs < n:
        k = min(n - rs, rl)
        e[rs:rs + k] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
        e[rs + k:] = 0
    if cresc is not None:
        g = np.linspace(cresc[0], cresc[1], n)
        e *= dsp.db(g).astype(np.float32)
    return e


def _loop_extend(x, need):
    """Extend a sustained sample to `need` samples by crossfaded looping of its body."""
    L = len(x)
    if need <= L:
        return x
    a, b = int(L * 0.30), int(L * 0.80)
    if b - a < SR * 0.4:
        a, b = int(L * 0.15), int(L * 0.85)
    xf = int(min(0.25 * SR, (b - a) * 0.3))
    body = x[a:b]
    out = [x[:b]]
    total = b
    fade_in = np.sin(np.linspace(0, np.pi / 2, xf))[:, None] ** 2
    fade_out = 1 - fade_in
    while total < need + xf:
        prev = out[-1]
        tail = prev[-xf:] * fade_out + body[:xf] * fade_in
        out[-1] = prev[:-xf]
        out.append(tail)
        out.append(body[xf:])
        total += len(body) - xf
    return np.concatenate(out)[:need + xf]


def _bend(x, s0, s1):
    """Variable-rate read for pitch glides (semitones from s0 to s1)."""
    n_out = int(len(x) / 2 ** (max(s0, s1) / 12)) - 2
    rate = 2 ** (np.linspace(s0, s1, n_out) / 12)
    pos = np.cumsum(rate)
    pos = pos[pos < len(x) - 1]
    i = pos.astype(int)
    fr = (pos - i)[:, None]
    return (x[i] * (1 - fr) + x[i + 1] * fr).astype(np.float32)


def render_note(n: Note, rng) -> tuple[np.ndarray, str, float, float]:
    L = lib()
    fam = n.inst.split("_")[0]
    pan0, send0, bus, layers0, trim = SEATING[fam]
    inst = L.instruments[n.inst]
    layers = n.layers or layers0
    rel = n.release if n.release is not None else inst.release
    acc = None
    for k in range(layers):
        path, cents = L.pick(n.inst, n.midi, n.vel)
        det = 0 if layers == 1 else int(rng.normal(0, 5))
        x = shifted(path, cents + det)[onset_offset(path):]
        if n.bend:
            x = _bend(x, *n.bend)
        if inst.kind == "sus":
            need = int((n.dur + rel) * SR)
            x = _loop_extend(x, need)
            e = _env(len(x), n.attack, n.dur, rel, n.cresc)
        else:
            e = _env(len(x), n.attack, max(n.dur, 0.08) + 0.25, rel, n.cresc)
        y = x * e[:, None]
        nz = np.nonzero(e)[0]
        y = y[: (nz[-1] + 1) if len(nz) else 1]
        if layers > 1:
            off = int(abs(rng.normal(0, 0.008)) * SR) if k else 0
            spread = (k - (layers - 1) / 2) * 0.18
            y = dsp.place(y, pan=np.clip(spread, -1, 1), width=0.9)
            y = np.concatenate([np.zeros((off, 2), np.float32), y])
            y *= 1 / np.sqrt(layers) * 1.25
        acc = y if acc is None else _mix_into(acc, y)
    vel_db = (n.vel - 1.0) * (6 if len(inst.vel_layers) > 1 else 14)
    gain = dsp.db(vel_db + trim + n.gain_db + L.index["trim_db"][n.inst])
    y = acc * gain
    if n.filt:
        y = dsp.lowpass(y, n.filt, 2)
    send = n.send if n.send is not None else send0
    pan = n.pan if n.pan is not None else pan0
    if n.far > 0:
        y = dsp.lowpass(y, 9000 - 7000 * n.far, 1) * dsp.db(-9 * n.far)
        send = min(1.0, send + 0.5 * n.far)
    y = dsp.place(y, pan=pan, width=1.0)
    return y, (n.bus or bus), send, n.far


def _mix_into(a, b, off=0):
    n = max(len(a), off + len(b))
    if n > len(a):
        a = np.concatenate([a, np.zeros((n - len(a), 2), np.float32)])
    a[off:off + len(b)] += b
    return a


DYN_FOR_VEL = [(0.15, "ppp"), (0.3, "pp"), (0.45, "p"), (0.6, "mp"), (0.72, "mf"), (0.84, "f"), (0.93, "ff"), (2, "fff")]


def _dyn(vel, available):
    want = next(d for v, d in DYN_FOR_VEL if vel <= v)
    order = ["pppp", "ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"]
    if want in available:
        return want
    wi = order.index(want)
    return min(available, key=lambda d: abs(order.index(d) - wi) if d in order else 99)


def render_hit(h: Hit, rng):
    L = lib()
    import re
    files = L.perc[h.kind]
    gain_extra = 0.0
    if h.kind == "timpani":
        tm = L.index["timpani_midi"]
        target = h.midi if h.midi is not None else 38
        drum = min(tm, key=lambda d: abs(tm[d] - target) + (2.5 if (d == "1" and h.vel > 0.6) else 0))
        layer = "v1" if h.vel < 0.45 else ("v3" if h.vel < 0.8 else "v4")
        c = [f for f in files if f"Timpani{drum}_Hit_{layer}" in f] or \
            [f for f in files if f"Timpani{drum}_Hit_v3" in f]
        path = c[h.n % len(c)]
        x = shifted(path, int(round((target - tm[drum]) * 100)))
        x = x * (0.7 / max(1e-6, np.abs(load(path)).max()))  # per-file peak normalise
        gain_extra = (h.vel - 1.0) * 22 - L.index["trim_db"]["timpani"] - (h.vel - 0.9) * 8
    elif h.kind == "timpani_roll":
        tm = L.index["timpani_midi"]
        target = h.midi if h.midi is not None else 38
        drum = min(tm, key=lambda d: abs(tm[d] - target))
        c = [f for f in files if f"Timpani{drum}_Roll" in f]
        path = c[-1] if h.vel > 0.6 else c[0]
        x = shifted(path, int(round((target - tm[drum]) * 100)))
        x = x[onset_offset(path):]
        if h.dur:
            x = _loop_extend(x, int(h.dur * SR))[: int(h.dur * SR)]
            fade = min(len(x), int(0.05 * SR))
            x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    else:
        pool = files
        if h.pattern:
            pool = [f for f in files if re.search(h.pattern, os.path.basename(f))] or files
        if h.kind in ("bdrum", "snare", "crash", "gong") and not h.pattern:
            excl = {"bdrum": "roll|muted|special|bdrum2|bdrum3", "snare": "click|rimshot",
                    "crash": "^$", "gong": "roll|scrape|smack"}[h.kind]
            pool = [f for f in pool if not re.search(excl, os.path.basename(f))]
        dyns = {}
        for f in pool:
            m = re.search(r"_(pppp|ppp|pp|p|mp|mf|f|ff|fff)(?:_|\.wav|-)", os.path.basename(f))
            if m:
                dyns.setdefault(m.group(1), []).append(f)
        if dyns and not h.pattern:
            d = h.dyn or _dyn(h.vel, list(dyns))
            cand = dyns.get(d) or pool
            path = cand[h.n % len(cand)]
        else:
            path = pool[h.n % len(pool)]
        x = load(path)
        if h.dur:
            x = x[: int(h.dur * SR)].copy()
            fade = min(len(x), int(0.08 * SR))
            x[-fade:] *= np.linspace(1, 0, fade)[:, None]
        gain_extra = (h.vel - 0.8) * 6 if dyns else (h.vel - 1.0) * 12
    x = x[onset_offset(path):] if h.kind != "timpani_roll" else x
    g = dsp.db(gain_extra + h.gain_db + L.index["trim_db"][h.kind] + PERC_TRIM.get(h.kind, 0)
               + ((h.vel - 0.9) * 8 if h.kind in ("timpani", "timpani_roll") else 0))
    y = x * g
    if h.cresc is not None:
        y = y * dsp.db(np.linspace(h.cresc[0], h.cresc[1], len(y)))[:, None].astype(np.float32)
    pan0, send0 = PERC_SEAT[h.kind]
    send = h.send if h.send is not None else send0
    if h.far > 0:
        y = dsp.lowpass(y, 8000 - 6500 * h.far, 1) * dsp.db(-10 * h.far)
        send = min(1.0, send + 0.5 * h.far)
    y = dsp.place(y, pan=h.pan if h.pan is not None else pan0, width=0.9)
    return y.astype(np.float32), "perc", send, h.far


def render(score: Score, rt60=2.7, seed=3):
    """Render a Score to dict of stereo stems at SR: strings, brass, winds, perc,
    reverb, and 'music' (sum)."""
    n_total = int((score.duration + 0.5) * SR)
    rng = np.random.default_rng(seed)
    buses = {b: np.zeros((n_total, 2), np.float32) for b in ("strings", "brass", "winds", "perc")}
    wet = np.zeros((n_total, 2), np.float32)
    far_wet = np.zeros((n_total, 2), np.float32)
    items = [(n, render_note) for n in score.notes] + [(h, render_hit) for h in score.hits]
    for ev, fn in items:
        y, bus, send, far = fn(ev, rng)
        i = int(round(ev.t * SR))
        if i >= n_total:
            continue
        if i < 0:
            y, i = y[-i:], 0
        k = min(len(y), n_total - i)
        buses[bus][i:i + k] += y[:k]
        if far > 0.3:
            far_wet[i:i + k] += y[:k] * send
        else:
            wet[i:i + k] += y[:k] * send
    ir = dsp.hall_ir(rt60=rt60, predelay=0.025, seed=seed)
    ir_far = dsp.hall_ir(rt60=rt60 * 1.35, predelay=0.06, seed=seed + 1, damping=0.8)
    wet_in = dsp.highpass(wet, 120, 2)
    rev = dsp.convolve(wet_in, ir) * 0.55 + dsp.convolve(dsp.highpass(far_wet, 150, 2), ir_far) * 0.75
    rev = dsp.lowpass(rev, 9500, 2)
    stems = dict(buses)
    # bus EQ: tame low-mid build-up from layered low strings / brass
    for b in ("strings", "brass"):
        stems[b] = dsp.peaking(dsp.shelf(stems[b], 140, -3.0, "low"), 300, -2.0, 0.9)
    stems["perc"] = dsp.shelf(stems["perc"], 6000, 1.5, "high")
    stems["reverb"] = rev.astype(np.float32)
    for k in stems:
        stems[k] = (stems[k] * dsp.db(STAGE_DB)).astype(np.float32)
    stems["music"] = sum(stems.values())
    n_out = int(score.duration * SR)
    for k in stems:
        stems[k] = stems[k][:n_out]
    return stems
