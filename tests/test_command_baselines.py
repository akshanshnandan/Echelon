from random import Random

import pytest

from echelon.command_research.baselines import POLICIES, run_battle, select_action
from echelon.command_research.env import CommandEnv


@pytest.mark.parametrize("policy", POLICIES[:3])
def test_candidate_baselines_only_choose_legal_actions(policy):
    env = CommandEnv(agent_army="Red")
    env.reset(seed=11)
    rng = Random(2)
    for _ in range(8):
        action = select_action(env, policy, rng)
        assert env.action_masks()[action]
        _, _, done, _, _ = env.step(action)
        if done:
            break


def test_matched_baseline_outcome_reproducible():
    args = dict(seed=7, map_name="ridge_forest", army="Blue",
                roster=("infantry", "infantry", "cavalry", "artillery"))
    first = run_battle("candidate_heuristic", **args)
    second = run_battle("candidate_heuristic", **args)
    for key in ("winner", "reason", "ticks", "decisions", "invalid_actions", "friendly_commands"):
        assert first[key] == second[key]
