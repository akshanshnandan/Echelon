"""Run the hash-frozen Command v4 reserved evaluation exactly once per scenario."""
from __future__ import annotations

import argparse
import gc
import json
import os
from pathlib import Path
from time import perf_counter

import numpy as np

from .arena import evolutionary_agent, ppo_agent
from .env import CommandEnv
from .scenario_plan import load_manifest
from .selfplay_v2 import digest, write_json
from .train import directory_mb, process_memory_mb


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_FREEZE = ROOT / "docs/command_final_freeze_v1.json"


def validate_freeze(path: Path, *, verify_artifacts=True):
    path = Path(path)
    plan = json.loads(path.read_text(encoding="utf-8"))
    manifest = load_manifest(ROOT / plan["scenario_manifest"])
    reserved = manifest["reserved_final"]
    if (plan.get("schema_version") != 1 or plan.get("selection_locked") is not True or
            plan.get("ruleset_version") != 4 or plan.get("observation_version") != 1 or
            plan.get("action_version") != 1 or plan.get("reward_version") != 1 or
            plan.get("scenario_pool") != reserved["name"] or
            plan.get("simulator_seed_start") != reserved["simulator_seed_start"] or
            plan.get("simulator_seed_count") != 20 or
            plan.get("maps") != reserved["maps"] or
            plan.get("friendly_rosters") != reserved["rosters"] or
            plan.get("enemy_rosters") != reserved["rosters"] or
            plan.get("armies") != reserved["armies"] or
            plan.get("scripted_opponents") != reserved["personalities"] or
            plan.get("decision_ticks") != 30 or len(plan.get("models", [])) != 9):
        raise ValueError("Unknown or modified final-test freeze")
    groups = {}
    for model in plan["models"]:
        groups.setdefault(model["group"], set()).add(model["training_seed"])
        if (model["kind"] not in ("ppo", "cem") or
                model["group"] not in ("fixed", "mixed", "cem") or
                (model["kind"] == "cem") != (model["group"] == "cem") or
                not isinstance(model["sha256"], str) or len(model["sha256"]) != 64):
            raise ValueError("Invalid frozen model metadata")
        artifact = (ROOT / model["artifact"]).resolve()
        if not artifact.is_relative_to(ROOT):
            raise ValueError("Frozen checkpoint path escapes repository")
        if verify_artifacts and digest(artifact) != model["sha256"]:
            raise ValueError(f"Frozen checkpoint hash differs: {model['id']}")
    if groups != {"fixed": {0, 1, 2}, "mixed": {0, 1, 2}, "cem": {0, 1, 2}}:
        raise ValueError("Frozen independent training runs differ")
    if len({model["id"] for model in plan["models"]}) != 9:
        raise ValueError("Frozen model IDs repeat")
    if len(scenarios(plan)) * len(plan["models"]) != plan["max_battles"]:
        raise ValueError("Frozen battle budget differs")
    return plan


def scenarios(plan):
    return [
        {"simulator_seed": seed, "map_name": map_name,
         "roster": list(roster), "enemy_roster": list(enemy_roster),
         "agent_army": army, "opponent": opponent}
        for seed in range(plan["simulator_seed_start"],
                          plan["simulator_seed_start"] + plan["simulator_seed_count"])
        for map_name in plan["maps"]
        for roster in plan["friendly_rosters"]
        for enemy_roster in plan["enemy_rosters"]
        for army in plan["armies"]
        for opponent in plan["scripted_opponents"]
    ]


def load_agent(model):
    artifact = ROOT / model["artifact"]
    if digest(artifact) != model["sha256"]:
        raise ValueError("Frozen checkpoint changed before inference")
    if model["kind"] == "ppo":
        return ppo_agent(artifact, model["id"])
    state = json.loads(artifact.read_text(encoding="utf-8"))
    if (state["seed"] != model["training_seed"] or state["completed_generations"] != 8 or
            state["algorithm"] != "CEM"):
        raise ValueError("Frozen CEM checkpoint provenance differs")
    return evolutionary_agent(state["best"]["weights"], model["id"])


def simulate(agent, scenario, *, decision_ticks=30):
    env = CommandEnv(map_name=scenario["map_name"], roster=scenario["roster"],
                     enemy_roster=scenario["enemy_roster"], agent_army=scenario["agent_army"],
                     opponent=scenario["opponent"], decision_ticks=decision_ticks)
    observation, _ = env.reset(seed=0, options={"simulator_seed": scenario["simulator_seed"]})
    agent.reset(env.battle, scenario["agent_army"])
    elapsed = 0.0
    decisions = 0
    while True:
        started = perf_counter()
        action = agent.choose(env.battle, scenario["agent_army"])
        elapsed += perf_counter() - started
        if not env.action_masks()[action]:
            raise RuntimeError("Frozen agent selected an illegal action")
        observation, reward, done, truncated, info = env.step(action)
        if not np.isfinite(reward) or not np.isfinite(observation).all():
            raise RuntimeError("Non-finite final-test transition")
        decisions += 1
        if done or truncated:
            break
    units = list(env.battle.units.values())
    row = {"winner": info["winner"], "reason": info["reason"], "score": (reward + 1) / 2,
           "ticks": info["tick"], "decisions": decisions,
           "invalid_actions": info["invalid_actions"],
           "inference_ms_per_decision": elapsed * 1000 / decisions,
           "final_routing_count": {army: sum(unit.routing and unit.health > 0 for unit in units if unit.army == army)
                                   for army in ("Blue", "Red")},
           "final_mean_morale": {army: sum(unit.morale for unit in units if unit.army == army) /
                                 sum(unit.army == army for unit in units)
                                 for army in ("Blue", "Red")},
           "final_objective_hold": dict(env.battle.hold)}
    env.close()
    return row


def run(*, freeze_path=DEFAULT_FREEZE, output_root: Path, max_minutes=60.0,
        max_memory_mb=4096.0, max_disk_mb=160.0):
    plan = validate_freeze(freeze_path)
    if (min(max_minutes, max_memory_mb, max_disk_mb) <= 0 or
            max_minutes > plan["max_wall_minutes"] or
            max_memory_mb > plan["max_memory_mb"] or
            max_disk_mb > plan["max_disk_mb"]):
        raise ValueError("Final-test resource limits exceed the freeze")
    output_root = Path(output_root)
    output_root.mkdir(parents=True, exist_ok=True)
    pin = output_root / "freeze_sha256.txt"
    freeze_sha = digest(Path(freeze_path))
    if pin.exists() and pin.read_text(encoding="ascii").strip() != freeze_sha:
        raise ValueError("Final-test freeze changed in existing output directory")
    if not pin.exists():
        if any(output_root.iterdir()):
            raise ValueError("Final-test output exists without a freeze pin")
        pin.write_text(freeze_sha + "\n", encoding="ascii")
    scenarios_list = scenarios(plan)
    started = perf_counter()
    prior_progress_path = output_root / "progress.json"
    prior_progress = json.loads(prior_progress_path.read_text(encoding="utf-8")) if prior_progress_path.exists() else {}
    if prior_progress and prior_progress.get("freeze_sha256") != freeze_sha:
        raise ValueError("Final-test progress freeze pin differs")
    prior_wall_seconds = prior_progress.get("wall_seconds", 0.0)
    wrote_battle = False
    progress = {"schema_version": 1, "freeze_sha256": freeze_sha,
                "scenario_pool": plan["scenario_pool"], "models": []}
    for model in plan["models"]:
        log_path = output_root / f"{model['id']}.jsonl"
        existing = []
        if log_path.exists():
            existing = [json.loads(line) for line in log_path.read_text(encoding="utf-8").splitlines()]
            if len(existing) > len(scenarios_list):
                raise ValueError("Final-test ledger has extra scenarios")
            for index, row in enumerate(existing):
                if (row["index"] != index or row["model_id"] != model["id"] or
                        row["checkpoint_sha256"] != model["sha256"] or
                        row["scenario"] != scenarios_list[index]):
                    raise ValueError("Final-test continuation ledger differs from freeze")
        if len(existing) == len(scenarios_list):
            progress["models"].append({"id": model["id"], "completed": len(existing)})
            continue
        agent = load_agent(model)
        for index in range(len(existing), len(scenarios_list)):
            reason = ("runtime_limit" if (perf_counter() - started) / 60 >= max_minutes else
                      "memory_limit" if process_memory_mb() >= max_memory_mb else
                      "disk_limit" if directory_mb(output_root) >= max_disk_mb else None)
            if reason:
                progress.update({"status": reason, "wall_seconds": prior_wall_seconds + perf_counter() - started})
                progress["models"].append({"id": model["id"], "completed": index})
                write_json(output_root / "progress.json", progress)
                return progress
            result = simulate(agent, scenarios_list[index], decision_ticks=plan["decision_ticks"])
            event = {"index": index, "model_id": model["id"],
                     "checkpoint_sha256": model["sha256"],
                     "scenario": scenarios_list[index], **result}
            with log_path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(event, separators=(",", ":")) + "\n")
                handle.flush()
                os.fsync(handle.fileno())
            wrote_battle = True
        progress["models"].append({"id": model["id"], "completed": len(scenarios_list)})
        progress["wall_seconds"] = prior_wall_seconds + perf_counter() - started
        write_json(output_root / "progress.json", progress)
        del agent
        gc.collect()
    if not wrote_battle and prior_progress.get("status") == "completed":
        return prior_progress
    progress.update({"status": "completed", "wall_seconds": prior_wall_seconds + perf_counter() - started})
    write_json(output_root / "progress.json", progress)
    return progress


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--freeze", dest="freeze_path", type=Path, default=DEFAULT_FREEZE)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--max-minutes", type=float, default=60)
    parser.add_argument("--max-memory-mb", type=float, default=4096)
    parser.add_argument("--max-disk-mb", type=float, default=160)
    print(json.dumps(run(**vars(parser.parse_args())), indent=2))


if __name__ == "__main__":
    main()
