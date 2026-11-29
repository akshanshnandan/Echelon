"""Command research adapter contracts and deterministic transitions."""
import numpy as np
import pytest

from echelon.command_research.env import ACTION_BLOCK, ACTION_COUNT, CommandEnv


@pytest.mark.parametrize("army", ["Blue", "Red"])
@pytest.mark.parametrize("map_name", ["open_field", "ridge_forest"])
def test_reset_masks_and_determinism(army, map_name):
    a = CommandEnv(agent_army=army, map_name=map_name)
    b = CommandEnv(agent_army=army, map_name=map_name)
    obs_a, info = a.reset(seed=19)
    obs_b, _ = b.reset(seed=19)
    np.testing.assert_array_equal(obs_a, obs_b)
    assert a.observation_space.contains(obs_a)
    assert info["observation_version"] == info["action_version"] == 1
    assert len(a.action_masks()) == ACTION_COUNT
    assert a.action_masks()[0]
    assert not a.action_masks()[1 + 4 * ACTION_BLOCK]
    for action in [0, 2, 0, 1]:
        result_a = a.step(action)
        result_b = b.step(action)
        np.testing.assert_array_equal(result_a[0], result_b[0])
        assert result_a[1:] == result_b[1:]
        if result_a[2]:
            break
    assert a.battle.snapshot() == b.battle.snapshot()


def test_invalid_action_does_not_advance_and_episode_finishes():
    env = CommandEnv(decision_ticks=100)
    obs, _ = env.reset(seed=3)
    tick = env.battle.tick
    again, reward, done, truncated, info = env.step(ACTION_COUNT - 1)
    np.testing.assert_array_equal(obs, again)
    assert env.battle.tick == tick and reward == 0 and not done and not truncated
    assert info["invalid_action"] and info["invalid_actions"] == 1
    for _ in range(20):
        _, reward, done, truncated, info = env.step(0)
        if done:
            break
    assert done and not truncated and reward in (-1, 0, 1)
    assert env.battle.tick <= 1800
    assert not env.action_masks().any()
    with pytest.raises(RuntimeError, match="terminated"):
        env.step(0)


def test_independent_custom_rosters_and_resource_fallback():
    env = CommandEnv(roster=("cavalry", "artillery"), enemy_roster=("infantry", "infantry"))
    env.reset(seed=5)
    assert [u.kind for u in env._units("Blue")] == ["cavalry", "artillery"]
    assert [u.kind for u in env._units("Red")] == ["infantry", "infantry"]
    tight = CommandEnv(budget=4000, manpower=30)
    tight.reset(seed=5)
    assert len(tight._units("Blue")) == len(tight._units("Red")) == 2


def test_seeded_opponent_mixture_and_finite_rewards():
    a = CommandEnv(opponent=("balanced", "aggressive", "defensive"))
    b = CommandEnv(opponent=("balanced", "aggressive", "defensive"))
    for seed in range(6):
        a.reset(seed=seed)
        b.reset(seed=seed)
        assert a.current_opponent == b.current_opponent
        for _ in range(60):
            result_a = a.step(0)
            result_b = b.step(0)
            np.testing.assert_array_equal(result_a[0], result_b[0])
            assert np.isfinite(result_a[1])
            assert result_a[2:] == result_b[2:]
            if result_a[2]:
                break
        assert a.battle.finished
