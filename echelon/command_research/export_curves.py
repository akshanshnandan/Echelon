"""Export verified, browser-safe learning curves from local advanced PPO runs."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


METRICS = ("steps", "mean_terminal_reward_100", "policy_loss", "value_loss",
           "entropy_loss", "invalid_actions", "decisions_per_second")


def export_curves(root: Path) -> dict:
    progress = json.loads((root / "orchestrator_progress.json").read_text(encoding="utf-8"))
    if progress["schema_version"] != 1 or not progress["runs"]:
        raise ValueError("Unsupported or empty advanced experiment progress")
    runs = []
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
            milestones.append({"steps": item["steps"], "checkpoint_sha256": digest,
                               "development_scores": item["development_scores"]})
        curves = [{key: entry.get(key) for key in METRICS} for entry in metadata["rollouts"]]
        steps = [entry["steps"] for entry in curves]
        if steps != sorted(set(steps)) or (milestones and max(steps) < milestones[-1]["steps"]):
            raise ValueError("Rollout sequence is incomplete or non-monotonic")
        runs.append({"experiment_id": row["experiment_id"], "network_seed": metadata["seed"],
                     "opponent_distribution": metadata["opponent"],
                     "completed_steps": metadata["completed_steps"],
                     "completed_episodes": metadata["episodes"],
                     "invalid_actions": metadata["invalid_actions"],
                     "segments": metadata["segments"], "milestones": milestones,
                     "rollouts": curves})
    return {"schema_version": 1, "source_plan_sha256": progress["plan_sha256"],
            "scenario_pool": "development-v1", "reserved_final_test_opened": False,
            "runs": runs}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    payload = export_curves(args.run_root)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Exported {len(payload['runs'])} verified training curves to {args.output}")


if __name__ == "__main__":
    main()
