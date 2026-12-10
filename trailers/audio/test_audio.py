"""Fast sanity tests for the trailer audio tools (no sample rendering needed).

    python -m pytest trailers/audio/test_audio.py -q
"""
from __future__ import annotations

import os
import sys

import pytest

# The trailer audio tools need the media venv (numpy, scipy, soundfile). A plain root `pytest` run
# without them skips this module instead of failing collection.
np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
pytest.importorskip("soundfile")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import dsp  # noqa: E402
from theory import m, motif, Grid, voice  # noqa: E402

SR = 48000


def test_note_names_and_voicing():
    assert m("C4") == 60 and m("D4") == 62 and m("Bb1") == 34
    assert voice(m("D2"), "m", m("D4"), m("D5")) == [62, 65, 69, 74]


def test_motif_shape():
    mo = motif(m("D4"), 1.0, 0.5, ending="heroic")
    assert [n[2] - m("D4") for n in mo] == [0, 7, 5, 3, 7]
    assert mo[0][0] == 1.0 and abs(sum(n[1] for n in mo) - 3.0) < 1e-9
    assert [n[2] - 62 for n in motif(62, 0, 1, ending="triumph", major=True)][3:] == [4, 12]


def test_grid():
    g = Grid(8.0, 120, 13.0)
    assert g.t(2) == 9.0 and g.beats == 10
    prog = [(0, 1, "m"), (4, 2, "M")]
    assert g.chord_at(prog, 3.9) == (1, "m") and g.chord_at(prog, 4) == (2, "M")


def _events_ok(score, duration):
    ts = [n.t for n in score.notes] + [h.t for h in score.hits]
    assert min(ts) >= 0 and max(ts) < duration
    assert all(0 < n.vel <= 1.0 for n in score.notes)


def test_trailer_one_cue_retimes():
    import compose_t1
    s = compose_t1.compose()
    _events_ok(s, 29.0)
    cue = {"battle": 12.5, "resolve": 22.0, "accents": [12.5, 14.1, 18.3]}
    s2 = compose_t1.compose(cue)
    _events_ok(s2, 29.0)
    # an accent produces a trumpet stab exactly at its time
    assert any(n.inst == "trumpet_stac" and abs(n.t - 14.1) < 1e-9 for n in s2.notes)


def test_split_accents_merges_and_routes():
    import compose_t1
    pre, bat, st = compose_t1.split_accents([2.57, 16, 19.8, 20.02, 22.4, 23.4], None, 13.0, 23.4)
    assert [t for t, _ in pre] == [2.57]
    assert bat == [16, 20.02, 22.4] and st == [1.0, 1.0, 1.0]


def test_trailer_two_cue_and_validation():
    import compose_t2
    s = compose_t2.compose()
    _events_ok(s, 52.0)
    assert any(n.inst == "trumpet_stac" and abs(n.t - 41.0) < 1e-9 for n in s.notes)  # fortress accent
    with pytest.raises(ValueError):
        compose_t2.compose({"night": 14.0})  # night before battle


def test_load_cue_accepts_events_file_sync_block(tmp_path):
    import json
    import compose_t1
    import compose_t2
    p = tmp_path / "ev.json"
    p.write_text(json.dumps({"duration": 50.0, "src": "x", "events": [],
                             "sync": {"night": 26.0, "accents": [15.5], "_note": "ignored"}}))
    assert compose_t2.load_cue(str(p)) == {"night": 26.0, "accents": [15.5], "duration": 50.0}
    p.write_text(json.dumps({"battle": 12.0, "_comment": "plain keys"}))
    assert compose_t1.load_cue(str(p)) == {"battle": 12.0}


def test_master_hits_loudness_and_ceiling():
    rng = np.random.default_rng(0)
    x = rng.normal(0, 0.05, (SR * 6, 2)).astype(np.float32)
    x[SR * 2:SR * 2 + 200] *= 30  # transient that the limiter must catch
    y = dsp.master(x, target_lufs=-14.0, ceiling_db=-1.2)
    assert abs(dsp.lufs(y) - (-14.0)) < 0.5
    assert dsp.true_peak_db(y) <= -1.0


def test_duck_is_light():
    import mix
    music = np.full((SR * 2, 2), 0.1, np.float32)
    fx = np.zeros_like(music)
    fx[SR // 2:] = 0.5
    ducked, gr = mix.duck(music, fx, max_db=3.0)
    assert 0 < gr.max() <= 3.0 + 1e-6
    assert np.allclose(ducked[:100], music[:100])


def test_mono_safe_keeps_mid_and_centres_bass():
    import mix
    t = np.arange(SR * 2) / SR
    lo, hi = np.sin(2 * np.pi * 60 * t), np.sin(2 * np.pi * 2000 * t)
    x = np.stack([0.5 * lo + 0.3 * hi, -0.5 * lo + 0.1 * hi], 1).astype(np.float32)  # anti-phase bass
    y = mix.mono_safe(x, bass_mono_hz=150, side_db=-6)

    def mid(a):
        return (a[:, 0] + a[:, 1]) / 2

    def side(a):
        return (a[:, 0] - a[:, 1]) / 2

    core = slice(SR // 4, -SR // 4)
    assert np.allclose(mid(y)[core], mid(x)[core], atol=1e-5)  # mono fold-down unchanged
    k = int(60 * 1.5)  # 60 Hz bin for a 1.5 s window
    assert np.abs(np.fft.rfft(side(y)[core]))[k] < 0.01 * np.abs(np.fft.rfft(side(x)[core]))[k]  # bass centred
    assert abs(np.std(side(y)[core]) / np.std(0.1 * hi[core]) - 10 ** (-6 / 20)) < 0.05  # high side -6 dB


def test_short_charge_at_zero_with_null_params():
    # regression (T1 v3 cue): charge at t=0, 0.6 s long, "dist"/"pan": null
    import mix
    bus = mix.place_events(2.0, [{"t": 0.0, "type": "charge", "dur": 0.6, "horses": 18, "dist": None,
                                  "pan": None, "gain": -6}])
    assert bus.shape == (2 * SR, 2) and np.isfinite(bus).all() and np.abs(bus).max() > 0
    assert np.abs(bus[int(0.6 * SR) + 10:]).max() < 1e-6  # nothing past the event's end
    assert np.abs(bus[int(0.6 * SR) - 5:int(0.6 * SR)]).max() < 0.05 * np.abs(bus).max()  # faded out, no cut


def test_musket_event_layers_align():
    # regression: dry shot and its reflection must come from the same shot (lengths vary)
    import sfx
    for seed in range(4):
        x = sfx.GENERATORS["musket"](np.random.default_rng(seed))
        assert x.ndim == 2 and x.shape[1] == 2 and len(x) > SR // 2
        assert np.isfinite(x).all() and np.abs(x).max() > 0


def test_restricted_licences_never_reach_pools(monkeypatch, tmp_path):
    # curation policy: BY-SA / NC recordings are never picked automatically
    import json
    import sfx
    for c in ("_manifest_licenses", "catalogue", "selection"):
        getattr(sfx, c).cache_clear()
    d = tmp_path / "flags_cloth"
    d.mkdir()
    for b in ("katwijk_ok.wav", "ulverston_sa.wav", "lisbon_nc.wav"):
        (d / b).write_bytes(b"")
    (tmp_path / "manifest.json").write_text(json.dumps([
        {"wav_path": "flags_cloth/katwijk_ok.wav", "license": "Creative Commons Attribution 3.0 (CC BY 3.0)"},
        {"wav_path": "flags_cloth/ulverston_sa.wav", "license": "CC BY-SA 3.0"},
        {"wav_path": "flags_cloth/lisbon_nc.wav", "license": "CC BY-NC 4.0"}]), encoding="utf-8")
    monkeypatch.setattr(sfx, "RAW", str(tmp_path))
    monkeypatch.setitem(sfx.DEFAULT_MATCH, "flags_cloth", r"katwijk|ulverston|lisbon")
    try:
        assert sfx.restricted_license("ulverston_sa.wav") and sfx.restricted_license("lisbon_nc.wav")
        assert not sfx.restricted_license("katwijk_ok.wav")
        assert [os.path.basename(p) for p, _, _ in sfx.pool("flags")] == ["katwijk_ok.wav"]
    finally:
        for c in ("_manifest_licenses", "catalogue", "selection"):
            getattr(sfx, c).cache_clear()


def test_real_library_pools_have_no_restricted_files():
    import sfx
    if not sfx._manifest_licenses():
        pytest.skip("SFX library / manifest not present")
    for role in sfx.POOLS:
        for p, _, _ in sfx.pool(role):
            assert not sfx.restricted_license(os.path.basename(p)), (role, p)
