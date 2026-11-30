"""Training allocations are explicit, durable, and disjoint from evaluation."""
import json

import pytest

from echelon.command_research.env import CommandEnv
from echelon.command_research.scenario_plan import EpisodeLedger, load_manifest, scenario_at, simulator_seed_for_reset


def test_actual_simulator_seed_pools_are_disjoint():
    manifest = load_manifest()
    train = manifest["training"]
    final = manifest["reserved_final"]
    training_seeds = set(range(train["simulator_seed_start"], train["simulator_seed_stop"]))
    development = set(manifest["development"]["simulator_seeds"])
    reserved = set(range(final["simulator_seed_start"], final["simulator_seed_stop"]))
    assert training_seeds.isdisjoint(development)
    assert training_seeds.isdisjoint(reserved)
    assert development.isdisjoint(reserved)
    for reset_seed, expected in zip(manifest["development"]["reset_seeds"],
                                    manifest["development"]["simulator_seeds"]):
        assert simulator_seed_for_reset(reset_seed) == expected


def test_scenario_stream_is_independent_of_network_seed_and_uses_both_sides_maps():
    manifest = load_manifest()
    first = [scenario_at(manifest, index=i, scenario_seed=73,
                         opponents=("balanced", "aggressive", "defensive")) for i in range(32)]
    assert [row["simulator_seed"] for row in first] == list(range(100_000, 100_032))
    assert {row["agent_army"] for row in first} == {"Blue", "Red"}
    assert {row["map_name"] for row in first} == {"open_field", "ridge_forest"}
    assert len({tuple(row["roster"]) for row in first}) == 2
    assert {row["opponent"] for row in first} == {"balanced", "aggressive", "defensive"}


def test_episode_ledger_records_actual_battle_and_resume_skips_interrupt(tmp_path):
    source = EpisodeLedger(output=tmp_path, experiment_id="pilot-1", scenario_seed=73,
                           opponents=("balanced", "aggressive"))
    env = CommandEnv(scenario_source=source)
    _, info = env.reset(seed=999)
    assert info["simulator_seed"] == 100_000
    assert info["scenario_id"] == "training-v2-000000"
    assert info["experiment_id"] == "pilot-1"
    assert info["army"] in ("Blue", "Red")
    env.close()  # interrupted before terminal; that scenario is consumed
    resumed = EpisodeLedger(output=tmp_path, experiment_id="pilot-1", scenario_seed=73,
                            opponents=("balanced", "aggressive"), resume=True)
    env = CommandEnv(scenario_source=resumed)
    _, info = env.reset(seed=0)  # SB3 may reseed this; allocation stays independent.
    assert info["simulator_seed"] == 100_001
    assert resumed.allocations[0]["environment_reset_seed"] == 999
    assert resumed.allocations[1]["environment_reset_seed"] == 0
    for _ in range(61):
        _, _, done, _, info = env.step(0)
        if done:
            break
    assert done
    assert resumed.completed == {1}
    events = [json.loads(line) for line in (tmp_path / "episodes.jsonl").read_text().splitlines()]
    assert [event["event"] for event in events] == ["allocated", "allocated", "completed"]
    assert events[1]["scenario"]["simulator_seed"] == 100_001
    with pytest.raises(ValueError, match="matching resume"):
        EpisodeLedger(output=tmp_path, experiment_id="pilot-1", scenario_seed=74,
                      opponents=("balanced", "aggressive"), resume=True)
    env.close()
