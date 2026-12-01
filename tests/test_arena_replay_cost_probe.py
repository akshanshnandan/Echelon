"""Bounds and real replay verification for the local Arena cost probe."""
import pytest

from scripts.probe_arena_replay_cost import probe


@pytest.mark.parametrize("options", [
    {"seeds": []}, {"seeds": [1, 2, 3, 4]}, {"seeds": [-1]},
    {"sizes": []}, {"sizes": ["grand", "grand"]}, {"sizes": ["unknown"]},
    {"concurrency": 0}, {"concurrency": 4},
])
def test_probe_rejects_unbounded_or_invalid_work(options):
    with pytest.raises(ValueError):
        probe(**options)


def test_probe_verifies_a_completed_recording():
    result = probe(seeds=(17,), sizes=("skirmish",), concurrency=1)
    row = result["results"][0]
    assert row["ticks"] > 0
    assert row["commands"] > 0
    assert row["checkpoints"] > 0
    assert row["payload_bytes"] > 0
    assert row["verification_seconds"] > 0
