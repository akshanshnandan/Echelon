"""Reusable score sections shared by the trailer cues (compose_t1 / compose_t2).

Every builder takes a `Score` plus absolute times in seconds, so cue files can
move section boundaries and sync accents without touching the musical logic.
"""
from __future__ import annotations

import os

import numpy as np
import soundfile as sf

from orchestra import Score, SR
from theory import m, motif, voice, Grid

D2, A2, D3 = m("D2"), m("A2"), m("D3")


def opening_hit(s: Score, t: float, major=False, big=1.0):
    """Tutti trailer hit: timpani + bass drum + crash + gong + low brass + strings."""
    s.hit("timpani", t, 1.0, midi=D2, gain_db=2)
    s.hit("timpani", t + 0.012, 0.95, midi=A2, n=1, pan=-0.2)
    s.hit("bdrum", t, 1.0, dyn="fff", gain_db=3 * big)
    s.hit("crash", t + 0.005, 0.95, dyn="fff", gain_db=-1)
    s.hit("gong", t + 0.02, 0.95, dyn="ff", gain_db=-2)
    dur = 2.2 if not major else 3.0
    rel_c = (2, -10) if not major else (3, -20)
    s.chord("trombone_sus", t, dur * 0.7, [D2 + 12, A2 + 12, D3 + 12], 0.95, cresc=rel_c, release=0.6)
    s.chord("trombone_sus", t, dur * 0.7, [m("D2"), m("A2")], 0.95, cresc=rel_c, release=0.6, layers=1)
    s.note("tuba_sus", t, dur * 0.8, m("D2"), 0.95, cresc=rel_c, release=0.7)
    s.chord("horn_sus", t, dur, [m("D3"), m("A3"), m("D4"), (m("F#4") if major else m("F4"))], 0.95,
            cresc=(3, -12) if not major else (3, -22), release=0.8)
    s.chord("celli_sus", t, dur, [m("D2"), m("D3")], 0.95, cresc=(2, -12), release=0.8)
    s.note("bass_sus", t, dur, m("D2"), 0.95, cresc=(2, -12), release=0.8)


def low_ostinato(s, g: Grid, b0, b1, prog, vel0=0.8, vel1=0.8, cell=None, step=0.5):
    """Celli + basses spiccato eighths on the chord root, with tense neighbour notes."""
    cell = cell or [0, 0, 12, 0, 1, 0, 12, 0]
    b = b0
    i = 0
    while b < b1 - 1e-6:
        root, _ = g.chord_at(prog, b)
        f = (b - b0) / max(1e-6, b1 - b0)
        v = vel0 + (vel1 - vel0) * f
        acc = 1.0 if i % 4 == 0 else 0.86
        off = cell[i % len(cell)]
        s.note("celli_spic", g.t(b), 0.2, root + 12 + off, v * acc, layers=2)
        if off != 12:
            s.note("bass_spic", g.t(b), 0.2, root + off, v * acc * 0.95)
        b += step
        i += 1


def violin_ostinato(s, g: Grid, b0, b1, prog, vel0, vel1, step=0.5, octave=0):
    """Spiccato violins arpeggiating chord tones."""
    pat = [0, 2, 1, 2, 0, 2, 1, 3]
    b, i = b0, 0
    while b < b1 - 1e-6:
        root, qual = g.chord_at(prog, b)
        tones = voice(root, qual, m("A4") + octave, m("A5") + octave)
        f = (b - b0) / max(1e-6, b1 - b0)
        v = vel0 + (vel1 - vel0) * f
        s.note("violins_spic", g.t(b), step * g.beat * 0.8, tones[pat[i % len(pat)] % len(tones)],
               v * (1.0 if i % 4 == 0 else 0.85))
        b += step
        i += 1


def snare_pattern(s, g, b0, b1, vel0, vel1, sixteenths=True, far=0.0):
    b, i = b0, 0
    step = 0.25 if sixteenths else 0.5
    while b < b1 - 1e-6:
        f = (b - b0) / max(1e-6, b1 - b0)
        v = vel0 + (vel1 - vel0) * f
        pos = i % (4 / step)
        acc = 1.0 if pos in (4, 12) or (not sixteenths and pos in (2, 6)) else (0.8 if pos % 2 == 0 else 0.62)
        s.hit("snare", g.t(b) + np.random.default_rng(i).normal(0, 0.003), min(1, v * acc), n=i, far=far)
        b += step
        i += 1


def sync_accents(s, g: Grid, prog, accents, strength=None, skip=(), seed=0):
    """Brass stab + timpani + bass drum (+ crash on every other) at each accent time."""
    strength = strength or [1.0] * len(accents)
    for i, (ta, st) in enumerate(zip(accents, strength)):
        if any(abs(ta - x) < 0.05 for x in skip):
            continue  # a tutti hit already lands here
        b = (ta - g.start) / g.beat
        root, qual = g.chord_at(prog, b)
        tones = voice(root, qual, m("A3"), m("A4"))[:3]
        s.chord("trombone_stac", ta, 0.25, voice(root, qual, m("D3") - 2, m("D4"))[:3], 0.95 * st)
        s.chord("horn_stac", ta, 0.25, tones, 0.95 * st, layers=2)
        s.chord("trumpet_stac", ta, 0.2, voice(root, qual, m("F4"), m("D5"))[:2], 0.9 * st)
        s.hit("timpani", ta, 1.0 * st, midi=root if root >= m("C2") else root + 12, n=i + seed)
        s.hit("bdrum", ta, 0.95 * st, dyn="fff", n=i + seed, gain_db=1)
        if i % 2 == 1:
            s.hit("crash", ta, 0.85 * st, dyn="ff", n=i + seed, gain_db=-3)


def battle_section(s: Score, t0: float, t1: float, bpm: float, accents=(), strength=None,
                   downbeat_hit=True, end_build=True):
    """Full D-minor battle cue between t0 and t1 (the TRAILER ONE battle).

    Driving low ostinato, 16th snare, timpani groove, horns stating the motif
    twice, trumpet climb on the dominant, brass pads and rising violins. The
    harmonic rhythm is scaled to the section length. If `end_build`, rolls
    crescendo into t1 (where the caller places the next hit)."""
    g3 = Grid(t0, bpm, t1)
    nb3 = g3.beats
    k = nb3 / 20.0          # scale chord rhythm to the actual section length
    prog3 = [(0, D2, "m"), (4 * k, m("F2"), "M"), (6 * k, m("C2"), "M"), (8 * k, m("G2") - 12, "m"),
             (12 * k, m("Bb1"), "M"), (14 * k, A2 - 12, "M"), (16 * k, m("Bb1"), "M"), (18 * k, m("C2"), "M"),
             (19 * k, A2 - 12, "M")]
    if downbeat_hit:
        opening_hit(s, t0, big=0.8)
    low_ostinato(s, g3, 0, nb3, prog3, 0.95, 1.0, cell=[0, 0, 12, 0, 0, 12, 0, 12])
    violin_ostinato(s, g3, 0, nb3 * 0.6, prog3, 0.85, 0.95, step=0.25, octave=-12)
    snare_pattern(s, g3, 0, nb3, 0.75, 0.95)
    # timpani groove
    for bar in range(int(np.ceil(nb3 / 4))):
        for bb, v in [(0, 1.0), (1.5, 0.8), (2, 0.9), (3, 0.75), (3.5, 0.8)]:
            b = bar * 4 + bb
            if b < nb3 - 0.01:
                root, _ = g3.chord_at(prog3, b)
                s.hit("timpani", g3.t(b), v, midi=root if root >= m("C2") else root + 12, n=int(b * 2))
        if bar * 4 < nb3:
            s.hit("bdrum", g3.t(bar * 4), 0.9, n=bar)
            s.hit("bdrum", g3.t(bar * 4 + 2), 0.8, n=bar + 1)
    # horns state the motif (a4 unison + octave), answered a fourth higher
    for (t, d, mm, v) in motif(m("D4"), g3.t(0), g3.beat * k, ending="heroic", vel=0.95):
        s.note("horn_sus", t, d, mm, v, attack=0.03, layers=3, gain_db=2)
        s.note("horn_sus", t, d, mm - 12, v * 0.92, attack=0.03, layers=2)
    for (t, d, mm, v) in motif(m("G3"), g3.t(8 * k), g3.beat * k, ending="heroic", vel=0.97):
        s.note("horn_sus", t, d, mm, v, attack=0.03, layers=3, gain_db=2)
        s.note("trombone_sus", t, d, mm - 12, v * 0.9, attack=0.03)
    # climax: trumpets + horns rising line into the resolve
    climb = [(16, 1, "F4"), (17, 1, "G4"), (18, 0.5, "A4"), (18.5, 0.5, "Bb4"), (19, 1, "C#5")]
    for (b, d, nm) in climb:
        s.note("trumpet_sus", g3.t(b * k), d * g3.beat * k + 0.04, m(nm), 0.92, attack=0.02)
        s.note("horn_sus", g3.t(b * k), d * g3.beat * k + 0.04, m(nm) - 12, 0.95, attack=0.02, layers=3)
    # trombones + tuba harmony pads
    for i, (b, root, qual) in enumerate(prog3):
        bend_ = prog3[i + 1][0] if i + 1 < len(prog3) else nb3
        dur = (bend_ - b) * g3.beat
        tones = voice(root, qual, m("D3") - 2, m("D4"))[:3]
        s.chord("trombone_sus", g3.t(b), dur + 0.03, tones, 0.85, attack=0.02, layers=1)
        s.note("tuba_sus", g3.t(b), dur + 0.03, root if root >= m("F1") else root + 12, 0.85)
        s.note("bass_sus", g3.t(b), dur + 0.03, root if root >= m("E1") else root + 12, 0.8, layers=2)
    # rising violins (long notes climbing through the cue)
    rise = [(0, 4, "A4"), (4, 4, "C5"), (8, 4, "D5"), (12, 4, "F5"), (16, 2, "G5"), (18, 2, "A5")]
    for (b, d, nm) in rise:
        s.note("violins_sus", g3.t(b * k), d * g3.beat * k + 0.06, m(nm), 0.78 + 0.012 * b, attack=0.15,
               cresc=(-3, 1), layers=2)
        s.note("violas_trem", g3.t(b * k), d * g3.beat * k + 0.06, m(nm) - 12, 0.7, attack=0.1)
    if end_build:
        s.hit("susp", t1 - 1.6, 1.0, pattern="roll4_fff", dur=1.6, cresc=(-14, 3))
        s.hit("timpani_roll", t1 - 1.0, 1.0, midi=A2, dur=1.0, cresc=(-8, 3))
        s.snare_roll(t1 - 1.0, 1.0, 0.6, 1.0)
    sync_accents(s, g3, prog3, accents, strength, skip=(t0,) if downbeat_hit else ())
    return g3, prog3


def fade_out(stems, t0, t1):
    """Equal-power fade applied to every stem so stems still sum to the music bus."""
    i0, i1 = int(t0 * SR), int(t1 * SR)
    for k, x in stems.items():
        if i0 >= len(x):
            continue
        n = min(len(x), i1) - i0
        x[i0:i0 + n] *= (np.cos(np.linspace(0, np.pi / 2, i1 - i0)[:n]) ** 2)[:, None]
        x[i1:] = 0
    return stems


def write_stems(stems, out_dir, prefix):
    os.makedirs(out_dir, exist_ok=True)
    paths = {}
    for k, x in stems.items():
        p = os.path.join(out_dir, f"{prefix}_{k}.wav")
        sf.write(p, x, SR, subtype="FLOAT")
        paths[k] = p
    return paths
