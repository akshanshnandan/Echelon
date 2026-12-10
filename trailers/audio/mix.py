"""Final trailer mixer: music stem + event-synced SFX + ambience beds -> mastered mix.

    python mix.py --music t1_music.wav --events events_t1.json --out DIR --name t1

events JSON:
{
  "duration": 29.0,
  "events": [ {"t": 0.0, "type": "cannon", "pan": -0.3, "gain": 0, "dist": 0.0},
              {"t": 13.0, "type": "volley", "pan": 0.2, "gain": -2, "n_guns": 40},
              {"t": 15.2, "type": "charge", "dur": 4.0, "pan": 0.4, "gain": -6}, ... ],
  "beds":   [ {"type": "wind", "t0": 0, "t1": 29, "gain": -24},
              {"type": "battle_ambience", "t0": 13, "t1": 23, "gain": -20} ],
  "duck_db": 3.0,         # max music gain reduction under SFX (light ducking)
  "stereo": {"bass_mono_hz": 150, "side_db": -2.5}   # optional mono-safe treatment (see mono_safe)
}
Re-master an existing mix from its stems (e.g. mono-safe), timing unchanged:
    python mix.py --music t1_music.wav --events events_t1.json --out DIR --name t1 --remaster _monosafe --mono-safe
Types: volley | musket | cannon | cannon_far | impact | boom | whoosh | charge | hooves |
wind | flags | campfire | file (with "path") | any recorded category name in sfx/raw
(e.g. battle_ambience, night, drums, thunder, marching) played from "start" for "dur".
"""
from __future__ import annotations

import argparse
import json
import os

import numpy as np
import soundfile as sf

import dsp
import sfx
from samplelib import SR, load

GAIN_STAGE = {  # nominal per-type level so a gain of 0 dB is a sensible mix level
    "volley": -10, "musket": -12, "cannon": -8, "cannon_far": -12, "impact": -10, "boom": -10,
    "whoosh": -16, "charge": -12, "hooves": -16, "wind": -22, "flags": -20, "campfire": -18,
}


def _generate(ev, rng):
    typ = ev["type"]
    params = {k: v for k, v in ev.items() if k not in ("t", "type", "pan", "gain", "seed", "width", "t0", "t1", "path",
                                                         "start", "fade_in", "fade_out", "src") and not k.startswith("_")
              and v is not None}  # null in the cue = use the generator default
    if typ == "file":
        x = load(ev["path"])
        a = int(ev.get("start", 0) * SR)
        x = x[a:a + int(ev["dur"] * SR)] if ev.get("dur") else x[a:]
        return sfx.fade(x, ev.get("fade_in", 0.005), ev.get("fade_out", 0.1))
    if typ in sfx.GENERATORS:
        return sfx.GENERATORS[typ](rng, **params)
    dur = ev.get("dur") or (ev.get("t1", 0) - ev.get("t0", 0)) or 5.0
    is_bed = "t0" in ev
    x = sfx.recorded(typ, n=ev.get("n", 0), start=ev.get("start", 0.0), match=ev.get("match"),
                     prefer="loop_bed" if is_bed else None)
    if x is None:
        raise ValueError(f"no generator or recorded category for {typ!r}")
    x = sfx.normalize_peak(x, -6)
    if is_bed:  # beds loop to fill their span; one-shots play once (truncated to dur)
        x = sfx._loop_to(x, int(dur * SR))
    else:
        x = x[:int(dur * SR)]
    return sfx.fade(x, ev.get("fade_in", 0.3), ev.get("fade_out", 0.5))


def _val(ev, key, default):
    v = ev.get(key)
    return default if v is None else v


def place_events(duration, events, seed=1):
    n = int(duration * SR)
    bus = np.zeros((n, 2), np.float32)
    for k, ev in enumerate(events):
        rng = np.random.default_rng(ev.get("seed", seed * 1000 + k))
        x = _generate(ev, rng)
        if np.abs(x).max() > 0 and ev["type"] in GAIN_STAGE:
            # normalise designed/recorded generators by peak, then apply nominal level
            x = sfx.normalize_peak(x, 0.0) * dsp.db(GAIN_STAGE[ev["type"]] + 6)
        elif np.abs(x).max() > 0:
            x = sfx.normalize_peak(x, -12)
        x = x * dsp.db(_val(ev, "gain", 0.0))
        x = dsp.place(x, pan=_val(ev, "pan", 0.0), width=_val(ev, "width", 1.0))
        t = ev.get("t", ev.get("t0", 0.0))
        i = int(round(t * SR))
        if i >= n:
            continue
        if i < 0:
            x, i = x[-i:], 0
        m = min(len(x), n - i)
        bus[i:i + m] += x[:m]
    return bus


def beds(duration, bed_list, seed=2):
    evs = []
    for b in bed_list:
        e = dict(b)
        e["t"] = b.get("t0", 0.0)
        e["dur"] = b.get("t1", duration) - e["t"]
        evs.append(e)
    return place_events(duration, evs, seed)


def duck(music, sfx_bus, max_db=3.0, thresh_db=-30.0, attack=0.015, release=0.45):
    """Light sidechain ducking of music from SFX level (dB-domain follower)."""
    lvl = dsp.to_db(np.sqrt(dsp.lowpass((sfx_bus ** 2).mean(1), 25, 1) + 1e-12))
    gr = np.clip((lvl - thresh_db) * 0.25, 0, max_db)
    gr = dsp.envelope_follower(gr.astype(np.float64), attack, release)
    return (music * dsp.db(-gr)[:, None]).astype(np.float32), gr


def mono_safe(x, bass_mono_hz=150.0, side_db=-2.5, sr=SR):
    """Mono-compatibility treatment in M/S: the side channel is high-passed (zero-phase) so the low
    end is mono, and turned down by side_db. The mid (= mono fold-down) is untouched."""
    from scipy.signal import butter, sosfiltfilt
    x = np.asarray(x, np.float64)
    mid, side = (x[:, 0] + x[:, 1]) * 0.5, (x[:, 0] - x[:, 1]) * 0.5
    if bass_mono_hz:
        side = sosfiltfilt(butter(4, bass_mono_hz, "highpass", fs=sr, output="sos"), side)
    side = side * dsp.db(side_db)
    return np.stack([mid + side, mid - side], 1).astype(np.float32)


def _finish(full, spec, target_lufs, ceiling_db):
    """Optional stereo treatment, master, then head/tail fades."""
    st = spec.get("stereo")
    if st:
        full = mono_safe(full, st.get("bass_mono_hz", 150.0), st.get("side_db", -2.5))
    mastered = dsp.master(full, target_lufs=target_lufs, ceiling_db=ceiling_db)
    head = int(spec.get("head_fade", 0.0) * SR)
    if head:
        mastered[:head] *= np.linspace(0, 1, head)[:, None]
    tail = int(spec.get("tail_fade", 0.3) * SR)
    if tail:
        mastered[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mastered


def remaster(stem_dir, name, music, spec, suffix="_monosafe", target_lufs=-14.0, ceiling_db=-1.2):
    """Re-master an existing mix from its saved stems (no SFX regeneration; timing identical).

    The stems were written at a common gain g; g is recovered from the ducked-music stem against the
    raw music (ducking only ever lowers the level), so the glue compressor sees the original level."""
    st = {k: load(os.path.join(stem_dir, f"{name}_stem_{k}.wav")) for k in ("music_ducked", "sfx", "ambience")}
    n = len(st["music_ducked"])
    if isinstance(music, str):
        music = load(music)
    music = np.pad(music, ((0, max(0, n - len(music))), (0, 0)))[:n]
    w = SR // 2
    ratios = []
    for i in range(0, n - w, w):
        a = float(np.sqrt((music[i:i + w] ** 2).mean()))
        if a > 1e-3:
            ratios.append(float(np.sqrt((st["music_ducked"][i:i + w] ** 2).mean())) / a)
    g = float(np.percentile(ratios, 95)) if ratios else 1.0
    full = (st["music_ducked"] + st["sfx"] + st["ambience"]) / g
    mastered = _finish(full, spec, target_lufs, ceiling_db)
    p = os.path.join(stem_dir, f"{name}_final_mix{suffix}.wav")
    sf.write(p, mastered, SR, subtype="PCM_24")
    return {"final": p, "stem_gain_db": round(float(dsp.to_db(g)), 2), "levels": dsp.report(mastered)}


def mix(music, spec, out_dir=None, name="mix", target_lufs=-14.0, ceiling_db=-1.2):
    """music: stereo array or path. spec: dict as in module docstring. Returns dict."""
    if isinstance(music, str):
        music = load(music)
    sfx.USED.clear()
    dur = spec.get("duration", len(music) / SR)
    n = int(dur * SR)
    music = np.pad(music, ((0, max(0, n - len(music))), (0, 0)))[:n].astype(np.float32)
    fx = place_events(dur, spec.get("events", []))
    bed = beds(dur, spec.get("beds", []))
    ducked, gr = duck(music, fx + bed * 0.5, spec.get("duck_db", 3.0))
    full = ducked + fx + bed
    mastered = _finish(full, spec, target_lufs, ceiling_db)
    res = {"levels": dsp.report(mastered), "max_duck_db": round(float(gr.max()), 2)}
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
        paths = {}
        g = dsp.db(target_lufs - dsp.lufs(full)) if np.abs(full).max() > 0 else 1.0
        for k, x in (("music_ducked", ducked), ("sfx", fx), ("ambience", bed)):
            p = os.path.join(out_dir, f"{name}_stem_{k}.wav")
            sf.write(p, (x * g).astype(np.float32), SR, subtype="FLOAT")
            paths[k] = p
        p = os.path.join(out_dir, f"{name}_final_mix.wav")
        sf.write(p, mastered, SR, subtype="PCM_24")
        paths["final"] = p
        # provenance: every recorded SFX file that went into this mix, with licence/attribution
        p = os.path.join(out_dir, f"{name}_sfx_credits.json")
        json.dump(sfx.credits(), open(p, "w", encoding="utf-8"), indent=1)
        paths["credits"] = p
        res["paths"] = paths
    res["audio"] = mastered
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--music", required=True)
    ap.add_argument("--events", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--name", default="mix")
    ap.add_argument("--ceiling", type=float, default=-1.2, help="true-peak ceiling dBTP")
    ap.add_argument("--remaster", metavar="SUFFIX",
                    help="re-master from the stems already in --out (e.g. _monosafe) instead of mixing")
    ap.add_argument("--mono-safe", nargs="?", const="150,-2.5", metavar="HZ,SIDE_DB",
                    help="mono-compatible stereo: side high-passed at HZ and scaled by SIDE_DB")
    a = ap.parse_args()
    spec = json.load(open(a.events, encoding="utf-8"))
    if a.mono_safe:
        hz, sdb = (float(v) for v in a.mono_safe.split(","))
        spec["stereo"] = {"bass_mono_hz": hz, "side_db": sdb}
    if a.remaster:
        print(json.dumps(remaster(a.out, a.name, a.music, spec, a.remaster, ceiling_db=a.ceiling), indent=1))
        return
    r = mix(a.music, spec, a.out, a.name, ceiling_db=a.ceiling)
    r.pop("audio")
    print(json.dumps(r, indent=1))


if __name__ == "__main__":
    main()
