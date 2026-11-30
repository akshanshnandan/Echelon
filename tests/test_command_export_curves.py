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
        "checkpoint_sha256": digest, "development_scores": {"balanced": 0.5}}]}]}
    metadata = {"experiment_id": "study-seed0", "seed": 0, "opponent": "mixture",
                "completed_steps": 64, "episodes": 2, "invalid_actions": 0,
                "segments": [{"start_steps": 0, "end_steps": 64}],
                "rollouts": [{"steps": 64, "mean_terminal_reward_100": 0.0,
                              "policy_loss": -0.1, "value_loss": 0.2,
                              "entropy_loss": -1.0, "invalid_actions": 0,
                              "decisions_per_second": 100.0}]}
    (root / "orchestrator_progress.json").write_text(json.dumps(progress), encoding="utf-8")
    (run / "metadata.json").write_text(json.dumps(metadata), encoding="utf-8")
    result = export_curves(root)
    assert result["source_plan_sha256"] == "plan"
    assert result["runs"][0]["milestones"][0]["checkpoint_sha256"] == digest
    checkpoint.write_bytes(b"tampered")
    with pytest.raises(ValueError, match="hash mismatch"):
        export_curves(root)
