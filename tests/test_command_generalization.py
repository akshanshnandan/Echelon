"""Held-out scenario boundaries and uncertainty grouping."""
from pathlib import Path
from unittest.mock import patch

import pytest

from echelon.command_research.generalization import run, summarize


def test_heldout_pool_excludes_development_and_training_seeds():
    with pytest.raises(ValueError, match="held-out"):
        run({"b0": Path("unused")}, seeds=[0])
    with pytest.raises(ValueError, match="held-out"):
        run({"b0": Path("unused")}, seeds=[1000])


def test_matched_runs_and_seed_groups_are_required():
    rows = [{"run": run_id, "seed": seed, "reward": reward, "invalid_actions": 0,
             "decisions": 10}
            for run_id, rewards in (("b0", (1, -1)), ("b1", (1, 1)))
            for seed, reward in zip((100, 101), rewards)]
    result = summarize(rows, resamples=100)
    assert result["battles"] == 4
    assert result["score"] == 0.75
    assert result["score_ci95"][0] <= result["score"] <= result["score_ci95"][1]
    with pytest.raises(ValueError, match="Incomplete"):
        summarize(rows[:-1], resamples=10)


def test_runner_labels_pool_and_preserves_personality_and_run():
    def fake_evaluate(checkpoint, *, seeds, opponent, scenario_pool):
        assert scenario_pool == "heldout-deployment-v1"
        return {"battles": [{"seed": seed, "map": "open_field", "roster": ["infantry"] * 4,
                             "army": "Blue", "reward": 1, "invalid_actions": 0,
                             "decisions": 5} for seed in seeds]}

    with patch("echelon.command_research.generalization.evaluate", side_effect=fake_evaluate):
        result = run({"b0": Path("a.zip"), "b1": Path("b.zip")},
                     seeds=(100, 101), opponents=("balanced",))
    assert result["scenario_pool"] == "heldout-deployment-v1"
    assert result["summary"]["overall"]["battles"] == 4
    assert set(result["summary"]["run"]) == {'"b0"', '"b1"'}
