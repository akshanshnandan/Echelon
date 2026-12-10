"""TRAILER TWO score - concept trailer (original composition).

Seven sections, all boundaries / sync points are cue parameters:

    golden   D major, broad swell, horns state the motif in major
    council  D minor, ticking strings, low tension, low-brass "council hits", riser
    battle   the full battle cue (shared with TRAILER ONE, re-timed), sync accents
    night    F major, pp high strings, solo horn motif, timpani heartbeat
    fortress 132 BPM drums + brass, low riff, motif on horns then trumpets, accents
    dawn     D major resolution, rising violins, horn motif "triumph"
    title    tutti D major end-title hit decaying to `end`

    python compose_t2.py [--cue cue_t2.json] [--out DIR]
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
from sections import (opening_hit, low_ostinato, violin_ostinato, snare_pattern, sync_accents,
                      battle_section, fade_out, write_stems)

MEDIA_OUT = os.path.join(os.environ.get("ECHELON_MEDIA", r"C:\Users\aksha\Desktop\Echelon-media"), "audio", "t2")

SECTION_KEYS = ("golden", "council", "battle", "night", "fortress", "dawn", "title")
DEFAULT_CUE = {
    "duration": 52.0,
    "golden": 0.0,
    "council": 8.0,
    "battle": 15.0,
    "night": 27.0,
    "fortress": 35.0,
    "dawn": 44.0,
    "title": 49.0,
    "end": 51.6,            # music decayed by here
    "bpm": 120,
    "fortress_bpm": 132,
    "council_hits": [10.5, 13.0],
    "accents": [15.0, 17.5, 20.0, 22.5, 25.0],
    "accent_strength": None,
    "fortress_accents": [37.0, 39.0, 41.0, 43.0],
    "fortress_strength": None,
    "heartbeat_from": 33.5,  # night: timpani heartbeat begins (None = off)
}


def validate(c):
    ts = [c[k] for k in SECTION_KEYS] + [c["end"]]
    if any(b <= a for a, b in zip(ts, ts[1:])):
        raise ValueError(f"section times must increase: {dict(zip(SECTION_KEYS + ('end',), ts))}")
    if c["end"] > c["duration"]:
        raise ValueError("end must be <= duration")
    return c


def riser(s, t_land, length, pitch=m("A2"), strings=True, snare=1.0):
    """Suspended-cymbal + timpani roll crescendo (+ bending string tremolo) landing at t_land."""
    s.hit("susp", t_land - length - 0.3, 0.95, pattern="roll3_ff", dur=length + 0.3, cresc=(-16, 2))
    s.hit("timpani_roll", t_land - length, 0.9, midi=pitch, dur=length, cresc=(-16, 2))
    if strings:
        s.note("violins_trem", t_land - length, length, m("A4"), 0.6, attack=length * 0.8, cresc=(-14, 0),
               bend=(0, 5), release=0.1)
        s.note("violas_trem", t_land - length, length, m("E4"), 0.55, attack=length * 0.8, cresc=(-14, 0),
               bend=(0, 5), release=0.1)
        s.note("celli_trem", t_land - length, length, m("A2"), 0.6, attack=length * 0.7, cresc=(-14, 0),
               release=0.1)
    if snare:
        rl = min(1.0, length)
        s.snare_roll(t_land - rl, rl, 0.35, 0.95 * snare)


def pads(s, g: Grid, prog, b_end, voicings, vel=0.6, attack=0.4, cresc=None, release=0.8):
    """Sustained chord pads following `prog`. voicings: [(inst, lo, hi, max_notes, vel_scale, layers)]."""
    for i, (b, root, qual) in enumerate(prog):
        b1 = prog[i + 1][0] if i + 1 < len(prog) else b_end
        dur = (b1 - b) * g.beat + 0.08
        for inst, lo, hi, nmax, vs, layers in voicings:
            tones = voice(root, qual, lo, hi)[:nmax]
            s.chord(inst, g.t(b), dur, tones, vel * vs, attack=attack, cresc=cresc, release=release,
                    layers=layers)


def bass_line(s, g, prog, b_end, vel=0.6, attack=0.3, cresc=None, tuba=False, release=0.8):
    for i, (b, root, qual) in enumerate(prog):
        b1 = prog[i + 1][0] if i + 1 < len(prog) else b_end
        dur = (b1 - b) * g.beat + 0.08
        r = root if root >= m("E1") else root + 12
        s.note("bass_sus", g.t(b), dur, r, vel, attack=attack, cresc=cresc, release=release)
        s.note("celli_sus", g.t(b), dur, r + 12, vel, attack=attack, cresc=cresc, release=release)
        if tuba:
            s.note("tuba_sus", g.t(b), dur, r, vel * 0.9, attack=attack, cresc=cresc, release=release)


# ---- sections -----------------------------------------------------------------------

def golden(s, c):
    T0, T1 = c["golden"], c["council"]
    g = Grid(T0, c["bpm"], T1)
    nb = g.beats
    q = nb / 4
    prog = [(0, m("D2"), "M"), (q, m("B1"), "m"), (2 * q, m("G1"), "M"), (3 * q, m("A1"), "M")]
    # warm swell from nothing
    s.hit("timpani_roll", T0, 0.5, midi=m("D2"), dur=min(3.0, nb * g.beat * 0.4), cresc=(-24, -6))
    s.hit("susp", T0, 0.6, pattern="roll2_cresc", dur=min(2.5, nb * g.beat * 0.3), cresc=(-22, -8), gain_db=-2)
    pads(s, g, prog, nb, [("violins_sus", m("D5"), m("A5"), 3, 0.95, 2),
                          ("violas_sus", m("F#3"), m("D4"), 2, 0.9, 2)],
         vel=0.62, attack=1.0, cresc=(-6, 0), release=1.0)
    bass_line(s, g, prog, nb, vel=0.62, attack=0.8, cresc=(-6, 0))
    # gentle clarinet / flute arpeggio motion
    b, i = 0.0, 0
    while b < nb - 0.5:
        root, qual = g.chord_at(prog, b)
        tones = voice(root, qual, m("D4"), m("D5"))
        s.note("clarinet_sus", g.t(b), g.beat * 0.55, tones[[0, 1, 2, 1][i % 4] % len(tones)], 0.45, attack=0.03)
        b += 0.5
        i += 1
    # horns state the motif in major (unison + octave), answered by violins
    beat = g.beat * min(1.0, (nb - q * 0.5) / 7.0)
    for (t, d, mm, v) in motif(m("D4"), g.t(q * 0.5), beat, ending="heroic", major=True, vel=0.8):
        s.note("horn_sus", t, d + 0.05, mm, v, attack=0.08, layers=3, gain_db=1)
        s.note("horn_sus", t, d + 0.05, mm - 12, v * 0.85, attack=0.08, layers=2)
    s.note("flute_sus", g.t(3 * q), q * g.beat, m("E6"), 0.5, attack=0.4, cresc=(-4, -10), release=0.6)
    # ease into the council (diminuendo carried by pad cresc)
    s.hit("timpani", g.t(3 * q), 0.55, midi=m("A2"), n=2)


def council(s, c):
    T0, T1 = c["council"], c["battle"]
    g = Grid(T0, c["bpm"], T1)
    nb = g.beats
    q = nb / 4
    prog = [(0, m("D2"), "m"), (q, m("Eb2"), "M"), (2 * q, m("D2"), "m"), (3 * q, m("A1"), "M")]
    # ticking spiccato (clock) + low clarinet / bassoon
    b, i = 0.0, 0
    while b < nb - 1e-6:
        root, qual = g.chord_at(prog, b)
        s.note("violins_spic", g.t(b), 0.18, m("A4") if i % 2 == 0 else m("A4") + (1 if root == m("Eb2") else 0),
               0.55 + 0.2 * b / nb)
        s.note("celli_spic", g.t(b) + g.beat * 0.5, 0.15, root + 12, 0.48 + 0.2 * b / nb)
        b += 1.0
        i += 1
    s.note("bassoon_sus", T0, nb * g.beat * 0.75, m("D2") + 12, 0.5, attack=0.6, cresc=(-6, 0), release=0.8)
    s.note("clarinet_sus", T0 + q * g.beat, q * g.beat * 2, m("D4"), 0.42,
           attack=0.6, release=0.6)
    s.note("violas_trem", T0, nb * g.beat, m("D4"), 0.5, attack=1.0, cresc=(-10, 0), release=0.3)
    s.note("violins_trem", T0 + q * g.beat, q * g.beat, m("Eb5"), 0.35, attack=0.8, cresc=(-10, -2), release=0.4)
    bass_line(s, g, prog, nb, vel=0.62, attack=0.5, cresc=(-8, 0))
    # low-brass swells
    for (b, root, qual) in prog:
        tones = voice(root, qual, m("A2") - 2, m("A3"))[:3]
        s.chord("trombone_sus", g.t(b) + 0.2, q * g.beat * 0.9, tones, 0.55, attack=q * g.beat * 0.6,
                cresc=(-12, 0), release=0.4, layers=1)
    # council hits: timpani + bass drum + low brass stab
    for i, th in enumerate(c["council_hits"]):
        if not (T0 <= th < T1):
            continue
        root, qual = g.chord_at(prog, (th - T0) / g.beat)
        s.hit("timpani", th, 0.95, midi=root if root >= m("C2") else root + 12, n=i)
        s.hit("bdrum", th, 0.85, dyn="ff", n=i)
        s.chord("trombone_stac", th, 0.3, voice(root, qual, m("D2"), m("D3"))[:3], 0.9)
        s.note("tuba_sus", th, 1.0, root if root >= m("F1") else root + 12, 0.85, cresc=(0, -12), release=0.4)
    # riser into the battle
    last_hit = max([th for th in c["council_hits"] if T0 <= th < T1] or [T0])
    rl = max(0.6, min(1.5, T1 - last_hit - 0.4, nb * g.beat * 0.3))
    riser(s, T1, rl)


def night(s, c):
    T0, T1 = c["night"], c["fortress"]
    g = Grid(T0, c["bpm"], T1)
    nb = g.beats
    q = nb / 4
    prog = [(0, m("F1"), "M"), (q, m("D2"), "m"), (2 * q, m("Bb1"), "M"), (3 * q, m("C2"), "M")]
    # end-of-battle hit at the section start, decaying into the night
    opening_hit(s, T0, big=0.9)
    off = 1.6  # strings enter under the hit tail
    gn = Grid(T0 + off, c["bpm"], T1)
    nbn = gn.beats
    qn = nbn / 4
    progn = [(b * qn / q, r, ql) for (b, r, ql) in prog]
    pads(s, gn, progn, nbn, [("violins_sus", m("A5"), m("F6"), 2, 0.9, 2),
                             ("violas_sus", m("C4"), m("A4"), 2, 0.8, 2)],
         vel=0.4, attack=1.2, release=1.2)
    s.note("celli_sus", gn.t(0), nbn * gn.beat * 0.75, m("F2"), 0.42, attack=1.5, release=1.0)
    s.note("bass_sus", gn.t(0), nbn * gn.beat * 0.75, m("F2"), 0.4, attack=1.5, release=1.0)
    # solo horn motif in F major, slow and free (rubato: slightly stretched last notes)
    hb = min(0.75, (T1 - gn.t(qn * 0.4) - 0.8) / 6.5)
    notes = motif(m("F3"), gn.t(qn * 0.4), hb, ending="heroic", major=True, vel=0.72)
    for i, (t, d, mm, v) in enumerate(notes):
        last = i == len(notes) - 1
        s.note("horn_sus", t, d * (1.4 if last else 1.0) + 0.06, mm, v, attack=0.09, layers=1, gain_db=4,
               release=1.0 if last else 0.25, cresc=(0, -6) if last else None)
    # flute echo of the last two notes
    t_echo = notes[-1][0] + notes[-1][1] * 0.9
    if t_echo + 1.0 < T1:
        s.note("flute_sus", t_echo, 0.5, notes[-2][2] + 24, 0.4, attack=0.1, far=0.3)
        s.note("flute_sus", t_echo + 0.5, 1.0, notes[-1][2] + 24, 0.4, attack=0.05, far=0.3, release=0.8)
    # timpani heartbeat, growing into the fortress
    hf = c.get("heartbeat_from")
    if hf is not None and T0 < hf < T1 - 0.4:
        t, k, period = hf, 0, 0.82
        while t < T1 - 0.25:
            f = (t - hf) / max(0.1, T1 - hf)
            s.hit("timpani", t, 0.55 + 0.3 * f, midi=m("D2"), n=k)
            s.hit("timpani", t + 0.22, 0.42 + 0.25 * f, midi=m("D2"), n=k + 1)
            t += period
            k += 2


def fortress(s, c):
    T0, T1 = c["fortress"], c["dawn"]
    bpm = c.get("fortress_bpm", 132)
    g = Grid(T0, bpm, T1)
    nb = g.beats
    k = nb / 16.0
    prog = [(0, m("D2"), "m"), (4 * k, m("Bb1"), "M"), (8 * k, m("C2"), "M"), (12 * k, m("A1"), "M")]
    # downbeat: drums + low brass (no gong; save it for the title)
    s.hit("timpani", T0, 1.0, midi=m("D2"), gain_db=2)
    s.hit("bdrum", T0, 1.0, dyn="fff", gain_db=2)
    s.hit("crash", T0, 0.8, dyn="ff", gain_db=-3)
    s.chord("trombone_sus", T0, 0.9, [m("D2"), m("A2"), m("D3")], 0.95, cresc=(2, -10), release=0.3)
    low_ostinato(s, g, 0, nb, prog, 0.88, 1.0, cell=[0, 0, 12, 0, 7, 0, 12, 0], step=0.5)
    snare_pattern(s, g, 0, nb - 1.0, 0.7, 0.92, sixteenths=True)
    for bar in range(int(np.ceil(nb / 2))):
        for bb, v in [(0, 0.95), (0.75, 0.7), (1.0, 0.85), (1.5, 0.75)]:
            b = bar * 2 + bb
            if b < nb - 0.01:
                root, _ = g.chord_at(prog, b)
                s.hit("timpani", g.t(b), v, midi=root if root >= m("C2") else root + 12, n=int(b * 4))
        if bar * 2 < nb:
            s.hit("bdrum", g.t(bar * 2), 0.9, n=bar)
    # brass pads + tuba
    pads(s, g, prog, nb, [("trombone_sus", m("D3") - 2, m("D4"), 3, 0.95, 1),
                          ("violins_trem", m("D5"), m("A5"), 2, 0.85, 2),
                          ("violas_trem", m("D4"), m("A4"), 2, 0.8, 2)],
         vel=0.82, attack=0.05, release=0.3)
    bass_line(s, g, prog, nb, vel=0.85, attack=0.02, tuba=True, release=0.3)
    # motif: horns, then trumpets a fifth higher
    for (t, d, mm, v) in motif(m("D4"), g.t(0), g.beat * k, ending="heroic", vel=0.95):
        s.note("horn_sus", t, d, mm, v, attack=0.03, layers=3, gain_db=2)
        s.note("trombone_sus", t, d, mm - 12, v * 0.9, attack=0.03)
    for (t, d, mm, v) in motif(m("A4"), g.t(8 * k), g.beat * k, ending="question", vel=0.95):
        s.note("trumpet_sus", t, d, mm, v, attack=0.02, gain_db=1)
        s.note("horn_sus", t, d, mm - 12, v, attack=0.03, layers=3)
    sync_accents(s, g, prog, c["fortress_accents"], c.get("fortress_strength"), skip=(T0,), seed=20)
    riser(s, T1, min(1.6, nb * g.beat * 0.2), strings=False)


def dawn(s, c):
    T0, T1 = c["dawn"], c["title"]
    g = Grid(T0, c["bpm"], T1)
    nb = g.beats
    q = nb / 4
    prog = [(0, m("D2"), "M"), (q, m("B1"), "m"), (2 * q, m("G1"), "M"), (3 * q, m("A1"), "M")]
    # arrival: warm, not a full tutti (the title hit is the big one)
    s.hit("timpani", T0, 0.95, midi=m("D2"))
    s.hit("bdrum", T0, 0.8, dyn="f")
    s.hit("crash", T0, 0.7, dyn="f", gain_db=-4)
    pads(s, g, prog, nb, [("violas_sus", m("F#3"), m("D4"), 3, 0.9, 2),
                          ("trombone_sus", m("D3") - 2, m("D4"), 3, 0.75, 1),
                          ("horn_sus", m("F3"), m("D4"), 3, 0.7, 2)],
         vel=0.78, attack=0.15, release=0.6)
    bass_line(s, g, prog, nb, vel=0.78, attack=0.1, tuba=True)
    # rising violins
    rise = [(0, "D5"), (q, "F#5"), (2 * q, "B5"), (3 * q, "C#6")]
    for (b, nm) in rise:
        s.note("violins_sus", g.t(b), q * g.beat + 0.06, m(nm), 0.8 + 0.04 * b / nb, attack=0.2,
               cresc=(-3, 1), layers=2)
    hb = g.beat * min(1.0, nb / 7.0)
    for (t, d, mm, v) in motif(m("D4"), g.t(0.5), hb, ending="triumph", major=True, vel=0.92):
        s.note("horn_sus", t, d + 0.04, mm, v, attack=0.04, layers=3, gain_db=2)
        s.note("trumpet_sus", t, d + 0.04, mm, v * 0.8, attack=0.04, gain_db=-3)
    s.hit("timpani_roll", T1 - min(1.5, q * g.beat), 0.9, midi=m("A2"), dur=min(1.5, q * g.beat), cresc=(-12, 2))
    s.hit("susp", T1 - min(1.5, q * g.beat), 0.95, pattern="roll3_ff", dur=min(1.5, q * g.beat), cresc=(-14, 2))


def title(s, c):
    T0, TE = c["title"], c["end"]
    tail = TE - T0
    opening_hit(s, T0, major=True)
    s.chord("violins_sus", T0, tail - 0.3, [m("D5"), m("F#5"), m("A5")], 0.85, cresc=(2, -22), release=1.0)
    s.chord("violas_sus", T0, tail - 0.3, [m("A3"), m("D4")], 0.8, cresc=(1, -20), release=1.0)
    s.chord("trumpet_sus", T0, min(1.6, tail * 0.6), [m("D5"), m("A4")], 0.85, cresc=(0, -18), release=0.5)


def compose(cue=None) -> Score:
    c = validate(dict(DEFAULT_CUE, **(cue or {})))
    s = Score(c["duration"])
    golden(s, c)
    council(s, c)
    battle_section(s, c["battle"], c["night"], c["bpm"], c["accents"], c.get("accent_strength"))
    night(s, c)
    fortress(s, c)
    dawn(s, c)
    title(s, c)
    return s


def load_cue(path):
    """Read a cue: either plain DEFAULT_CUE keys, or an events file (as used by mix.py) whose
    "sync" block holds those keys. Unknown keys (e.g. "src", "_comment") are ignored."""
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    cue = dict(d["sync"]) if isinstance(d.get("sync"), dict) else dict(d)
    if "duration" in d:
        cue.setdefault("duration", d["duration"])
    return {k: v for k, v in cue.items() if k in DEFAULT_CUE}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cue", help="JSON cue (DEFAULT_CUE keys, or an events file with a 'sync' block)")
    ap.add_argument("--out", default=MEDIA_OUT)
    a = ap.parse_args()
    cue = load_cue(a.cue) if a.cue else None
    c = validate(dict(DEFAULT_CUE, **(cue or {})))
    print("cue:", json.dumps(c))
    stems = render(compose(c), rt60=2.8)
    stems = fade_out(stems, c["end"] - 0.6, min(c["duration"], c["end"] + 0.3))
    paths = write_stems(stems, a.out, "t2")
    mastered = dsp.master(stems["music"], target_lufs=-14.0)
    p = os.path.join(a.out, "t2_score_master.wav")
    sf.write(p, mastered, SR, subtype="PCM_24")
    print(json.dumps({"stems": paths, "master": p, "levels_master": dsp.report(mastered),
                      "levels_raw": dsp.report(stems["music"])}, indent=1))


if __name__ == "__main__":
    main()
