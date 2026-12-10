"""TRAILER ONE score - "The Battle of Intelligence" (original composition).

D minor, Echelon motif (theory.motif). All section boundaries and accent
(sync) times are parameters in a cue dict so the score can be re-generated
to match picture edits:

    python compose_t1.py [--cue cue_t1.json] [--out DIR]
"""
from __future__ import annotations

import argparse
import json
import os

import numpy as np
import soundfile as sf

import dsp
from orchestra import Score, render, SR
from theory import m, motif, voice, Grid
from sections import (opening_hit, low_ostinato, violin_ostinato, snare_pattern, battle_section,
                      fade_out, write_stems)

MEDIA_OUT = os.path.join(os.environ.get("ECHELON_MEDIA", r"C:\Users\aksha\Desktop\Echelon-media"), "audio", "t1")

DEFAULT_CUE = {
    "duration": 29.0,
    "hit": 0.0,            # opening orchestral hit
    "defeat": 3.0,         # sparse / defeated section start
    "pivot": 8.0,          # riser lands, new idea begins
    "battle": 13.0,        # full battle cue
    "resolve": 23.0,       # final chord
    "end": 28.5,           # music fully decayed by here
    "bpm": 120,
    # strong accents (brass stab + timpani + bass drum) to sync with picture events
    "accents": [13.0, 15.0, 17.0, 19.0, 20.5, 21.5],
    "accent_strength": None,   # optional list of 0..1 per accent
}

D2, A2, D3 = m("D2"), m("A2"), m("D3")


def compose(cue=None) -> Score:
    c = dict(DEFAULT_CUE, **(cue or {}))
    s = Score(c["duration"])
    T0, TD, TP, TB, TR, TE = c["hit"], c["defeat"], c["pivot"], c["battle"], c["resolve"], c["end"]
    bpm = c["bpm"]

    # ---- 0: opening hit + tense low ostinato -----------------------------------
    opening_hit(s, T0)
    g1 = Grid(T0, bpm, TD)
    prog1 = [(0, D2, "m")]
    low_ostinato(s, g1, 1.0, g1.beats + 1.0, prog1, 0.72, 0.45)   # runs a beat into the next section
    s.note("violas_trem", T0 + 0.4, TD - T0, m("D4"), 0.45, attack=0.6, cresc=(-8, 0), release=1.0)
    s.note("violins_trem", T0 + 0.8, TD - T0 - 0.3, m("A4"), 0.4, attack=0.8, cresc=(-10, -2), release=1.0)
    s.hit("timpani", g1.t(2), 0.7, midi=D2, n=1)
    s.hit("timpani", g1.t(4), 0.62, midi=D2, n=0)

    # ---- 1: sparse, defeated -----------------------------------------------------
    span = TP - TD
    s.note("celli_sus", TD - 0.2, span * 0.5 + 0.2, m("D3"), 0.62, attack=0.6, release=1.0)
    s.note("bass_sus", TD - 0.2, span * 0.5 + 0.2, m("D2"), 0.65, attack=0.6, release=1.0)
    s.note("celli_sus", TD + span * 0.5, span * 0.5, m("Bb2"), 0.62, attack=0.5, release=0.8)
    s.note("bass_sus", TD + span * 0.5, span * 0.5, m("Bb1"), 0.65, attack=0.5, release=0.8)
    s.note("violas_sus", TD + span * 0.5, span * 0.5, m("F3"), 0.5, attack=0.8, release=0.8)
    # muted horn: defeated motif (lowpassed, soft, distant)
    hb = span / 6.2
    for (t, d, mm, v) in motif(m("D4"), TD + 0.35, hb, ending="defeated", vel=0.6):
        s.note("horn_sus", t, d + 0.05, mm - 12 if t > TD + 4.2 * hb else mm, v, attack=0.05,
               filt=1400, far=0.25, layers=1, gain_db=3)
    # distant snare, faltering march
    for k, (dt, v) in enumerate([(0.6, 0.45), (1.6, 0.4), (2.1, 0.3), (3.1, 0.35), (4.1, 0.25)]):
        if TD + dt < TP - 0.9:
            s.hit("snare", TD + dt, v, far=0.85, n=k, gain_db=7)
    s.hit("bdrum", TD + 2.6, 0.35, far=0.6)

    # ---- pivot riser into the new idea --------------------------------------------
    rl = min(1.6, span * 0.4)
    s.hit("susp", TP - rl - 0.4, 0.9, pattern="roll2_cresc", dur=rl + 0.4, cresc=(-12, 2), gain_db=2)
    s.hit("timpani_roll", TP - rl, 0.7, midi=A2, dur=rl, cresc=(-18, 0))
    s.note("violins_trem", TP - rl, rl, m("A4"), 0.6, attack=rl * 0.8, cresc=(-14, 0), bend=(0, 5), release=0.1)
    s.note("violas_trem", TP - rl, rl, m("E4"), 0.55, attack=rl * 0.8, cresc=(-14, 0), bend=(0, 5), release=0.1)
    s.note("celli_trem", TP - rl, rl, m("A2"), 0.6, attack=rl * 0.7, cresc=(-14, 0), release=0.1)
    # landing (soft hit)
    s.hit("timpani", TP, 0.85, midi=D2)
    s.hit("bdrum", TP, 0.75, dyn="f")
    s.hit("crash", TP, 0.4, dyn="mp", gain_db=-4)

    # ---- 2: building ostinato (new idea) ------------------------------------------
    g2 = Grid(TP, bpm, TB)
    nb = g2.beats
    q = nb / 5
    prog2 = [(0, D2, "m"), (q, m("Bb1"), "M"), (2 * q, m("F2"), "M"), (3 * q, m("C2"), "M"), (4 * q, A2 - 12, "M")]
    violin_ostinato(s, g2, 0, nb, prog2, 0.55, 0.85)
    low_ostinato(s, g2, 0, nb, prog2, 0.6, 0.9, cell=[0, 0, 12, 0, 0, 12, 7, 12])
    snare_pattern(s, g2, nb * 0.4, nb, 0.35, 0.8, sixteenths=True)
    for k in range(int(nb)):
        if k % 2 == 0:
            s.hit("bdrum", g2.t(k), 0.55 + 0.3 * k / nb, n=k)
    # horns pad entering
    for (b, root, qual) in prog2[1:]:
        dur = q * g2.beat
        tones = voice(root, qual, m("F3"), m("D4"))[:3]
        s.chord("horn_sus", g2.t(b), dur + 0.05, tones, 0.5 + 0.08 * b / nb, attack=0.25, layers=2)
    s.note("violas_sus", g2.t(2 * q), 2 * q * g2.beat, m("A3"), 0.5, attack=0.4)
    # build into battle
    s.hit("timpani_roll", TB - 2.0, 0.9, midi=A2, dur=2.0, cresc=(-14, 2))
    s.hit("susp", TB - 2.0, 0.95, pattern="roll3_ff", dur=2.0, cresc=(-16, 2))
    s.snare_roll(TB - 1.0, 0.95, 0.4, 0.95)


    # ---- 3: full battle (sections.battle_section, shared with TRAILER TWO) -----------
    pre, battle_acc, battle_st = split_accents(c["accents"], c.get("accent_strength"), TB, TR)
    battle_section(s, TB, TR, bpm, battle_acc, battle_st)
    # accents before the battle: restrained (timpani + bass drum + low pizz-like thud),
    # so the sparse/defeated mood survives picture sync
    for i, (ta, st) in enumerate(pre):
        if abs(ta - T0) < 0.05 or abs(ta - TP) < 0.05:
            continue  # tutti / landing hit already there
        quiet = TD <= ta < TP
        s.hit("timpani", ta, (0.72 if quiet else 0.9) * st, midi=D2, n=i + 40)
        s.hit("bdrum", ta, (0.55 if quiet else 0.8) * st, n=i + 40, far=0.4 if quiet else 0.0)
        s.note("celli_spic", ta, 0.25, m("D3"), 0.8 * st, layers=2)
        s.note("bass_spic", ta, 0.25, m("D2"), 0.8 * st)

    # ---- 4: resolve - final D major chord + motif on solo horn ------------------------
    opening_hit(s, TR, major=True)
    tail = TE - TR
    s.chord("violins_sus", TR, tail - 0.6, [m("D5"), m("F#5"), m("A5")], 0.85, cresc=(2, -24), release=1.2)
    s.chord("violas_sus", TR, tail - 0.6, [m("A3"), m("D4")], 0.8, cresc=(1, -22), release=1.2)
    s.chord("celli_sus", TR, tail - 0.4, [m("D3"), m("A3")], 0.8, cresc=(1, -20), release=1.2)
    s.note("bass_sus", TR, tail - 0.4, m("D2"), 0.8, cresc=(1, -18), release=1.2)
    s.chord("trombone_sus", TR, 2.2, [m("D3"), m("F#3"), m("A3")], 0.9, cresc=(2, -20), release=1.0)
    s.hit("timpani_roll", TR + 0.6, 0.5, midi=D2, dur=tail - 1.0, cresc=(-6, -26))
    hb = tail / 7.0
    final = motif(m("D4"), TR + 1.0, hb * 0.85, ending="triumph", major=True, vel=0.82)
    for i, (t, d, mm, v) in enumerate(final):
        last = i == len(final) - 1
        s.note("horn_sus", t, (TE - 0.3 - t) if last else d + 0.05, mm, v * (0.9 if last else 1.0),
               attack=0.06, layers=2, release=1.0 if last else 0.3, cresc=(0, -10) if last else None, gain_db=3)
    return s


def split_accents(accents, strength, TB, TR, min_gap=0.3):
    """-> (pre_battle[(t, st)], battle_times, battle_strengths).

    Accents at/after the resolve are dropped (the resolve hit covers them); battle
    accents closer than `min_gap` merge into the later one (one stab per gesture)."""
    strength = strength or [1.0] * len(accents)
    pairs = sorted(zip(accents, strength))
    pre = [(t, st) for t, st in pairs if t < TB - 0.05]
    bat = [(t, st) for t, st in pairs if TB - 0.05 <= t < TR - 0.05]
    merged = []
    for t, st in bat:
        if merged and t - merged[-1][0] < min_gap:
            st = max(st, merged[-1][1])
            merged.pop()
        merged.append((t, st))
    return pre, [t for t, _ in merged], [st for _, st in merged]


def load_cue(path):
    """Cue JSON: plain DEFAULT_CUE keys, or an events file carrying a "sync" block."""
    d = json.load(open(path))
    cue = dict(d.get("sync", d))
    if "duration" in d:
        cue.setdefault("duration", d["duration"])
    return {k: v for k, v in cue.items() if k in DEFAULT_CUE}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cue", help="JSON cue file overriding DEFAULT_CUE keys")
    ap.add_argument("--out", default=MEDIA_OUT)
    a = ap.parse_args()
    cue = load_cue(a.cue) if a.cue else None
    c = dict(DEFAULT_CUE, **(cue or {}))
    print("cue:", json.dumps(c))
    stems = render(compose(c), rt60=2.6)
    stems = fade_out(stems, c["end"] - 1.0, min(c["duration"], c["end"] + 0.4))
    paths = write_stems(stems, a.out, "t1")
    mastered = dsp.master(stems["music"], target_lufs=-14.0)
    p = os.path.join(a.out, "t1_score_master.wav")
    sf.write(p, mastered, SR, subtype="PCM_24")
    print(json.dumps({"stems": paths, "master": p, "levels_master": dsp.report(mastered),
                      "levels_raw": dsp.report(stems["music"])}, indent=1))


if __name__ == "__main__":
    main()
