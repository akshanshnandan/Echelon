"""Verify paired explicit-scenario MLP/entity development comparisons."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from random import Random

from .export_curves import export_curves
from .selfplay_v2 import digest
from .selfplay_v2_export import _seed_scores


def _paired_interval(pairs: list[tuple[list[float], list[float]]], label: str):
    if len(pairs) != 3 or any(len(entity) != 20 or len(mlp) != 20 for entity, mlp in pairs):
        raise ValueError("Architecture comparison requires three runs and 20 paired deployment seeds")
    differences = [[entity[i] - mlp[i] for i in range(20)] for entity, mlp in pairs]
    rng = Random(f"entity-advanced-{label}-paired-v1")
    draws = sorted(sum(sum(rng.choices(run, k=20)) / 20
                       for run in rng.choices(differences, k=3)) / 3
                   for _ in range(5000))
    return [draws[124], draws[4874]]


def export(entity_root: Path, mlp_root: Path, steps: int):
    entity_root, mlp_root = Path(entity_root), Path(mlp_root)
    if steps not in (25024, 50048):
        raise ValueError("Only matched 25K and 50K milestones are supported")
    entity = export_curves(entity_root)
    mlp = export_curves(mlp_root)
    docs = Path(__file__).resolve().parents[2] / "docs"
    if (entity["source_plan_sha256"] != digest(docs / "command_entity_advanced_experiments_v1.json") or
            mlp["source_plan_sha256"] != digest(docs / "command_advanced_experiments_v1.json")):
        raise ValueError("Architecture source plan hash differs")
    entity_runs = sorted(entity["runs"], key=lambda row: row["network_seed"])
    mlp_runs = sorted((row for row in mlp["runs"] if row["opponent_distribution"] == "mixture"),
                      key=lambda row: row["network_seed"])
    if ([row["network_seed"] for row in entity_runs] != [0, 1, 2] or
            [row["network_seed"] for row in mlp_runs] != [0, 1, 2] or
            any(row["architecture"] != "entity" or row["opponent_distribution"] != "mixture"
                or row["action_version"] != 1 or row["reward_version"] != 1 for row in entity_runs) or
            any(row["architecture"] != "mlp" or row["action_version"] != 1
                or row["reward_version"] != 1 for row in mlp_runs)):
        raise ValueError("Architecture runs are not matched independent sparse-reward seeds")
    runs = []
    battle_rows = []
    by_opponent = {name: [] for name in ("balanced", "aggressive", "defensive")}
    for entity_run, mlp_run in zip(entity_runs, mlp_runs):
        seed = entity_run["network_seed"]
        records = {}
        configurations = {}
        for label, root, run in (("entity", entity_root, entity_run), ("mlp", mlp_root, mlp_run)):
            metadata = json.loads((root / run["experiment_id"] / "metadata.json").read_text())
            milestone = next((item for item in run["milestones"] if item["steps"] == steps), None)
            if (milestone is None or metadata["scenario_seed"] != 73 or metadata["seed"] != seed or
                    metadata["action_version"] != 1 or metadata.get("reward_version", 1) != 1):
                raise ValueError("Architecture milestone or scenario stream differs")
            records[label] = {"run_id": run["experiment_id"],
                              "checkpoint_sha256": milestone["checkpoint_sha256"],
                              "parameter_count": run["parameter_count"],
                              "training_wall_seconds": milestone["training_wall_seconds"],
                              "completed_episodes": milestone["completed_episodes"]}
            for opponent in by_opponent:
                path = root / run["experiment_id"] / f"development_{steps}_{opponent}.json"
                result = json.loads(path.read_text())
                if (result["checkpoint_sha256"] != milestone["checkpoint_sha256"] or
                        result["seeds"] != list(range(20)) or result["scenario_pool"] != "development-v1" or
                        result["opponent"] != opponent):
                    raise ValueError("Architecture development provenance differs")
                scores = _seed_scores(result, candidate=False)
                configurations[(label, opponent)] = {
                    (row["seed"], row["map"], tuple(row["roster"]), row["army"])
                    for row in result["battles"]}
                records[label].setdefault("deployment_scores", {})[opponent] = scores
                battle_rows.extend({"architecture": label, "network_seed": seed,
                                    "opponent": opponent, **battle} for battle in result["battles"])
        for opponent in by_opponent:
            if configurations[("entity", opponent)] != configurations[("mlp", opponent)]:
                raise ValueError("Architecture deployments are not matched")
            by_opponent[opponent].append((records["entity"]["deployment_scores"][opponent],
                                          records["mlp"]["deployment_scores"][opponent]))
        runs.append({"network_seed": seed, **records})
    comparisons = []
    for opponent, pairs in by_opponent.items():
        entity_scores = [sum(entity) / 20 for entity, _ in pairs]
        mlp_scores = [sum(mlp) / 20 for _, mlp in pairs]
        comparisons.append({"opponent": opponent, "network_seeds": 3, "deployment_seeds": 20,
                            "battle_count_per_architecture": 480,
                            "entity_scores_by_run": entity_scores, "mlp_scores_by_run": mlp_scores,
                            "entity_mean_score": sum(entity_scores) / 3,
                            "mlp_mean_score": sum(mlp_scores) / 3,
                            "entity_minus_mlp": (sum(entity_scores) - sum(mlp_scores)) / 3,
                            "paired_ci95_hierarchical": _paired_interval(pairs, f"{steps}-{opponent}")})
    summary = {"schema_version": 1, "steps": steps, "scenario_pool": "development-v1",
               "reserved_final_test_opened": False,
               "entity_plan_sha256": entity["source_plan_sha256"],
               "mlp_plan_sha256": mlp["source_plan_sha256"],
               "runs": runs, "comparisons": comparisons}
    battles = {"schema_version": 1, "steps": steps, "scenario_pool": "development-v1",
               "battles": battle_rows}
    return entity, summary, battles


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entity-root", type=Path, required=True)
    parser.add_argument("--mlp-root", type=Path, required=True)
    parser.add_argument("--steps", type=int, required=True)
    parser.add_argument("--curves-output", type=Path, required=True)
    parser.add_argument("--summary-output", type=Path, required=True)
    parser.add_argument("--battles-output", type=Path, required=True)
    args = parser.parse_args()
    curves, summary, battles = export(args.entity_root, args.mlp_root, args.steps)
    for path, value in ((args.curves_output, curves), (args.summary_output, summary),
                        (args.battles_output, battles)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, separators=(",", ":")), encoding="utf-8")
    print(f"Verified {len(summary['runs'])} paired architecture runs and {len(battles['battles'])} battles")


if __name__ == "__main__":
    main()
