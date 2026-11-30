import copy
import json

import pytest

from echelon.command_recording import verify
from echelon.command_research.arena import AgentInfo, CandidateAgent, ScriptedAgent, run_battle


def test_two_scripted_generals_produce_deterministic_v5_replay():
    def match():
        return run_battle(ScriptedAgent("balanced"), ScriptedAgent("defensive"),
                          seed=13, map_name="ridge_forest")
    first, second = match(), match()
    assert first["final"] == second["final"]
    assert first["commands"] == second["commands"]
    assert first["decision_counts"]["Blue"] > 0
    assert first["decision_counts"]["Red"] > 0
    assert verify(json.loads(json.dumps(first)))
    reordered = copy.deepcopy(first)
    reordered["commands"][0]["sequence"] = 4
    with pytest.raises(ValueError, match="command order"):
        verify(reordered)
    missing = copy.deepcopy(first)
    missing["commands"].pop(0)
    with pytest.raises(ValueError):
        verify(missing)


def test_candidate_mirror_match_and_tamper_detection():
    info = AgentInfo("noop", "test")
    blue = CandidateAgent(info, lambda observation, mask, view: 0)
    red = CandidateAgent(info, lambda observation, mask, view: 0)
    record = run_battle(blue, red, seed=4)
    assert record["agents"]["Blue"]["identifier"] == record["agents"]["Red"]["identifier"]
    assert verify(record)
    damaged = copy.deepcopy(record)
    damaged["final"]["winner"] = "Blue"
    with pytest.raises(ValueError, match="diverged"):
        verify(damaged)
    incomplete = copy.deepcopy(record)
    incomplete["final"]["finished"] = False
    with pytest.raises(ValueError, match="Incomplete"):
        verify(incomplete)
    with pytest.raises(ValueError, match="object"):
        verify([])


def test_arena_rejects_incompatible_agent():
    incompatible = CandidateAgent(AgentInfo("wrong", "test", observation_version=2),
                                  lambda observation, mask, view: 0)
    with pytest.raises(ValueError, match="Incompatible"):
        run_battle(incompatible, ScriptedAgent())


def test_simultaneous_candidate_choice_sees_same_pre_command_state():
    seen = []
    info = AgentInfo("choice-order-test", "test")
    def blue_policy(observation, mask, view):
        return 2  # B1 DEFEND
    def red_policy(observation, mask, view):
        seen.append(view.battle.units["B1"].order)
        return 0
    record = run_battle(CandidateAgent(info, blue_policy), CandidateAgent(info, red_policy),
                        seed=7, simultaneous_candidates=True)
    assert seen[0] == "HOLD"
    assert record["decision_order"] == "simultaneous_choice_blue_then_red_apply"
    assert verify(record)
    assert all(sum(command["army"] == army and command["tick"] == tick for command in record["commands"]) <= 1
               for army in ("Blue", "Red") for tick in range(0, record["final"]["tick"], 30))
    with pytest.raises(ValueError, match="candidate agents"):
        run_battle(CandidateAgent(info, blue_policy), ScriptedAgent(), simultaneous_candidates=True)
