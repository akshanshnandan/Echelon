import json
from pathlib import Path

import pytest

from echelon.command_research.env import CommandEnv
from echelon.command_research.orchestrate import _plan
from echelon.command_research.train import train


def test_optional_potential_reward_preserves_v1_transitions():
    sparse = CommandEnv(opponent="balanced")
    explicit_sparse = CommandEnv(opponent="balanced", reward_version=1)
    shaped = CommandEnv(opponent="balanced", reward_version=2)
    for env in (sparse, explicit_sparse, shaped):
        env.reset(seed=37)
    initial = shaped._potential()
    for env in (sparse, explicit_sparse, shaped):
        assert env.action_masks()[0]
    obs1, reward1, done1, _, info1 = sparse.step(0)
    obs_same, reward_same, done_same, _, _ = explicit_sparse.step(0)
    obs2, reward2, done2, _, info2 = shaped.step(0)
    assert reward1 == reward_same
    assert done1 == done_same == done2
    assert (obs1 == obs_same).all() and (obs1 == obs2).all()
    assert sparse.battle.snapshot() == shaped.battle.snapshot()
    expected = reward1 + 0.2 * (0.99 * (0 if done2 else shaped._potential()) - initial)
    assert reward2 == pytest.approx(expected)
    assert info1["reward_version"] == 1 and info2["reward_version"] == 2
    tick = shaped.battle.tick
    _, invalid_reward, _, _, info = shaped.step(shaped.action_space.n)
    assert invalid_reward == 0 and info["invalid_action"] and shaped.battle.tick == tick
    with pytest.raises(ValueError, match="reward version"):
        CommandEnv(reward_version=3)


def test_shaped_training_checkpoint_provenance_and_resume_guard(tmp_path):
    output = tmp_path / "shaped"
    result = train(output=output, seed=6, steps=64, max_steps=64, checkpoint_steps=64,
                   max_minutes=2, max_memory_mb=4096, max_disk_mb=40,
                   experiment_id="shaped-smoke", reward_version=2)
    assert result["reward_version"] == 2
    assert result["parameters_changed"] and result["reload_prediction_matches"]
    assert result["invalid_actions"] == 0
    assert result["episodes"] > 0
    assert result["mean_episode_return"] is not None
    assert result["rollouts"][-1]["mean_episode_return_100"] is not None
    with pytest.raises(ValueError, match="Resume seed"):
        train(output=output, seed=6, steps=64, max_steps=128, checkpoint_steps=64,
              max_minutes=2, max_memory_mb=4096, max_disk_mb=40,
              experiment_id="shaped-smoke", reward_version=1,
              resume=output / "train_final.zip")


def test_shaping_plan_is_versioned_and_three_seed():
    plan = _plan(Path("docs/command_reward_shaping_experiments_v1.json"))
    assert {run["reward_version"] for run in plan["runs"]} == {2}
    assert {run["network_seed"] for run in plan["runs"]} == {0, 1, 2}


def test_published_shaping_artifact_matches_browser_copy():
    source = json.loads(Path("docs/command_reward_shaping_curves_v1.json").read_text(encoding="utf-8"))
    browser = json.loads(Path("web/public/research/reward_shaping_curves_v1.json").read_text(encoding="utf-8"))
    assert source == browser
    assert len(source["runs"]) == 3 and len(source["comparisons"]) == 6
    assert all(run["reward_version"] == 2 and run["completed_steps"] == 50048
               for run in source["runs"])
    assert all(row["network_seeds"] == 3 and row["deployment_seeds"] == 20
               for row in source["comparisons"])
    assert not source["reserved_final_test_opened"]
