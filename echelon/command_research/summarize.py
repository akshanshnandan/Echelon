"""Archive local PPO training metadata and development evaluations, without weights."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from random import Random


def summarize(root: Path):
    runs = []
    for group in ("a", "b"):
        for seed in range(3):
            directory = root / f"command_ppo_{group}8k_seed{seed}"
            training = json.loads((directory / "metadata.json").read_text(encoding="utf-8"))
            evaluation = json.loads((directory / "eval_dev.json").read_text(encoding="utf-8"))
            early_evaluation = json.loads((directory / "eval_dev_2048.json").read_text(encoding="utf-8"))
            if training["completed_steps"] != 8192 or evaluation["seeds"] != list(range(20)):
                raise ValueError("Incomplete or mismatched experiment artifact")
            runs.append({"id": f"command-ppo-{group}-seed{seed}-8k",
                         "group": group.upper(), "seed": seed,
                         "training": training, "evaluation_2048": early_evaluation,
                         "evaluation": evaluation})
    summary = {}
    for group in ("A", "B"):
        selected = [run for run in runs if run["group"] == group]
        scores = [run["evaluation"]["summary"]["score"] for run in selected]
        by_run_seed = []
        for run in selected:
            rows = run["evaluation"]["battles"]
            by_run_seed.append([sum(row["reward"] == 1 or 0.5 * (row["reward"] == 0)
                                    for row in rows if row["seed"] == seed) / 8
                                for seed in range(20)])
        rng = Random(f"command-ppo-{group}-hierarchical-ci-v1")
        samples = []
        for _ in range(5000):
            sampled_runs = rng.choices(by_run_seed, k=3)
            samples.append(sum(sum(rng.choices(run_scores, k=20)) / 20
                               for run_scores in sampled_runs) / 3)
        samples.sort()
        summary[group] = {"training_seeds": [0, 1, 2], "decisions_per_run": 8192,
                          "scores_at_2048_by_run": [run["evaluation_2048"]["summary"]["score"] for run in selected],
                          "scores_by_run": scores, "mean_score": sum(scores) / 3,
                          "score_ci95_hierarchical_bootstrap": [samples[124], samples[4874]],
                          "total_training_decisions": sum(run["training"]["completed_steps"] for run in selected),
                          "total_training_wall_seconds": sum(run["training"]["wall_seconds"] for run in selected),
                          "total_evaluation_battles": sum(run["evaluation"]["summary"]["battles"] for run in selected)}
    return {"schema_version": 1, "ruleset_version": 4,
            "scenario_pool": "development-v1", "summary": summary, "runs": runs,
            "limitations": ["Short training budgets", "Only balanced development opponent evaluated",
                            "Checkpoints remain local and are not public live models",
                            "No reserved final-test scenarios opened"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs-root", type=Path, default=Path("runs"))
    parser.add_argument("--output", type=Path, default=Path("docs/command_ppo_development_v1.json"))
    args = parser.parse_args()
    result = summarize(args.runs_root)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))


if __name__ == "__main__":
    main()
