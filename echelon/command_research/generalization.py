"""Bounded held-out Command PPO evaluation; never opens the reserved final pool."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from statistics import mean

import numpy as np

from .evaluate import evaluate


POOL = "heldout-deployment-v1"
SEEDS = tuple(range(100, 110))
OPPONENTS = ("balanced", "aggressive", "defensive")


def score(rows):
    return mean((row["reward"] + 1) / 2 for row in rows)


def summarize(rows, *, bootstrap_seed=731, resamples=2000):
    """Resample independent training runs and deployment seeds as groups."""
    runs = sorted({row["run"] for row in rows})
    seeds = sorted({row["seed"] for row in rows})
    if not runs or not seeds:
        raise ValueError("No evaluation battles")
    grouped = {(run, seed): [row for row in rows if row["run"] == run and row["seed"] == seed]
               for run in runs for seed in seeds}
    if any(not values for values in grouped.values()):
        raise ValueError("Incomplete matched run/seed evaluation")
    rng = np.random.default_rng(bootstrap_seed)
    samples = []
    for _ in range(resamples):
        chosen_runs = rng.choice(runs, len(runs), replace=True)
        chosen_seeds = rng.choice(seeds, len(seeds), replace=True)
        samples.append(score([row for run in chosen_runs for seed in chosen_seeds
                              for row in grouped[(run, seed)]]))
    return {"battles": len(rows), "score": score(rows),
            "score_ci95": [float(np.quantile(samples, 0.025)),
                           float(np.quantile(samples, 0.975))],
            "invalid_actions": sum(row["invalid_actions"] for row in rows),
            "mean_decisions": mean(row["decisions"] for row in rows)}


def run(checkpoints: dict[str, Path], *, seeds=SEEDS, opponents=OPPONENTS):
    seeds = tuple(seeds)
    if not seeds or not set(seeds).issubset(SEEDS):
        raise ValueError("Only versioned held-out deployment seeds 100-109 are allowed")
    if not opponents or not set(opponents).issubset(OPPONENTS):
        raise ValueError("Unknown opponent personality")
    rows = []
    for run_id, checkpoint in checkpoints.items():
        for opponent in opponents:
            report = evaluate(checkpoint, seeds=seeds, opponent=opponent,
                              scenario_pool=POOL)
            rows.extend({**battle, "run": run_id, "opponent": opponent}
                        for battle in report["battles"])
    slices = {"overall": summarize(rows)}
    for field in ("run", "opponent", "map", "roster", "army"):
        values = {json.dumps(row[field], sort_keys=True) for row in rows}
        slices[field] = {key: summarize([row for row in rows if json.dumps(row[field], sort_keys=True) == key])
                         for key in sorted(values)}
    return {"schema_version": 1, "scenario_pool": POOL, "seeds": list(seeds),
            "models": {key: str(path) for key, path in checkpoints.items()},
            "opponents": list(opponents), "summary": slices, "battles": rows,
            "interpretation": "Development research on unseen deployment seeds; not reserved final testing."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", action="append", required=True,
                        help="Trusted local RUN_ID=PATH; repeat for independent runs")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed-count", type=int, default=10)
    args = parser.parse_args()
    if not 1 <= args.seed_count <= len(SEEDS):
        parser.error("Use 1-10 held-out seeds")
    checkpoints = {}
    for item in args.checkpoint:
        if "=" not in item:
            parser.error("Checkpoint must be RUN_ID=PATH")
        identifier, path = item.split("=", 1)
        if not identifier or identifier in checkpoints:
            parser.error("Checkpoint identifiers must be unique and nonempty")
        checkpoints[identifier] = Path(path)
    result = run(checkpoints, seeds=SEEDS[:args.seed_count])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result["summary"]["overall"], indent=2))


if __name__ == "__main__":
    main()
