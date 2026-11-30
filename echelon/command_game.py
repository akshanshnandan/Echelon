"""Authoritative monotonic clock and Command session lifecycle."""
import hashlib
import json
import time

from .command_engine import CommandBattle, DT
from .command_general import CommandGeneral
from .command_engine_v4 import CommandBattle as CommandBattleV4
from .command_general_v4 import CommandGeneral as CommandGeneralV4
from .command_drafting import ai_draft


class CommandGame:
    def __init__(self, human_army="Blue", opponent="balanced", map_name="open_field", seed=42, roster=None, clock=None,
                 *, ruleset_version=3, size="skirmish", enemy_roster=None, budget=None, manpower=None, morale_rules=None):
        if ruleset_version not in (3, 4):
            raise ValueError("Unsupported Command ruleset version")
        from .command_research.onnx_general import TRUSTED_MODELS
        self.trained_opponent = opponent in TRUSTED_MODELS
        if self.trained_opponent:
            from .command_research.onnx_general import OnnxGeneral, available
            if ruleset_version != 4 or size != "skirmish" or budget is not None or manpower is not None or morale_rules is not None:
                raise ValueError("Trained Command opponent supports standard v4 skirmishes only")
            if not available(opponent):
                raise ValueError("Trained Command model is unavailable on this server")
            if roster is not None and len(roster) != 4:
                raise ValueError("Trained Command opponent requires four friendly formations")
            enemy_roster = ai_draft("skirmish", "balanced", seed)
        self.ruleset_version = ruleset_version
        self.battle = (CommandBattle(seed, map_name, roster) if ruleset_version == 3 else
                       CommandBattleV4(seed, map_name, roster, size=size, enemy_roster=enemy_roster,
                                       budget=budget, manpower=manpower, opponent="balanced" if self.trained_opponent else opponent, human_army=human_army,
                                       morale_rules=morale_rules))
        self.human_army, self.opponent = human_army, opponent
        general_type = CommandGeneral if ruleset_version == 3 else CommandGeneralV4
        self.general = (OnnxGeneral("Red" if human_army == "Blue" else "Blue", opponent) if self.trained_opponent else
                        general_type("Red" if human_army == "Blue" else "Blue", opponent))
        self.clock = clock or time.monotonic
        self.last_clock = self.clock()
        self.accumulator = 0.0
        self.paused = False
        self.speed = 1.0
        self.commands = []
        self.all_commands = []
        if self.trained_opponent:
            original_command = self.battle.command
            def record_command(army, ids, kind, target=None, waypoints=None):
                original_command(army, ids, kind, target, waypoints)
                self.all_commands.append({"tick": self.battle.tick, "sequence": len(self.all_commands),
                                          "army": army, "ids": list(ids), "kind": kind,
                                          "target": target, "waypoints": list(waypoints or [])})
            self.battle.command = record_command
        self.checkpoints = []
        self.initial = self.battle.snapshot()
        self._verified_result = None

    def advance(self):
        now = self.clock()
        elapsed = max(0, min(2.0, now - self.last_clock))
        self.last_clock = now
        if self.paused or self.battle.finished:
            return
        self.accumulator += elapsed * self.speed
        count = min(80, int((self.accumulator + 1e-9) / DT))
        self.accumulator -= count * DT
        for _ in range(count):
            self.general.decide(self.battle)
            self.battle.step()
            if self.battle.tick % 20 == 0:
                state = self.battle.snapshot()
                state.pop("events")  # Events are stored once in the replay, not in every checkpoint.
                self.checkpoints.append({"tick": self.battle.tick, "state": state})
            if self.battle.finished:
                break

    def order(self, ids, kind, target=None, waypoints=None):
        self.advance()
        self.battle.command(self.human_army, ids, kind, target, waypoints)
        self.commands.append({"tick": self.battle.tick, "ids": ids, "kind": kind,
                              "target": target, "waypoints": waypoints or []})

    def control(self, paused=None, speed=None):
        self.advance()
        if paused is not None:
            self.paused = paused
        if speed is not None:
            if speed not in (0.5, 1.0, 2.0, 4.0):
                raise ValueError("Speed must be 0.5, 1, 2, or 4")
            self.speed = speed
        self.last_clock = self.clock()

    def state(self):
        self.advance()
        return {"ruleset": "Command", "human_army": self.human_army,
                "opponent": self.opponent, "seed": self.battle.seed,
                "paused": self.paused, "speed": self.speed,
                "battle": self.battle.snapshot()}

    def recording(self):
        self.advance()
        if self.trained_opponent:
            return {"version": 5, "ruleset": "Command", "seed": self.battle.seed,
                    "map": self.battle.map_name, "size": self.battle.size,
                    "roster": self.battle.roster, "enemy_roster": self.battle.enemy_roster,
                    "human_army": self.human_army, "opponent": self.opponent,
                    "budget": self.battle.budget, "manpower": self.battle.manpower,
                    "morale_rules": self.battle.morale_rules,
                    "agents": {self.human_army: {"identifier": "human-local", "algorithm": "human"},
                               self.general.army: {"identifier": self.general.identifier, "algorithm": "PPO"}},
                    "decision_ticks": 30,
                    "initial": self.initial, "commands": self.all_commands,
                    "events": self.battle.events, "checkpoints": self.checkpoints,
                    "final": self.battle.snapshot()}
        record = {"version": self.ruleset_version, "ruleset": "Command", "seed": self.battle.seed,
                "map": self.battle.map_name, "roster": self.battle.roster,
                "human_army": self.human_army, "opponent": self.opponent,
                "initial": self.initial, "commands": self.commands,
                "events": self.battle.events, "checkpoints": self.checkpoints,
                "final": self.battle.snapshot()}
        if self.ruleset_version == 4:
            record.update({"size": self.battle.size, "enemy_roster": self.battle.enemy_roster,
                           "budget": self.battle.budget, "manpower": self.battle.manpower,
                           "morale_rules": self.battle.morale_rules})
        return record

    def verified_result(self):
        """Verify once per finished session; return a bounded shareable summary."""
        if not self.battle.finished or self.ruleset_version != 4:
            raise ValueError("Finish a Command v4 battle before sharing its result")
        if self._verified_result is not None:
            return self._verified_result
        from .command_recording import verify
        record = self.recording()
        verify(record)
        digest = hashlib.sha256(json.dumps(record, sort_keys=True, separators=(",", ":"),
                                           allow_nan=False).encode("utf-8")).hexdigest()
        final = record["final"]
        survivors = {army: sum(unit["effective"] for unit in final["units"].values()
                               if unit["army"] == army) for army in ("Blue", "Red")}
        self._verified_result = {
            "version": 1,
            "challenge": {"version": 1, "ruleset_version": 4, "map": record["map"],
                          "seed": record["seed"], "size": record["size"],
                          "human_army": record["human_army"], "roster": list(record["roster"]),
                          "opponent_model_id": (self.general.identifier if self.trained_opponent else
                                                f"command-general-{record['opponent']}")},
            "outcome": {"winner": final["winner"], "reason": final["reason"],
                        "tick": final["tick"], "time": final["time"],
                        "objective": final["objective"], "surviving": survivors,
                        "recording_sha256": digest},
        }
        return self._verified_result
