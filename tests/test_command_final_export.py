"""Final-result integrity checks that never use reserved battle outcomes."""

from copy import deepcopy
import json
from pathlib import Path

import pytest

from echelon.command_research.final_export import _interval, _score, _validate_row
from echelon.command_research.final_test import DEFAULT_FREEZE, scenarios, validate_freeze
from echelon.command_research.selfplay_v2 import digest


def test_grouped_interval_is_reproducible_and_requires_frozen_grid():
    by_run = [[value / 100 for _ in range(20)] for value in (20, 40, 60)]
    assert _interval(by_run, "fixed:balanced") == _interval(by_run, "fixed:balanced")
    low, high = _interval(by_run, "fixed:balanced")
    assert low <= 0.4 <= high
    with pytest.raises(ValueError, match="three independent runs"):
        _interval(by_run[:2], "fixed:balanced")


def test_final_row_rejects_changed_scenario_outcome_and_hash():
    scenario = {"simulator_seed": 200000, "agent_army": "Blue"}
    model = {"id": "model", "sha256": "a" * 64}
    row = {"index": 0, "scenario": scenario, "model_id": "model",
           "checkpoint_sha256": model["sha256"], "winner": "Blue", "reason": "objective",
           "score": 1.0, "ticks": 100, "decisions": 4, "invalid_actions": 0,
           "inference_ms_per_decision": 1.2,
           "final_routing_count": {"Blue": 1, "Red": 2},
           "final_mean_morale": {"Blue": 45.0, "Red": 28.0}}
    _validate_row(row, model, scenario, 0)
    assert _score([row]) == 1.0
    for field, bad in (("score", 0.0), ("winner", "Green"), ("ticks", 0),
                       ("inference_ms_per_decision", float("nan")),
                       ("checkpoint_sha256", "b" * 64)):
        changed = deepcopy(row)
        changed[field] = bad
        with pytest.raises(ValueError, match="differs from freeze"):
            _validate_row(changed, model, scenario, 0)
    with pytest.raises(ValueError, match="Empty"):
        _score([])


def test_published_final_artifacts_match_the_precommitted_grid():
    root = Path(__file__).resolve().parents[1]
    summary_path = root / "docs/command_final_summary_v1.json"
    battles_path = root / "docs/command_final_battles_v1.json"
    registry_path = root / "docs/command_model_registry_v3.json"
    assert digest(summary_path) == digest(root / "web/public/research/command_final_summary_v1.json")
    assert digest(battles_path) == digest(root / "web/public/research/command_final_battles_v1.json")
    assert digest(registry_path) == digest(root / "web/public/research/model_registry_v3.json")
    summary = json.loads(summary_path.read_text())
    battles = json.loads(battles_path.read_text())
    plan = validate_freeze(DEFAULT_FREEZE, verify_artifacts=False)
    grid = scenarios(plan)
    assert summary["freeze_sha256"] == battles["freeze_sha256"] == digest(DEFAULT_FREEZE)
    assert len(battles["battles"]) == summary["total_battles"] == plan["max_battles"]
    assert len(summary["models"]) == len(plan["models"])
    registry = json.loads(registry_path.read_text())
    assert registry["schema_version"] == 3
    registry_final = {item["id"]: item for item in registry["models"] if "final_test" in item}
    assert set(registry_final) == {item["id"] for item in plan["models"]}
    for model_index, model in enumerate(plan["models"]):
        start = model_index * len(grid)
        rows = battles["battles"][start:start + len(grid)]
        for index, row in enumerate(rows):
            _validate_row(row, model, grid[index], index)
        assert summary["models"][model_index]["checkpoint_sha256"] == model["sha256"]
        assert registry_final[model["id"]]["checkpoint_sha256"] == model["sha256"]
        for opponent in plan["scripted_opponents"]:
            subset = [row for row in rows if row["scenario"]["opponent"] == opponent]
            assert summary["models"][model_index]["by_opponent"][opponent]["score"] == _score(subset)
            assert registry_final[model["id"]]["final_test"]["score_by_opponent"][opponent] == _score(subset)
