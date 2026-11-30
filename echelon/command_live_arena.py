"""Bounded, server-authoritative two-agent Command sessions without training dependencies."""
from __future__ import annotations

import threading

from .command_drafting import PRESETS, validate
from .command_engine_v4 import CommandBattle, MAPS
from .command_general_v4 import CommandGeneral


SCRIPTED = ("balanced", "aggressive", "defensive")


class LiveArena:
    def __init__(self, blue, red, *, seed=42, map_name="open_field", size="skirmish",
                 blue_roster=None, red_roster=None):
        from .command_research.onnx_general import TRUSTED_MODELS, OnnxGeneral, available

        if map_name not in MAPS or size not in PRESETS:
            raise ValueError("Invalid Arena battlefield or size")
        if blue not in SCRIPTED + tuple(TRUSTED_MODELS) or red not in SCRIPTED + tuple(TRUSTED_MODELS):
            raise ValueError("Unknown Arena agent")
        self.trained_opponent = blue in TRUSTED_MODELS or red in TRUSTED_MODELS
        self.arena_session = True
        if self.trained_opponent and size != "skirmish":
            raise ValueError("Trained Arena agents support skirmishes only")
        for code in (blue, red):
            if code in TRUSTED_MODELS and not available(code):
                raise ValueError(f"Trained Arena agent is unavailable: {code}")
        blue_roster = validate(tuple(blue_roster or PRESETS[size]), size)
        red_roster = validate(tuple(red_roster or PRESETS[size]), size)
        self.battle = CommandBattle(seed, map_name, blue_roster, size=size,
                                    enemy_roster=red_roster, human_army="Blue")
        self.agents = {
            army: (OnnxGeneral(army, code) if code in TRUSTED_MODELS else
                   CommandGeneral(army, code, interval=30))
            for army, code in (("Blue", blue), ("Red", red))
        }
        self.agent_codes = {"Blue": blue, "Red": red}
        self.decision_counts = {"Blue": 0, "Red": 0}
        self.commands = []
        self.checkpoints = []
        self._recording = None
        self.initial = self.battle.snapshot()
        self.lock = threading.RLock()
        original_command = self.battle.command

        def capture(army, ids, kind, target=None, waypoints=None):
            original_command(army, ids, kind, target, waypoints)
            self.commands.append({"tick": self.battle.tick, "sequence": len(self.commands),
                                  "army": army, "ids": list(ids), "kind": kind,
                                  "target": target, "waypoints": list(waypoints or [])})

        self.battle.command = capture

    def advance(self, ticks=30):
        if not 1 <= ticks <= 60:
            raise ValueError("Arena advance must be 1–60 ticks")
        with self.lock:
            for _ in range(ticks):
                if self.battle.finished:
                    break
                if self.battle.tick % 30 == 0:
                    for army in ("Blue", "Red"):
                        self.agents[army].decide(self.battle)
                        self.decision_counts[army] += 1
                self.battle.step()
                if self.battle.tick % 20 == 0:
                    state = self.battle.snapshot()
                    state.pop("events")
                    self.checkpoints.append({"tick": self.battle.tick, "state": state})
            return self.state()

    def state(self):
        with self.lock:
            return {"ruleset": "Command", "mode": "live_arena", "agents": self.agent_codes,
                    "decision_ticks": 30, "decision_counts": dict(self.decision_counts),
                    "battle": self.battle.snapshot()}

    def recording(self):
        with self.lock:
            if not self.battle.finished:
                raise ValueError("Arena battle is still in progress")
            if self._recording is not None:
                return self._recording
            record = {"version": 5, "ruleset": "Command", "seed": self.battle.seed,
                      "map": self.battle.map_name, "size": self.battle.size,
                      "roster": self.battle.roster, "enemy_roster": self.battle.enemy_roster,
                      "budget": self.battle.budget, "manpower": self.battle.manpower,
                      "morale_rules": self.battle.morale_rules,
                      "agents": {army: {"identifier": (self.agents[army].identifier if code not in SCRIPTED else
                                                     f"command-general-{code}"),
                                         "algorithm": "MaskablePPO" if code not in SCRIPTED else "scripted"}
                                 for army, code in self.agent_codes.items()},
                      "decision_ticks": 30, "decision_counts": dict(self.decision_counts),
                      "decision_order": "blue_then_red", "initial": self.initial,
                      "commands": list(self.commands), "events": list(self.battle.events),
                      "checkpoints": list(self.checkpoints), "final": self.battle.snapshot()}
            from .command_recording import verify
            verify(record)
            self._recording = record
            return self._recording
