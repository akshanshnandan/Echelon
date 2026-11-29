"""Assemble the controlled MLP versus shared-entity-encoder development data."""
import argparse
import json
from pathlib import Path
from random import Random


def build(root: Path):
    runs = []
    for architecture in ("mlp", "entity"):
        for seed in range(3):
            source = root / (f"command_ppo_b8k_seed{seed}" if architecture == "mlp"
                             else f"command_entity_clean_seed{seed}" if seed != 1
                             else "command_entity_b8k_seed1")
            final = source
            training = json.loads((source / "metadata.json").read_text(encoding="utf-8"))
            continuation = (json.loads((final / "metadata.json").read_text(encoding="utf-8"))
                            if final != source else None)
            early = json.loads((source / "eval_dev_2048.json").read_text(encoding="utf-8"))
            evaluation = json.loads((final / "eval_dev.json").read_text(encoding="utf-8"))
            completed = continuation["completed_steps"] if continuation else training["completed_steps"]
            if completed != 8192 or evaluation["seeds"] != list(range(20)):
                raise ValueError("Architecture comparison requires matched complete runs")
            runs.append({"architecture": architecture, "seed": seed,
                         "training": training, "continuation": continuation,
                         "evaluation_2048": early, "evaluation_8192": evaluation})
    scores = {architecture: [run["evaluation_8192"]["summary"]["score"] for run in runs
                             if run["architecture"] == architecture] for architecture in ("mlp", "entity")}
    differences = []
    for seed in range(3):
        pair = [next(run for run in runs if run["seed"] == seed and run["architecture"] == architecture)
                for architecture in ("mlp", "entity")]
        per_deployment = []
        for deployment in range(20):
            values = []
            for run in pair:
                rows = [row for row in run["evaluation_8192"]["battles"] if row["seed"] == deployment]
                values.append(sum((row["reward"] + 1) / 2 for row in rows) / len(rows))
            per_deployment.append(values[1] - values[0])
        differences.append(per_deployment)
    rng = Random("entity-versus-mlp-paired-bootstrap-v1")
    draws = sorted(sum(sum(rng.choices(differences[seed], k=20)) / 20
                       for seed in rng.choices(range(3), k=3)) / 3 for _ in range(5000))
    return {"schema_version": 1, "scenario_pool": "development-v1",
            "configuration": "4v4, Open Field Blue training, mixed scripted opponents, 8192 decisions per run",
            "scores_by_architecture": scores,
            "mean_scores": {key: sum(values) / 3 for key, values in scores.items()},
            "entity_minus_mlp_mean_score": sum(scores["entity"][i] - scores["mlp"][i] for i in range(3)) / 3,
            "entity_minus_mlp_ci95_paired_hierarchical": [draws[124], draws[4874]],
            "runs": runs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs-root", type=Path, default=Path("runs"))
    parser.add_argument("--output", type=Path, default=Path("docs/command_architecture_dev_v1.json"))
    args = parser.parse_args()
    result = build(args.runs_root)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps({key: result[key] for key in ("scores_by_architecture", "mean_scores",
                                                "entity_minus_mlp_mean_score",
                                                "entity_minus_mlp_ci95_paired_hierarchical")}, indent=2))


if __name__ == "__main__":
    main()
