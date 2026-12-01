"""Experimental 4v4-to-8v8 transfer on explicit disjoint simulator seeds."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from random import Random
from time import perf_counter

import numpy as np
from sb3_contrib import MaskablePPO

from echelon.command_drafting import AI_PRESETS, PRESETS, validate
from .env import CommandEnv
from .scenario_plan import load_manifest


SIZE_TRANSFER_SEED_START = 300_000
PERSONALITIES = ("balanced", "aggressive", "defensive")


def cases(*, size: str, count: int):
    if size not in ("skirmish", "field") or not 1 <= count <= 20:
        raise ValueError("Transfer evaluation requires 1–20 4v4 or 8v8 seeds")
    manifest = load_manifest()
    reserved = manifest["reserved_final"]
    training = manifest["training"]
    development = set(manifest["development"]["simulator_seeds"])
    rosters = (validate(PRESETS[size], size),
               validate(AI_PRESETS["aggressive"][size], size))
    for offset in range(count):
        seed = SIZE_TRANSFER_SEED_START + offset
        if (training["simulator_seed_start"] <= seed < training["simulator_seed_stop"] or
                reserved["simulator_seed_start"] <= seed < reserved["simulator_seed_stop"] or
                seed in development):
            raise ValueError("Transfer seed overlaps an existing scenario pool")
        for map_name in ("open_field", "ridge_forest"):
            for roster_index, roster in enumerate(rosters):
                for army in ("Blue", "Red"):
                    yield {"simulator_seed": seed, "map": map_name, "roster": roster,
                           "enemy_roster": roster, "army": army, "roster_index": roster_index}


def evaluate(checkpoint: Path, *, size="field", count=5, opponent="balanced"):
    if opponent not in PERSONALITIES:
        raise ValueError("Unknown scripted transfer opponent")
    checkpoint = Path(checkpoint)
    digest = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    model = MaskablePPO.load(checkpoint, device="cpu")
    if model.action_space.n != CommandEnv().action_space.n:
        raise ValueError("Transfer study requires a Command action-v1 checkpoint")
    rows = []
    started = perf_counter()
    for case in cases(size=size, count=count):
        env = CommandEnv(size=size, map_name=case["map"], roster=case["roster"],
                         enemy_roster=case["enemy_roster"], agent_army=case["army"],
                         opponent=opponent)
        observation, info = env.reset(options={"simulator_seed": case["simulator_seed"]})
        if info["simulator_seed"] != case["simulator_seed"]:
            raise RuntimeError("Simulator seed assignment changed")
        while True:
            mask = env.action_masks()
            action, _ = model.predict(observation, action_masks=mask, deterministic=True)
            if not mask[int(action)]:
                raise RuntimeError("Transfer policy selected an illegal action")
            observation, reward, done, truncated, info = env.step(int(action))
            if not np.isfinite(observation).all() or not np.isfinite(reward):
                raise RuntimeError("Non-finite transfer observation or reward")
            if done or truncated:
                break
        rows.append({"simulator_seed": case["simulator_seed"], "map": case["map"],
                     "roster_index": case["roster_index"], "roster": list(case["roster"]),
                     "army": case["army"], "winner": info["winner"],
                     "reason": info["reason"], "score": 0.5 if info["winner"] is None else
                     1.0 if info["winner"] == case["army"] else 0.0,
                     "decisions": info["decisions"], "ticks": info["tick"],
                     "invalid_actions": info["invalid_actions"]})
        env.close()
    seed_scores = [sum(row["score"] for row in rows if row["simulator_seed"] == seed) / 8
                   for seed in range(SIZE_TRANSFER_SEED_START, SIZE_TRANSFER_SEED_START + count)]
    rng = Random(f"size-transfer-v1:{digest}:{size}:{opponent}:{count}")
    samples = sorted(sum(rng.choices(seed_scores, k=count)) / count for _ in range(2000))
    return {"schema_version": 1, "scenario_pool": "experimental-size-transfer-v1",
            "reserved_final_test_opened": False, "checkpoint_sha256": digest,
            "training_size": "skirmish", "evaluation_size": size,
            "compatibility_status": "experimental transfer; not validated for live play" if size == "field" else
                                    "matched 4v4 control on transfer seeds",
            "opponent": opponent, "simulator_seeds": list(range(SIZE_TRANSFER_SEED_START,
                                                                  SIZE_TRANSFER_SEED_START + count)),
            "summary": {"battles": len(rows), "score": sum(row["score"] for row in rows) / len(rows),
                        "score_ci95_seed_bootstrap": [samples[49], samples[1949]],
                        "invalid_actions": sum(row["invalid_actions"] for row in rows),
                        "decisions": sum(row["decisions"] for row in rows),
                        "wall_seconds": perf_counter() - started},
            "battles": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--size", choices=("skirmish", "field"), default="field")
    parser.add_argument("--seeds", type=int, default=5)
    parser.add_argument("--opponent", choices=PERSONALITIES, default="balanced")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = evaluate(args.checkpoint, size=args.size, count=args.seeds, opponent=args.opponent)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))


if __name__ == "__main__":
    main()
