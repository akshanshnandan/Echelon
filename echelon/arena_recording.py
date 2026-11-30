"""Lightweight authoritative verification for independent Command v5 battles."""
import json

from .command_engine_v4 import CommandBattle


def _same(a, b):
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def verify(record):
    if not isinstance(record, dict):
        raise ValueError("Arena recording must be an object")
    if record.get("version") != 5 or record.get("ruleset") != "Command":
        raise ValueError("Not a Command v5 recording")
    try:
        battle = CommandBattle(record["seed"], record["map"], record["roster"],
                               size=record["size"], enemy_roster=record["enemy_roster"],
                               budget=record["budget"], manpower=record["manpower"],
                               morale_rules=record["morale_rules"], human_army=record.get("human_army", "Blue"))
        if not _same(battle.snapshot(), record["initial"]):
            raise ValueError("Initial state mismatch")
        commands, checkpoints = record["commands"], record["checkpoints"]
        final_tick = record["final"]["tick"]
        if not record["final"]["finished"] or not 0 < final_tick <= 1800:
            raise ValueError("Incomplete Arena recording")
        command_index = checkpoint_index = 0
        while battle.tick < final_tick:
            while command_index < len(commands) and commands[command_index]["tick"] == battle.tick:
                item = commands[command_index]
                if item["sequence"] != command_index or item["army"] not in ("Blue", "Red"):
                    raise ValueError("Malformed Arena command order")
                battle.command(item["army"], item["ids"], item["kind"], item["target"], item["waypoints"])
                command_index += 1
            battle.step()
            while checkpoint_index < len(checkpoints) and checkpoints[checkpoint_index]["tick"] == battle.tick:
                actual = battle.snapshot()
                actual.pop("events")
                if not _same(actual, checkpoints[checkpoint_index]["state"]):
                    raise ValueError("Arena checkpoint diverged")
                checkpoint_index += 1
            if battle.finished and battle.tick < final_tick:
                raise ValueError("Arena recording extends beyond battle end")
        if (command_index != len(commands) or checkpoint_index != len(checkpoints) or
                not _same(battle.snapshot(), record["final"]) or not _same(battle.events, record["events"])):
            raise ValueError("Arena recording diverged")
        return True
    except (KeyError, TypeError, IndexError) as error:
        raise ValueError("Malformed Arena recording") from error
