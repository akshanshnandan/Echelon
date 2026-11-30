"""Explicit-scenario CEM resumes without replaying completed generations."""

import pytest

from echelon.command_research.evolution_v2 import evolve_v2, generation_scenarios, evaluate_development_v2
from echelon.command_research.scenario_plan import load_manifest


def test_generation_scenarios_use_reserved_training_range_and_mirror_sides():
    scenarios = list(generation_scenarios(0, scenario_seed=73, seed_groups=2,
                                          manifest=load_manifest()))
    assert len(scenarios) == 8
    assert {row["simulator_seed"] for row in scenarios} == {100_000, 100_001}
    assert {row["agent_army"] for row in scenarios} == {"Blue", "Red"}
    assert {row["map_name"] for row in scenarios} == {"open_field", "ridge_forest"}


def test_evolution_v2_resumes_and_tracks_actual_objective_work(tmp_path):
    output = tmp_path / "cem"
    first = evolve_v2(output=output, seed=7, generations=1, population=4,
                      elite_count=1, seed_groups=1, max_minutes=2)
    assert first["completed_generations"] == 1
    assert first["objective_evaluations"] == 4
    assert first["simulation_episodes"] == 16
    assert first["work_objective_evaluations"] == 4
    second = evolve_v2(output=output, seed=7, generations=2, population=4,
                       elite_count=1, seed_groups=1, max_minutes=2, resume=True)
    assert second["completed_generations"] == 2
    assert second["objective_evaluations"] == 8
    assert second["simulation_episodes"] == 32
    assert second["history"][0] == first["history"][0]
    assert second["history"][1]["simulator_seeds"] == [100_001]
    development = evaluate_development_v2(second["best"]["weights"], seeds=range(1))
    assert {name: item["battles"] for name, item in development["summary"].items()} == {
        "balanced": 8, "aggressive": 8, "defensive": 8}
    assert all(item["invalid_actions"] == 0 for item in development["summary"].values())
    with pytest.raises(ValueError, match="matching"):
        evolve_v2(output=output, seed=8, generations=3, population=4,
                  elite_count=1, seed_groups=1, resume=True)


def test_evolution_v2_can_resume_before_first_complete_generation(tmp_path):
    output = tmp_path / "interrupted"
    first = evolve_v2(output=output, generations=1, population=4,
                      elite_count=1, seed_groups=1, max_minutes=1e-9)
    assert first["completed_generations"] == 0
    assert first["termination_reason"] == "runtime_limit"
    second = evolve_v2(output=output, generations=1, population=4,
                       elite_count=1, seed_groups=1, max_minutes=2, resume=True)
    assert second["completed_generations"] == 1
