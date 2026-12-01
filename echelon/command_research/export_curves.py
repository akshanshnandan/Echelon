"""Export verified, browser-safe learning curves from local advanced PPO runs."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from random import Random


METRICS = ("steps", "mean_terminal_reward_100", "mean_episode_return_100", "policy_loss", "value_loss",
           "entropy_loss", "invalid_actions", "decisions_per_second")


def export_curves(root: Path) -> dict:
    progress = json.loads((root / "orchestrator_progress.json").read_text(encoding="utf-8"))
    if progress["schema_version"] != 1 or not progress["runs"]:
        raise ValueError("Unsupported or empty advanced experiment progress")
    runs = []
    comparisons = {}
    for row in progress["runs"]:
        run_dir = root / row["experiment_id"]
        metadata = json.loads((run_dir / "metadata.json").read_text(encoding="utf-8"))
        if metadata["experiment_id"] != row["experiment_id"]:
            raise ValueError("Training metadata experiment ID mismatch")
        milestones = []
        for item in row.get("milestones", []):
            checkpoint = run_dir / f"milestone_{item['steps']}.zip"
            digest = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
            if digest != item["checkpoint_sha256"]:
                raise ValueError(f"Checkpoint hash mismatch: {checkpoint}")
            for opponent, published_score in item["development_scores"].items():
                evaluation = json.loads((run_dir / f"development_{item['steps']}_{opponent}.json").read_text(encoding="utf-8"))
                if (evaluation["checkpoint_sha256"] != digest or
                        evaluation["scenario_pool"] != "development-v1" or
                        evaluation.get("action_version", 1) != metadata["action_version"] or
                        evaluation["summary"]["score"] != published_score):
                    raise ValueError("Development evaluation provenance or score mismatch")
                seed_scores = []
                if len(evaluation["seeds"]) != len(set(evaluation["seeds"])):
                    raise ValueError("Duplicate development deployment seeds")
                for seed in evaluation["seeds"]:
                    battles = [battle for battle in evaluation["battles"] if battle["seed"] == seed]
                    configurations = {(battle["map"], tuple(battle["roster"]), battle["army"])
                                      for battle in battles}
                    if len(battles) != 8 or len(configurations) != 8:
                        raise ValueError("Development deployment seed lacks eight unique mirrored configurations")
                    seed_scores.append(sum((1 if battle["reward"] == 1 else
                                            0.5 if battle["reward"] == 0 else 0) for battle in battles) / len(battles))
                key = (metadata["opponent"], item["steps"], opponent)
                comparisons.setdefault(key, []).append(seed_scores)
            milestones.append({"steps": item["steps"], "checkpoint_sha256": digest,
                               "completed_episodes": item.get("completed_episodes"),
                               "training_wall_seconds": item.get("training_wall_seconds"),
                               "development_scores": item["development_scores"]})
        curves = []
        for entry in metadata["rollouts"]:
            point = {key: entry.get(key) for key in METRICS}
            segment = next((item for item in metadata["segments"]
                            if item["start_steps"] < entry["steps"] <= item["end_steps"]), None)
            if segment is None:
                raise ValueError("Rollout has no matching training segment")
            if entry.get("wall_seconds"):
                # Older continuation callbacks divided cumulative checkpoint steps
                # by segment time. Recompute from recorded segment-relative steps.
                point["decisions_per_second"] = ((entry["steps"] - segment["start_steps"]) /
                                                  entry["wall_seconds"])
            curves.append(point)
        steps = [entry["steps"] for entry in curves]
        if steps != sorted(set(steps)) or (milestones and max(steps) < milestones[-1]["steps"]):
            raise ValueError("Rollout sequence is incomplete or non-monotonic")
        runs.append({"experiment_id": row["experiment_id"], "network_seed": metadata["seed"],
                     "opponent_distribution": metadata["opponent"],
                     "architecture": metadata.get("architecture", "mlp"),
                     "parameter_count": metadata.get("parameter_count"),
                     "action_version": metadata["action_version"],
                     "reward_version": metadata.get("reward_version", 1),
                     "completed_steps": metadata["completed_steps"],
                     "completed_episodes": metadata["episodes"],
                     "invalid_actions": metadata["invalid_actions"],
                     "training_wall_seconds": metadata["wall_seconds"],
                     "hardware": metadata.get("hardware"), "versions": metadata.get("versions"),
                     "segments": metadata["segments"], "milestones": milestones,
                     "rollouts": curves})
    summaries = []
    for (distribution, steps, opponent), by_run in sorted(comparisons.items()):
        if len({len(scores) for scores in by_run}) != 1:
            raise ValueError("Development seed counts differ between training runs")
        run_scores = [sum(scores) / len(scores) for scores in by_run]
        rng = Random(f"advanced-{distribution}-{steps}-{opponent}-hierarchical-v1")
        samples = sorted(sum(sum(rng.choices(run, k=len(run))) / len(run)
                             for run in rng.choices(by_run, k=len(by_run))) / len(by_run)
                         for _ in range(2000))
        summaries.append({"training_distribution": distribution, "steps": steps,
                          "opponent": opponent, "network_seeds": len(by_run),
                          "deployment_seeds": len(by_run[0]), "scores_by_run": run_scores,
                          "mean_score": sum(run_scores) / len(run_scores),
                          "score_ci95_hierarchical_bootstrap": [samples[49], samples[1949]]})
    return {"schema_version": 1, "throughput_method": "segment_relative_v2",
            "source_plan_sha256": progress["plan_sha256"],
            "scenario_pool": "development-v1", "reserved_final_test_opened": False,
            "runs": runs, "comparisons": summaries}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    payload = export_curves(args.run_root)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"Exported {len(payload['runs'])} verified training curves to {args.output}")


if __name__ == "__main__":
    main()
