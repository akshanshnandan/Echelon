"""Level calibration probe: renders one mid-register note per instrument and
prints peak / RMS so section balance can be set by analysis (not by ear)."""
import numpy as np
import dsp
from orchestra import Score, render_note, render_hit, Note, Hit

rng = np.random.default_rng(0)
probe = {"violins_sus": 69, "violins_spic": 69, "violins_trem": 69, "violas_sus": 62, "celli_sus": 50,
         "celli_spic": 50, "celli_trem": 50, "bass_sus": 38, "bass_spic": 38, "horn_sus": 57, "horn_stac": 57,
         "trombone_sus": 50, "trombone_stac": 50, "trumpet_sus": 67, "trumpet_stac": 67, "tuba_sus": 38,
         "bassoon_sus": 50, "clarinet_sus": 62, "flute_sus": 74, "oboe_sus": 69}
for inst, m in probe.items():
    for v in (0.4, 0.9):
        y, *_ = render_note(Note(inst, 0, 1.5, m, v), rng)
        seg = y[: int(1.0 * 48000)]
        print(f"{inst:14s} v={v} peak={dsp.to_db(np.abs(y).max()):6.1f} rms1s={dsp.to_db(np.sqrt((seg**2).mean())):6.1f} len={len(y)/48000:.2f}")
for kind, kw in [("timpani", {"midi": 38}), ("timpani_roll", {"midi": 38, "dur": 2.0}), ("bdrum", {}), ("snare", {}),
                 ("crash", {}), ("gong", {}), ("susp", {"pattern": "roll2_cresc"})]:
    for v in (0.4, 0.95):
        y, *_ = render_hit(Hit(kind, 0, v, **kw), rng)
        print(f"{kind:14s} v={v} peak={dsp.to_db(np.abs(y).max()):6.1f} rms={dsp.to_db(np.sqrt((y[:48000]**2).mean())):6.1f} len={len(y)/48000:.2f}")
