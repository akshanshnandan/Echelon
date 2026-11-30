"""Old SB3 reset streams and published seed audit stay reproducible."""
import json
from pathlib import Path

from echelon.command_research.audit_seed_history import audit, historical_stream, reset_to_simulator_seed


def test_historical_first_seeds_match_instrumented_sb3_resets():
    assert [reset_to_simulator_seed(seed) for seed in (0, 1, 2)] == [3653403231, 2032329983, 3597359297]
    assert [next(historical_stream(seed, "mixture", 0))[1] for seed in (0, 1, 2)] == [3653403231, 2032329983, 3597359297]


def test_published_audit_detects_partial_development_seed_overlap():
    actual = audit()
    published = json.loads((Path(__file__).resolve().parents[1] / "docs/command_historical_seed_audit_v1.json").read_text(encoding="utf-8"))
    assert actual == published
    assert len(actual["runs"]) == 9
    assert actual["selfplay_first_reset_probe"]["actual_first_training_simulator_seed"] == 2032329983
    assert len(actual["cem_reset_seed_audit"]["actual_simulator_seeds"]) == 10
    assert actual["cem_reset_seed_audit"]["collisions_with_environment_development"] == []
    for run in actual["runs"]:
        assert any(item["evaluation_pool"] == "development-v1" and item["episode_index"] == 0
                   for item in run["seed_collisions"])
        assert not any(item["identical_full_configuration"] for item in run["seed_collisions"])
