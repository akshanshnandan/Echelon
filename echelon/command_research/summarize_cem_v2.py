"""Verify three independent explicit-scenario CEM runs and development scores."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from random import Random

from .evolution_v2 import PERSONALITIES
from .scenario_plan import DEFAULT_MANIFEST


def summarize(root: Path, seeds=(0, 1, 2)):
    runs = []
    by_personality = {name: [] for name in PERSONALITIES}
    manifest_sha = hashlib.sha256(DEFAULT_MANIFEST.read_bytes()).hexdigest()
    for seed in seeds:
        directory = root / f"command_cem_v2_seed{seed}"
        checkpoint = directory / "latest.json"
        state = json.loads(checkpoint.read_text(encoding="utf-8"))
        evaluation = json.loads((directory / "development_evaluation.json").read_text(encoding="utf-8"))
        if (state["schema_version"] != 2 or state["algorithm"] != "CEM" or
                state["seed"] != seed or state["manifest_sha256"] != manifest_sha or
                state["completed_generations"] < 1 or evaluation["schema_version"] != 2 or
                evaluation["scenario_pool"] != "development-v1" or
                evaluation["seeds"] != list(range(20))):
            raise ValueError("Incomplete or incompatible CEM experiment")
        for personality in PERSONALITIES:
            rows = [row for row in evaluation["battles"] if row["opponent"] == personality]
            if len(rows) != 160 or evaluation["summary"][personality]["battles"] != 160:
                raise ValueError("CEM development evaluation is incomplete")
            seed_scores = []
            for deployment_seed in evaluation["seeds"]:
                group = [row for row in rows if row["seed"] == deployment_seed]
                configurations = {(row["map"], tuple(row["roster"]), row["army"]) for row in group}
                if len(group) != 8 or len(configurations) != 8:
                    raise ValueError("CEM deployment seed lacks mirrored configurations")
                seed_scores.append(sum(1 if row["winner"] == row["army"] else
                                       0.5 if row["winner"] is None else 0 for row in group) / 8)
            if abs(sum(seed_scores) / 20 - evaluation["summary"][personality]["score"]) > 1e-12:
                raise ValueError("CEM development score differs from battle rows")
            by_personality[personality].append(seed_scores)
        runs.append({"seed": seed, "completed_generations": state["completed_generations"],
                     "population": state["population"], "seed_groups": state["seed_groups"],
                     "simulation_episodes": state["simulation_episodes"],
                     "decision_count": state["decision_count"],
                     "objective_evaluations": state["objective_evaluations"],
                     "work_simulation_episodes": state["work_simulation_episodes"],
                     "work_objective_evaluations": state["work_objective_evaluations"],
                     "wall_seconds": state["wall_seconds"],
                     "checkpoint_sha256": hashlib.sha256(checkpoint.read_bytes()).hexdigest(),
                     "best_weights": state["best"]["weights"],
                     "history": state["history"],
                     "development_scores": {name: evaluation["summary"][name]["score"] for name in PERSONALITIES}})
    comparisons = {}
    for personality, by_run in by_personality.items():
        scores = [sum(values) / len(values) for values in by_run]
        rng = Random(f"cem-v2-{personality}-hierarchical-v1")
        samples = sorted(sum(sum(rng.choices(values, k=20)) / 20
                             for values in rng.choices(by_run, k=len(by_run))) / len(by_run)
                         for _ in range(2000))
        comparisons[personality] = {"scores_by_run": scores, "mean_score": sum(scores) / len(scores),
                                    "score_ci95_hierarchical_bootstrap": [samples[49], samples[1949]],
                                    "training_seeds": list(seeds), "deployment_seeds": 20,
                                    "battles": len(seeds) * 160}
    return {"schema_version": 1, "scenario_pool": "development-v1",
            "manifest_sha256": manifest_sha, "runs": runs, "comparisons": comparisons,
            "reserved_final_test_opened": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-root", type=Path, default=Path("runs"))
    parser.add_argument("--output", type=Path, default=Path("docs/command_cem_v2_development_v1.json"))
    args = parser.parse_args()
    result = summarize(args.run_root)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result["comparisons"], indent=2))


if __name__ == "__main__":
    main()
