"""Shared musical material: note names, chords, the Echelon motif, tempo grids."""
from __future__ import annotations

NOTE = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6,
        "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def m(name: str) -> int:
    """'D4' -> 62 (scientific pitch, C4 = 60)."""
    if name[-2] == "-":
        letter, octv = name[:-2], int(name[-2:])
    else:
        letter, octv = name[:-1], int(name[-1])
    return 12 * (octv + 1) + NOTE[letter]


# chord qualities as semitone stacks from the root
QUAL = {"m": (0, 3, 7), "M": (0, 4, 7), "sus4": (0, 5, 7), "sus2": (0, 2, 7), "m7": (0, 3, 7, 10),
        "5": (0, 7), "dim": (0, 3, 6), "M7": (0, 4, 7, 11), "add9": (0, 4, 7, 14), "madd9": (0, 3, 7, 14)}


def chord_tones(root: int, qual: str):
    return [root + i for i in QUAL[qual]]


def voice(root: int, qual: str, lo: int, hi: int):
    """All chord tones of (root, qual) inside [lo, hi]."""
    pcs = {(root + i) % 12 for i in QUAL[qual]}
    return [n for n in range(lo, hi + 1) if n % 12 in pcs]


# ---- The Echelon motif -------------------------------------------------------
# Five notes: tonic, rising fifth, then a stepwise fall (4th, 3rd) and a variable
# answer note. Rhythm in beats: short-LONG-short-short-LONG.
MOTIF_INTERVALS = (0, 7, 5, 3)
MOTIF_RHYTHM = (1.0, 2.0, 0.5, 0.5, 2.0)
ENDINGS = {
    "defeated": 0,     # falls back to the tonic: futility
    "question": 2,     # unresolved 2nd
    "heroic": 7,       # returns to the fifth, ready to climb
    "triumph": 12,     # leaps to the octave
}


def motif(tonic: int, t0: float, beat: float, ending="heroic", major=False, scale=1.0, vel=0.8):
    """Return [(t, dur, midi, vel)] for the motif starting at t0."""
    iv = list(MOTIF_INTERVALS)
    if major:
        iv[3] = 4  # minor third -> major third
    iv.append(ENDINGS[ending] if isinstance(ending, str) else ending)
    out, t = [], t0
    accents = (1.0, 1.08, 0.9, 0.92, 1.05)
    for i, (d, r) in enumerate(zip(iv, MOTIF_RHYTHM)):
        dur = r * beat * scale
        out.append((t, dur, tonic + d, min(1.0, vel * accents[i])))
        t += dur
    return out


class Grid:
    """Section-relative tempo grid: beat b -> seconds."""

    def __init__(self, start: float, bpm: float, end: float | None = None):
        self.start, self.bpm, self.end = start, bpm, end
        self.beat = 60.0 / bpm

    def t(self, b: float) -> float:
        return self.start + b * self.beat

    @property
    def beats(self) -> float:
        return (self.end - self.start) / self.beat if self.end is not None else 0

    def chord_at(self, prog, b):
        """prog = [(beat_start, root, qual)] sorted; returns active (root, qual)."""
        cur = prog[0]
        for p in prog:
            if p[0] <= b + 1e-9:
                cur = p
        return cur[1], cur[2]
