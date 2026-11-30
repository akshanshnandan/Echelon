"""The experimental action head must leave v1 bytes and battle ticks intact."""

import pytest
import numpy as np

from echelon.command_research.candidate_v2 import (ACTION_COUNT, GROUP_CHOICES, GROUPS,
                                                   UNIT_CHOICES, apply_action, legal_mask)
from echelon.command_research.encoding import ACTION_COUNT as V1_ACTION_COUNT
from echelon.command_research.encoding import legal_mask as v1_mask
from echelon.command_research.env import CommandEnv
from echelon.command_research.evaluate import evaluate
from echelon.command_research.train import train


@pytest.mark.parametrize("army", ["Blue", "Red"])
def test_v2_single_and_group_moves_are_legal_and_tick_free(army):
    env = CommandEnv(agent_army=army, action_version=2)
    env.reset(seed=42)
    battle = env.battle
    assert env.action_space.n == ACTION_COUNT
    assert env._info()["action_version"] == 2
    assert len(v1_mask(battle, army)) == V1_ACTION_COUNT
    mask = legal_mask(battle, army)
    assert len(mask) == ACTION_COUNT and mask[0]
    initial_tick = battle.tick
    single_lane = 1 + 4
    assert mask[single_lane]
    apply_action(battle, army, single_lane)
    own = [unit for unit in battle.units.values() if unit.army == army]
    assert own[0].order == "MOVE"
    assert own[0].destination[0] == pytest.approx(battle.width * (0.65 if army == "Blue" else 0.35))
    group_base = 1 + 15 * UNIT_CHOICES
    all_defend = group_base + GROUPS.index("all") * GROUP_CHOICES + 1
    assert mask[all_defend]
    apply_action(battle, army, all_defend)
    assert all(unit.order == "DEFEND" for unit in own if unit.effective)
    for candidate in np.flatnonzero(mask):
        apply_action(battle, army, int(candidate))
    assert battle.tick == initial_tick
    with pytest.raises(ValueError, match="Illegal"):
        apply_action(battle, army, ACTION_COUNT)
    _, reward, terminated, truncated, info = env.step(0)
    assert info["action_version"] == 2 and info["invalid_actions"] == 0
    assert isinstance(reward, float) and not truncated
    env.close()


def test_v2_training_checkpoint_and_development_evaluation(tmp_path):
    result = train(output=tmp_path / "v2", seed=17, steps=128, action_version=2,
                   checkpoint_steps=64, max_steps=128, max_minutes=2, max_disk_mb=30)
    assert result["action_version"] == 2
    assert result["parameters_changed"] and result["reload_prediction_matches"]
    report = evaluate(tmp_path / "v2" / "train_final.zip", seeds=range(1), action_version=2)
    assert report["action_version"] == 2 and report["summary"]["battles"] == 8
    assert report["summary"]["invalid_actions"] == 0
    with pytest.raises(ValueError, match="incompatible"):
        evaluate(tmp_path / "v2" / "train_final.zip", seeds=range(1), action_version=1)


def test_v2_seeded_transition_repeats_exactly():
    left = CommandEnv(agent_army="Red", map_name="ridge_forest", action_version=2)
    right = CommandEnv(agent_army="Red", map_name="ridge_forest", action_version=2)
    for env in (left, right):
        env.reset(seed=101)
    for action in (0, 1 + 4, 1 + 15 * UNIT_CHOICES + 1):
        l_obs, l_reward, l_done, _, l_info = left.step(action)
        r_obs, r_reward, r_done, _, r_info = right.step(action)
        np.testing.assert_array_equal(l_obs, r_obs)
        assert (l_reward, l_done, l_info["tick"], l_info["winner"]) == (
            r_reward, r_done, r_info["tick"], r_info["winner"])
        if l_done:
            break
    left.close()
    right.close()


def test_explicit_simulator_seed_for_non_ppo_optimizer():
    env = CommandEnv()
    _, info = env.reset(options={"simulator_seed": 100_123})
    assert info["simulator_seed"] == 100_123
    with pytest.raises(ValueError, match="simulator seed"):
        env.reset(options={"simulator_seed": -1})
    env.close()
