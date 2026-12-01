"""Gymnasium interface for Command v4; no clock, renderer, or service calls.

Observation v1 has 15 friendly and 15 enemy slots with 28 features each,
followed by nine global features. Action v1 has a no-op plus 18 candidates
for each friendly slot: HOLD, DEFEND objective, RETREAT, and ATTACK each of
15 enemy slots. Invalid actions do not advance the simulation.
"""
from __future__ import annotations

import gymnasium as gym
import numpy as np

from echelon.command_drafting import SIZES, ai_draft
from echelon.command_engine_v4 import CommandBattle, MAPS, STATS
from echelon.command_general_v4 import CommandGeneral
from .encoding import (OBSERVATION_VERSION, ACTION_VERSION, MAX_UNITS, ENTITY_FEATURES,
                       GLOBAL_FEATURES, ACTION_BLOCK, ACTION_COUNT, ORDERS, KINDS,
                       units, observe, legal_mask, apply_action)
from . import candidate_v2


class CommandEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, *, size="skirmish", map_name="open_field", roster=None,
                 enemy_roster=None, agent_army="Blue", opponent="balanced",
                 decision_ticks=30, budget=None, manpower=None, morale_rules=None,
                 scenario_source=None, action_version=ACTION_VERSION, reward_version=1):
        if size not in SIZES or map_name not in MAPS or agent_army not in ("Blue", "Red"):
            raise ValueError("Invalid Command scenario")
        if not isinstance(decision_ticks, int) or not 1 <= decision_ticks <= 100:
            raise ValueError("decision_ticks must be from 1 to 100")
        if action_version not in (ACTION_VERSION, candidate_v2.ACTION_VERSION):
            raise ValueError("Unsupported Command action version")
        if reward_version not in (1, 2):
            raise ValueError("Unsupported Command reward version")
        personalities = ("balanced", "aggressive", "defensive")
        if isinstance(opponent, (tuple, list)):
            if not opponent or any(name not in personalities for name in opponent):
                raise ValueError("Unknown opponent personality")
        elif isinstance(opponent, str) and opponent not in personalities:
            raise ValueError("Unknown opponent personality")
        elif not isinstance(opponent, str) and not callable(getattr(opponent, "decide", None)):
            raise ValueError("Opponent must be a personality or a controller with decide(battle)")
        self.size, self.map_name = size, map_name
        self.roster, self.enemy_roster = roster, enemy_roster
        self.agent_army, self.opponent = agent_army, opponent
        self.decision_ticks = decision_ticks
        self.budget, self.manpower, self.morale_rules = budget, manpower, morale_rules
        self.scenario_source = scenario_source
        self.action_version = action_version
        self.reward_version = reward_version
        self.action_count = ACTION_COUNT if action_version == ACTION_VERSION else candidate_v2.ACTION_COUNT
        self.action_space = gym.spaces.Discrete(self.action_count)
        self.observation_space = gym.spaces.Box(0, 1, shape=(MAX_UNITS * ENTITY_FEATURES * 2 + GLOBAL_FEATURES,), dtype=np.float32)
        self.battle: CommandBattle | None = None
        self.general = None
        self.decisions = 0
        self.invalid_actions = 0

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        options = options or {}
        scenario = (self.scenario_source.next(environment_reset_seed=seed)
                    if self.scenario_source is not None else None)
        if scenario is not None:
            if options:
                raise ValueError("Explicit scenario source cannot be combined with reset options")
            options = scenario
        army = options.get("agent_army", self.agent_army)
        map_name = options.get("map_name", self.map_name)
        roster = options.get("roster", self.roster)
        enemy_roster = options.get("enemy_roster", self.enemy_roster)
        if army not in ("Blue", "Red") or map_name not in MAPS:
            raise ValueError("Invalid reset scenario")
        explicit_seed = options.get("simulator_seed")
        if explicit_seed is not None and (not isinstance(explicit_seed, int) or not 0 <= explicit_seed < 2**32):
            raise ValueError("Invalid explicit simulator seed")
        battle_seed = (scenario["simulator_seed"] if scenario is not None else
                       explicit_seed if explicit_seed is not None else
                       int(self.np_random.integers(0, 2**32)))
        selected_opponent = (scenario["opponent"] if scenario is not None else
                             self.opponent[int(self.np_random.integers(len(self.opponent)))]
                             if isinstance(self.opponent, (tuple, list)) else self.opponent)
        preference = selected_opponent if isinstance(selected_opponent, str) else "balanced"
        if roster is None and (self.budget is not None or self.manpower is not None):
            roster = ai_draft(self.size, "balanced", battle_seed, self.budget, self.manpower)
        self.battle = CommandBattle(battle_seed, map_name, roster, size=self.size,
                                    enemy_roster=enemy_roster, budget=self.budget,
                                    manpower=self.manpower, opponent=preference,
                                    human_army=army, morale_rules=self.morale_rules)
        self.current_army = army
        self.general = (CommandGeneral("Red" if army == "Blue" else "Blue", selected_opponent,
                                       interval=self.decision_ticks)
                        if isinstance(selected_opponent, str) else selected_opponent)
        if not isinstance(selected_opponent, str) and callable(getattr(self.general, "reset", None)):
            self.general.reset(self.battle)
        self.current_opponent = getattr(self.general, "identifier", preference)
        self.current_scenario = scenario
        self.decisions = self.invalid_actions = 0
        return self._observation(), self._info()

    def _units(self, army):
        return units(self.battle, army)

    def _observation(self):
        return observe(self.battle, self.current_army)

    def action_masks(self):
        return (legal_mask(self.battle, self.current_army) if self.action_version == ACTION_VERSION else
                candidate_v2.legal_mask(self.battle, self.current_army))

    def _potential(self):
        """Army-relative, bounded progress signal for optional potential shaping."""
        army = self.current_army
        enemy = "Red" if army == "Blue" else "Blue"
        objective = (self.battle.hold[army] - self.battle.hold[enemy]) / 35.0

        def mean_state(side):
            formations = [u for u in self.battle.units.values() if u.army == side]
            health = sum(max(0.0, u.health) / STATS[u.kind][0] for u in formations) / len(formations)
            morale = sum(max(0.0, u.morale) / 100.0 if u.health > 0 else 0.0
                         for u in formations) / len(formations)
            return health, morale

        friendly_health, friendly_morale = mean_state(army)
        enemy_health, enemy_morale = mean_state(enemy)
        return 0.5 * objective + 0.3 * (friendly_health - enemy_health) + 0.2 * (friendly_morale - enemy_morale)

    def step(self, action):
        if self.battle is None:
            raise RuntimeError("Call reset before step")
        if self.battle.finished:
            raise RuntimeError("Episode has terminated")
        if not isinstance(action, (int, np.integer)) or not 0 <= action < self.action_count or not self.action_masks()[action]:
            self.invalid_actions += 1
            return self._observation(), 0.0, False, False, {**self._info(), "invalid_action": True}
        old_potential = self._potential() if self.reward_version == 2 else 0.0
        if action:
            (apply_action if self.action_version == ACTION_VERSION else candidate_v2.apply_action)(
                self.battle, self.current_army, action)
        for _ in range(self.decision_ticks):
            self.general.decide(self.battle)
            self.battle.step()
            if self.battle.finished:
                break
        self.decisions += 1
        if self.battle.finished and self.scenario_source is not None:
            self.scenario_source.complete(winner=self.battle.winner, reason=self.battle.reason,
                                          decisions=self.decisions, invalid_actions=self.invalid_actions)
        winner = self.battle.winner
        reward = 0.0 if not self.battle.finished or winner is None else (1.0 if winner == self.current_army else -1.0)
        if self.reward_version == 2:
            # Potential-based shaping at the PPO decision discount; terminal
            # potential is zero, preserving the sparse outcome objective.
            next_potential = 0.0 if self.battle.finished else self._potential()
            reward += 0.2 * (0.99 * next_potential - old_potential)
        return self._observation(), reward, self.battle.finished, False, self._info()

    def _info(self):
        return {"ruleset_version": 4, "observation_version": OBSERVATION_VERSION,
                "action_version": self.action_version, "army": getattr(self, "current_army", self.agent_army),
                "reward_version": self.reward_version,
                "opponent": getattr(self, "current_opponent", None),
                "simulator_seed": self.battle.seed,
                "map": self.battle.map_name,
                "roster": list(self.battle.roster),
                "enemy_roster": list(self.battle.enemy_roster),
                "scenario_id": self.current_scenario["scenario_id"] if getattr(self, "current_scenario", None) else None,
                "experiment_id": self.scenario_source.config["experiment_id"] if self.scenario_source is not None else None,
                "tick": self.battle.tick, "winner": self.battle.winner,
                "reason": self.battle.reason, "decisions": self.decisions,
                "invalid_actions": self.invalid_actions}
