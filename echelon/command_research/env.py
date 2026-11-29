"""Gymnasium interface for Command v4; no clock, renderer, or service calls.

Observation v1 has 15 friendly and 15 enemy slots with 28 features each,
followed by nine global features. Action v1 has a no-op plus 18 candidates
for each friendly slot: HOLD, DEFEND objective, RETREAT, and ATTACK each of
15 enemy slots. Invalid actions do not advance the simulation.
"""
from __future__ import annotations

from math import pi, sin, cos

import gymnasium as gym
import numpy as np

from echelon.command_drafting import SIZES, ai_draft
from echelon.command_engine_v4 import CommandBattle, MAPS, STATS, distance
from echelon.command_general_v4 import CommandGeneral

OBSERVATION_VERSION = 1
ACTION_VERSION = 1
MAX_UNITS = 15
ENTITY_FEATURES = 28
GLOBAL_FEATURES = 9
ACTION_BLOCK = 3 + MAX_UNITS
ACTION_COUNT = 1 + MAX_UNITS * ACTION_BLOCK
ORDERS = ("HOLD", "MOVE", "ATTACK", "DEFEND", "RETREAT", "STOP")
KINDS = ("infantry", "cavalry", "artillery")


class CommandEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, *, size="skirmish", map_name="open_field", roster=None,
                 enemy_roster=None, agent_army="Blue", opponent="balanced",
                 decision_ticks=30, budget=None, manpower=None, morale_rules=None):
        if size not in SIZES or map_name not in MAPS or agent_army not in ("Blue", "Red"):
            raise ValueError("Invalid Command scenario")
        if not isinstance(decision_ticks, int) or not 1 <= decision_ticks <= 100:
            raise ValueError("decision_ticks must be from 1 to 100")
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
        self.action_space = gym.spaces.Discrete(ACTION_COUNT)
        self.observation_space = gym.spaces.Box(0, 1, shape=(MAX_UNITS * ENTITY_FEATURES * 2 + GLOBAL_FEATURES,), dtype=np.float32)
        self.battle: CommandBattle | None = None
        self.general = None
        self.decisions = 0
        self.invalid_actions = 0

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        options = options or {}
        army = options.get("agent_army", self.agent_army)
        map_name = options.get("map_name", self.map_name)
        roster = options.get("roster", self.roster)
        enemy_roster = options.get("enemy_roster", self.enemy_roster)
        if army not in ("Blue", "Red") or map_name not in MAPS:
            raise ValueError("Invalid reset scenario")
        battle_seed = int(self.np_random.integers(0, 2**32))
        selected_opponent = (self.opponent[int(self.np_random.integers(len(self.opponent)))]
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
        self.decisions = self.invalid_actions = 0
        return self._observation(), self._info()

    def _units(self, army):
        return [u for u in self.battle.units.values() if u.army == army]

    def _observation(self):
        battle = self.battle
        own = self._units(self.current_army)
        other = self._units("Red" if self.current_army == "Blue" else "Blue")
        flip = self.current_army == "Red"
        values = []
        for side in (own, other):
            for slot, unit in enumerate(side[:MAX_UNITS]):
                x = 1 - unit.x / battle.width if flip else unit.x / battle.width
                heading = pi - unit.heading if flip else unit.heading
                destination = unit.destination
                friends = self._units(unit.army)
                enemies = other if side is own else own
                values.extend([
                    1.0, slot / (MAX_UNITS - 1),
                    *(float(unit.kind == kind) for kind in KINDS),
                    *(float(battle.terrain(unit.x, unit.y) == terrain) for terrain in ("open", "ridge", "forest")),
                    x, unit.y / battle.height,
                    (sin(heading) + 1) / 2, (cos(heading) + 1) / 2,
                    unit.health / STATS[unit.kind][0], unit.morale / 100,
                    float(unit.routing), float(unit.rallies > 0),
                    *(float(unit.order == order) for order in ORDERS),
                    (1 - destination[0] / battle.width if flip else destination[0] / battle.width) if destination else 0,
                    destination[1] / battle.height if destination else 0,
                    unit.ammo / 12 if unit.kind == "artillery" else 0,
                    min(1, unit.setup / 1.5) if unit.kind == "artillery" else 0,
                    min(1, sum(v.effective and v.id != unit.id and distance((v.x, v.y), (unit.x, unit.y)) <= 180 for v in friends) / MAX_UNITS),
                    min(1, sum(v.effective and distance((v.x, v.y), (unit.x, unit.y)) <= 180 for v in enemies) / MAX_UNITS),
                ])
            values.extend([0.0] * (MAX_UNITS - len(side)) * ENTITY_FEATURES)
        center = (battle.width / 2, battle.height / 2)
        own_center = any(u.effective and distance((u.x, u.y), center) <= 105 for u in own)
        enemy_center = any(u.effective and distance((u.x, u.y), center) <= 105 for u in other)
        values.extend([float(battle.map_name == name) for name in MAPS])
        values.extend([battle.hold[self.current_army] / 35,
                       battle.hold["Red" if self.current_army == "Blue" else "Blue"] / 35,
                       battle.tick / 1800, float(flip),
                       float(own_center and not enemy_center),
                       float(enemy_center and not own_center),
                       float(own_center and enemy_center)])
        return np.clip(np.asarray(values, dtype=np.float32), 0, 1)

    def action_masks(self):
        mask = np.zeros(ACTION_COUNT, dtype=bool)
        if self.battle is None or self.battle.finished:
            return mask
        mask[0] = True
        own = self._units(self.current_army)
        enemies = self._units("Red" if self.current_army == "Blue" else "Blue")
        for i, unit in enumerate(own):
            if not unit.effective:
                continue
            base = 1 + i * ACTION_BLOCK
            mask[base:base + 3] = True
            for j, enemy in enumerate(enemies):
                mask[base + 3 + j] = enemy.effective
        return mask

    def step(self, action):
        if self.battle is None:
            raise RuntimeError("Call reset before step")
        if self.battle.finished:
            raise RuntimeError("Episode has terminated")
        if not isinstance(action, (int, np.integer)) or not 0 <= action < ACTION_COUNT or not self.action_masks()[action]:
            self.invalid_actions += 1
            return self._observation(), 0.0, False, False, {**self._info(), "invalid_action": True}
        if action:
            index, choice = divmod(int(action) - 1, ACTION_BLOCK)
            unit = self._units(self.current_army)[index]
            if choice == 0:
                kind, target = "HOLD", None
            elif choice == 1:
                kind, target = "DEFEND", (self.battle.width / 2, self.battle.height / 2)
            elif choice == 2:
                kind, target = "RETREAT", None
            else:
                kind = "ATTACK"
                target = self._units("Red" if self.current_army == "Blue" else "Blue")[choice - 3].id
            self.battle.command(self.current_army, [unit.id], kind, target)
        for _ in range(self.decision_ticks):
            self.general.decide(self.battle)
            self.battle.step()
            if self.battle.finished:
                break
        self.decisions += 1
        winner = self.battle.winner
        reward = 0.0 if not self.battle.finished or winner is None else (1.0 if winner == self.current_army else -1.0)
        return self._observation(), reward, self.battle.finished, False, self._info()

    def _info(self):
        return {"ruleset_version": 4, "observation_version": OBSERVATION_VERSION,
                "action_version": ACTION_VERSION, "army": getattr(self, "current_army", self.agent_army),
                "opponent": getattr(self, "current_opponent", None),
                "tick": self.battle.tick, "winner": self.battle.winner,
                "reason": self.battle.reason, "decisions": self.decisions,
                "invalid_actions": self.invalid_actions}
