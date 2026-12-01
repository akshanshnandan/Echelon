"""Validate the frozen design without opening reserved outcomes."""

import json
from pathlib import Path

import pytest

from echelon.command_research.arena import evolutionary_agent
from echelon.command_research import final_test
from echelon.command_research.final_test import DEFAULT_FREEZE, scenarios, simulate, validate_freeze


def test_final_freeze_is_complete_and_disjoint_before_any_outcome_is_opened():
    plan = validate_freeze(DEFAULT_FREEZE, verify_artifacts=False)
    rows = scenarios(plan)
    assert len(rows) == 960
    assert len({(row["simulator_seed"], row["map_name"], tuple(row["roster"]),
                 tuple(row["enemy_roster"]), row["agent_army"], row["opponent"])
                for row in rows}) == 960
    assert {row["simulator_seed"] for row in rows} == set(range(200000, 200020))
    assert len(plan["models"]) * len(rows) == plan["max_battles"]


def test_candidate_runner_is_deterministic_on_training_scenario_only():
    docs = Path(__file__).resolve().parents[1] / "docs"
    study = json.loads((docs / "command_cem_v2_development_v1.json").read_text())
    agent = evolutionary_agent(study["runs"][0]["best_weights"], "final-runner-smoke")
    scenario = {"simulator_seed": 100000, "map_name": "open_field",
                "roster": ["infantry", "infantry", "cavalry", "artillery"],
                "enemy_roster": ["infantry", "infantry", "cavalry", "cavalry"],
                "agent_army": "Blue", "opponent": "balanced"}
    first = simulate(agent, scenario)
    second = simulate(agent, scenario)
    first.pop("inference_ms_per_decision")
    second.pop("inference_ms_per_decision")
    assert first == second
    assert first["invalid_actions"] == 0


def test_freeze_rejects_changed_scenario_design(tmp_path):
    plan = json.loads(DEFAULT_FREEZE.read_text())
    plan["simulator_seed_count"] += 1
    path = tmp_path / "changed.json"
    path.write_text(json.dumps(plan))
    with pytest.raises(ValueError, match="modified final-test freeze"):
        validate_freeze(path, verify_artifacts=False)


def test_completed_final_run_preserves_original_wall_time(tmp_path, monkeypatch):
    freeze = tmp_path / "freeze.json"
    freeze.write_text("{}")
    output = tmp_path / "result"
    output.mkdir()
    sha = final_test.digest(freeze)
    (output / "freeze_sha256.txt").write_text(sha + "\n")
    model = {"id": "one", "sha256": "a" * 64}
    scenario = {"simulator_seed": 100000}
    row = {"index": 0, "model_id": "one", "checkpoint_sha256": model["sha256"],
           "scenario": scenario}
    (output / "one.jsonl").write_text(json.dumps(row) + "\n")
    progress = {"status": "completed", "freeze_sha256": sha,
                "models": [{"id": "one", "completed": 1}], "wall_seconds": 123.4}
    (output / "progress.json").write_text(json.dumps(progress))
    monkeypatch.setattr(final_test, "validate_freeze", lambda _: {
        "models": [model], "decision_ticks": 30, "scenario_pool": "test",
        "max_wall_minutes": 60, "max_memory_mb": 4096, "max_disk_mb": 160})
    monkeypatch.setattr(final_test, "scenarios", lambda _: [scenario])
    assert final_test.run(freeze_path=freeze, output_root=output) == progress
    assert json.loads((output / "progress.json").read_text()) == progress


def test_resumed_final_run_accumulates_prior_wall_time(tmp_path, monkeypatch):
    freeze = tmp_path / "freeze.json"
    freeze.write_text("{}")
    output = tmp_path / "result"
    output.mkdir()
    sha = final_test.digest(freeze)
    (output / "freeze_sha256.txt").write_text(sha + "\n")
    previous = {"status": "runtime_limit", "freeze_sha256": sha,
                "models": [{"id": "one", "completed": 0}], "wall_seconds": 123.4}
    (output / "progress.json").write_text(json.dumps(previous))
    model = {"id": "one", "sha256": "a" * 64}
    scenario = {"simulator_seed": 100000}
    monkeypatch.setattr(final_test, "validate_freeze", lambda _: {
        "models": [model], "decision_ticks": 30, "scenario_pool": "test",
        "max_wall_minutes": 60, "max_memory_mb": 4096, "max_disk_mb": 160})
    monkeypatch.setattr(final_test, "scenarios", lambda _: [scenario])
    monkeypatch.setattr(final_test, "load_agent", lambda _: object())
    monkeypatch.setattr(final_test, "simulate", lambda *_args, **_kwargs: {"score": 1.0})
    monkeypatch.setattr(final_test, "process_memory_mb", lambda: 0)
    monkeypatch.setattr(final_test, "directory_mb", lambda _: 0)
    result = final_test.run(freeze_path=freeze, output_root=output)
    assert result["status"] == "completed" and result["wall_seconds"] >= 123.4
    assert json.loads((output / "progress.json").read_text())["wall_seconds"] >= 123.4
