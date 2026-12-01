"""Validate the frozen design without opening reserved outcomes."""

import json
from pathlib import Path

import pytest

from echelon.command_research.arena import evolutionary_agent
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
