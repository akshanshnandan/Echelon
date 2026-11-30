"""Evaluate a trusted local Command MaskablePPO checkpoint on development scenarios."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from time import perf_counter

import numpy as np
from sb3_contrib import MaskablePPO

from .baselines import ROSTERS
from .env import CommandEnv


def evaluate(checkpoint: Path, *, seeds=range(20), opponent="balanced",
             scenario_pool="development-v1", action_version=1):
    if not checkpoint.is_file():
        raise FileNotFoundError(checkpoint)
    if opponent not in ("balanced", "aggressive", "defensive"):
        raise ValueError("Unknown evaluation opponent")
    model = MaskablePPO.load(checkpoint, device="cpu")
    if action_version not in (1, 2):
        raise ValueError("Unsupported Command action version")
    expected_actions = CommandEnv(action_version=action_version).action_space.n
    if model.action_space.n != expected_actions:
        raise ValueError("Checkpoint action encoding is incompatible with requested version")
    seeds = tuple(seeds)
    if not seeds or any(not isinstance(seed, int) or seed < 0 for seed in seeds):
        raise ValueError("Evaluation seeds must be nonempty, nonnegative integers")
    rows = []
    for seed in seeds:
        for map_name in ("open_field", "ridge_forest"):
            for roster in ROSTERS:
                for army in ("Blue", "Red"):
                    env = CommandEnv(map_name=map_name, roster=roster,
                                     enemy_roster=roster, agent_army=army, opponent=opponent,
                                     action_version=action_version)
                    observation, _ = env.reset(seed=seed)
                    inference_seconds = 0.0
                    decisions = 0
                    while True:
                        mask = env.action_masks()
                        started = perf_counter()
                        action, _ = model.predict(observation, action_masks=mask, deterministic=True)
                        inference_seconds += perf_counter() - started
                        if not mask[int(action)]:
                            raise RuntimeError("Model selected a masked action")
                        observation, reward, done, truncated, info = env.step(int(action))
                        if not np.isfinite(reward) or not np.isfinite(observation).all():
                            raise RuntimeError("Non-finite evaluation value")
                        decisions += 1
                        if done or truncated:
                            break
                    rows.append({"seed": seed, "map": map_name, "roster": list(roster),
                                 "army": army, "winner": info["winner"], "reason": info["reason"],
                                 "reward": reward, "decisions": decisions, "ticks": info["tick"],
                                 "invalid_actions": info["invalid_actions"],
                                 "inference_ms_per_decision": inference_seconds * 1000 / decisions})
                    env.close()
    wins = sum(row["reward"] == 1 for row in rows)
    draws = sum(row["reward"] == 0 for row in rows)
    summary = {"battles": len(rows), "wins": wins, "draws": draws,
               "losses": len(rows) - wins - draws,
               "score": (wins + draws / 2) / len(rows),
               "mean_reward": sum(row["reward"] for row in rows) / len(rows),
               "mean_decisions": sum(row["decisions"] for row in rows) / len(rows),
               "invalid_actions": sum(row["invalid_actions"] for row in rows),
               "mean_inference_ms": sum(row["inference_ms_per_decision"] for row in rows) / len(rows)}
    return {"schema_version": 1, "scenario_pool": scenario_pool,
            "checkpoint": str(checkpoint), "opponent": opponent,
            "action_version": action_version,
            "seeds": list(seeds), "summary": summary, "battles": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seeds", type=int, default=20)
    parser.add_argument("--opponent", choices=("balanced", "aggressive", "defensive"), default="balanced")
    parser.add_argument("--action-version", type=int, choices=(1, 2), default=1)
    args = parser.parse_args()
    if not 1 <= args.seeds <= 20:
        parser.error("Use 1–20 development seeds")
    result = evaluate(args.checkpoint, seeds=range(args.seeds), opponent=args.opponent,
                      action_version=args.action_version)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))


if __name__ == "__main__":
    main()
