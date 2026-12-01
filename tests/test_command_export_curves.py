"""Advanced curve export must verify the actual checkpoint bytes."""

import hashlib
import json
from pathlib import Path

import pytest

from echelon.command_research.export_curves import export_curves


def test_export_curves_checks_provenance_and_order(tmp_path: Path):
    root = tmp_path
    run = root / "study-seed0"
    run.mkdir()
    checkpoint = run / "milestone_64.zip"
    checkpoint.write_bytes(b"trusted checkpoint")
    digest = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    progress = {"schema_version": 1, "plan_sha256": "plan", "runs": [{
        "experiment_id": "study-seed0", "milestones": [{"steps": 64,
        "checkpoint_sha256": digest, "completed_episodes": 2,
        "training_wall_seconds": 1.0, "development_scores": {"balanced": 0.5}}]}]}
    metadata = {"experiment_id": "study-seed0", "seed": 0, "opponent": "mixture",
                "action_version": 1, "reward_version": 2,
                "completed_steps": 64, "episodes": 2, "invalid_actions": 0,
                "wall_seconds": 1.0,
                "segments": [{"start_steps": 0, "end_steps": 64}],
                "rollouts": [{"steps": 64, "mean_terminal_reward_100": 0.0,
                              "mean_episode_return_100": -0.2,
                              "policy_loss": -0.1, "value_loss": 0.2,
                              "entropy_loss": -1.0, "invalid_actions": 0,
                              "decisions_per_second": 100.0}]}
    (root / "orchestrator_progress.json").write_text(json.dumps(progress), encoding="utf-8")
    metadata["completed_steps"] = 128
    metadata["segments"].append({"start_steps": 64, "end_steps": 128})
    metadata["rollouts"].append({"steps": 128, "wall_seconds": 2.0,
                                 "decisions_per_second": 64000.0})
    (run / "metadata.json").write_text(json.dumps(metadata), encoding="utf-8")
    evaluation = {"checkpoint_sha256": digest, "scenario_pool": "development-v1",
                  "summary": {"score": 0.5}, "seeds": [0],
                  "battles": [{"seed": 0, "map": map_name, "roster": [roster], "army": army,
                               "reward": 1 if army == "Blue" else -1}
                              for map_name in ("open_field", "ridge_forest")
                              for roster in ("infantry", "cavalry") for army in ("Blue", "Red")]}
    (run / "development_64_balanced.json").write_text(json.dumps(evaluation), encoding="utf-8")
    result = export_curves(root)
    assert result["source_plan_sha256"] == "plan"
    assert result["runs"][0]["milestones"][0]["checkpoint_sha256"] == digest
    assert result["runs"][0]["milestones"][0]["completed_episodes"] == 2
    assert result["runs"][0]["reward_version"] == 2
    assert result["runs"][0]["rollouts"][0]["mean_episode_return_100"] == -0.2
    assert result["runs"][0]["rollouts"][1]["decisions_per_second"] == 32.0
    assert result["throughput_method"] == "segment_relative_v2"
    assert result["comparisons"][0]["mean_score"] == 0.5
    checkpoint.write_bytes(b"tampered")
    with pytest.raises(ValueError, match="hash mismatch"):
        export_curves(root)
