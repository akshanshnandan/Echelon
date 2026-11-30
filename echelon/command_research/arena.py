"""Deterministic two-general Command v4 battles and model-free v5 recordings."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

from echelon.command_drafting import PRESETS
from echelon.command_engine_v4 import CommandBattle, MAPS
from echelon.command_general_v4 import CommandGeneral
from .env import CommandEnv
from .evolution import select_action as evolved_action
from .encoding import apply_action


@dataclass(frozen=True)
class AgentInfo:
    identifier: str
    algorithm: str
    ruleset_version: int = 4
    observation_version: int = 1
    action_version: int = 1
    supported_sizes: tuple[str, ...] = ("skirmish",)
    deterministic: bool = True
    limitations: tuple[str, ...] = ()


class CandidateAgent:
    """One masked high-level command per decision, using a policy callback."""

    def __init__(self, info: AgentInfo, policy):
        self.info, self.policy = info, policy
        self.view = CommandEnv()

    def reset(self, battle, army):
        self.view.battle = battle
        self.view.current_army = army

    def choose(self, battle, army):
        self.view.battle = battle
        self.view.current_army = army
        observation = self.view._observation()
        mask = self.view.action_masks()
        action = int(self.policy(observation, mask, self.view))
        if not 0 <= action < len(mask) or not mask[action]:
            raise ValueError(f"{self.info.identifier} chose an illegal action")
        return action

    def apply(self, battle, army, action):
        apply_action(battle, army, action)

    def act(self, battle, army):
        self.apply(battle, army, self.choose(battle, army))


class ScriptedAgent:
    def __init__(self, preference="balanced"):
        self.info = AgentInfo(f"command-general-{preference}", "scripted",
                              supported_sizes=("skirmish", "field", "grand"),
                              limitations=("May issue multiple commands per opportunity",))
        self.preference = preference

    def reset(self, battle, army):
        self.general = CommandGeneral(army, self.preference, interval=self.interval)

    def act(self, battle, army):
        self.general.decide(battle)


def evolutionary_agent(weights, identifier="command-cem-seed0-gen5"):
    return CandidateAgent(AgentInfo(identifier, "CEM"),
                          lambda observation, mask, view: evolved_action(view, weights))


def ppo_agent(checkpoint: Path, identifier: str):
    """Load only a trusted local training artifact; never from public input."""
    from sb3_contrib import MaskablePPO
    model = MaskablePPO.load(checkpoint, device="cpu")
    return CandidateAgent(AgentInfo(identifier, "MaskablePPO",
                                    limitations=("Trusted local PyTorch checkpoint required",)),
                          lambda observation, mask, view: model.predict(
                              observation, action_masks=mask, deterministic=True)[0])


def run_battle(blue, red, *, seed=42, map_name="open_field", size="skirmish",
               blue_roster=None, red_roster=None, decision_ticks=30,
               simultaneous_candidates=False):
    if map_name not in MAPS or size not in PRESETS or not 1 <= decision_ticks <= 100:
        raise ValueError("Invalid Arena scenario")
    for agent in (blue, red):
        if agent.info.ruleset_version != 4 or agent.info.observation_version != 1 or agent.info.action_version != 1 or size not in agent.info.supported_sizes:
            raise ValueError(f"Incompatible Arena agent: {agent.info.identifier}")
    if simultaneous_candidates and not all(isinstance(agent, CandidateAgent) for agent in (blue, red)):
        raise ValueError("Simultaneous candidate decisions require candidate agents on both sides")
    blue_roster = tuple(blue_roster or PRESETS[size])
    red_roster = tuple(red_roster or PRESETS[size])
    battle = CommandBattle(seed, map_name, blue_roster, size=size,
                           enemy_roster=red_roster, human_army="Blue")
    initial = battle.snapshot()
    commands, checkpoints = [], []
    counts = {"Blue": 0, "Red": 0}
    latencies = {"Blue": [], "Red": []}
    for army, agent in (("Blue", blue), ("Red", red)):
        if isinstance(agent, ScriptedAgent):
            agent.interval = decision_ticks
        agent.reset(battle, army)
    original_command = battle.command

    def capture(army, ids, kind, target=None, waypoints=None):
        original_command(army, ids, kind, target, waypoints)
        commands.append({"tick": battle.tick, "sequence": len(commands),
                         "army": army, "ids": list(ids), "kind": kind,
                         "target": target, "waypoints": waypoints or []})

    battle.command = capture
    while not battle.finished:
        if battle.tick % decision_ticks == 0:
            if simultaneous_candidates:
                choices = {}
                for army, agent in (("Blue", blue), ("Red", red)):
                    started = perf_counter()
                    choices[army] = agent.choose(battle, army)
                    latencies[army].append((perf_counter() - started) * 1000)
                    counts[army] += 1
                blue.apply(battle, "Blue", choices["Blue"])
                red.apply(battle, "Red", choices["Red"])
            else:
                for army, agent in (("Blue", blue), ("Red", red)):
                    started = perf_counter()
                    agent.act(battle, army)
                    latencies[army].append((perf_counter() - started) * 1000)
                    counts[army] += 1
        battle.step()
        if battle.tick % 20 == 0:
            state = battle.snapshot()
            state.pop("events")
            checkpoints.append({"tick": battle.tick, "state": state})
    record = {"version": 5, "ruleset": "Command", "seed": seed,
              "map": map_name, "size": size, "roster": blue_roster,
              "enemy_roster": red_roster, "budget": battle.budget,
              "manpower": battle.manpower, "morale_rules": battle.morale_rules,
              "agents": {army: agent.info.__dict__ for army, agent in (("Blue", blue), ("Red", red))},
              "decision_ticks": decision_ticks, "decision_counts": counts,
              "decision_order": "simultaneous_choice_blue_then_red_apply" if simultaneous_candidates else "blue_then_red",
              "inference_ms_mean": {army: sum(values) / len(values) for army, values in latencies.items()},
              "initial": initial, "commands": commands, "events": battle.events,
              "checkpoints": checkpoints, "final": battle.snapshot()}
    return record
