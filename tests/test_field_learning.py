"""Cross-language regression for Gymnasium resets and masked actions."""

import numpy as np

from echelon.field_learning.environment import FieldEnvironment


def test_seeded_reset_and_masked_action():
    plan = {
        "scenario": {"size": 4, "map": "crossroads", "mode": "classic", "cadence": 10,
                     "roster": "Vanguard", "opponentRoster": "Bulwark"},
        "seedRange": [3000, 3100],
        "opponents": ["balanced", "aggressive"],
    }
    env = FieldEnvironment(plan)
    try:
        observation, info = env.reset(seed=38)
        mask = env.action_masks()
        action = int(np.flatnonzero(mask)[1])
        next_observation, reward, terminated, truncated, _ = env.step(action)
        repeated, repeated_info = env.reset(seed=38)
        np.testing.assert_array_equal(observation, repeated)
        np.testing.assert_array_equal(mask, env.action_masks())
        assert info == repeated_info
        repeated_next, repeated_reward, *_ = env.step(action)
        np.testing.assert_array_equal(next_observation, repeated_next)
        assert reward == repeated_reward
        assert not terminated and not truncated
    finally:
        env.close()


def test_candidate_observation_ablation_preserves_mask():
    scenario = {
        "seed": 71001, "size": 4, "map": "crossroads", "mode": "classic", "cadence": 10,
        "side": "red", "roster": "Vanguard", "opponentRoster": "Vanguard", "opponent": "balanced",
    }
    full = FieldEnvironment({}, candidates=True)
    core = FieldEnvironment({}, candidates=True, core_features=True)
    try:
        a, _ = full.reset(options={"scenario": scenario})
        b, _ = core.reset(options={"scenario": scenario})
        np.testing.assert_array_equal(a[:370], b[:370])
        np.testing.assert_array_equal(full.action_masks(), core.action_masks())
        assert full.heuristic == core.heuristic and full.action_masks()[full.heuristic]
        assert np.any(a[370:] != 0) and np.all(b[370:] == 0)
    finally:
        core.close()
        full.close()
