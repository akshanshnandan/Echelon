"""A single bounded command resumes PPO milestones without duplicating evaluations."""
import json

import pytest

from echelon.command_research.orchestrate import run_plan


def test_orchestrator_continues_and_skips_completed_milestones(tmp_path):
    plan = tmp_path / "plan.json"
    plan.write_text(json.dumps({"schema_version": 1, "scenario_pool": "training-v2",
                                "targets": [64, 128],
                                "runs": [{"id": "orchestrator-smoke", "network_seed": 17,
                                          "scenario_seed": 101, "opponent": "balanced",
                                          "architecture": "mlp"}]}), encoding="utf-8")
    output = tmp_path / "runs"
    first = run_plan(plan_path=plan, output_root=output, through=64,
                     max_total_minutes=5, max_stage_minutes=2,
                     max_memory_mb=4096, max_disk_mb=30, eval_seeds=1)
    assert first["runs"][0]["milestones"][0]["steps"] == 64
    earlier = output / "orchestrator-smoke" / "development_64_balanced.json"
    original = earlier.read_bytes()
    second = run_plan(plan_path=plan, output_root=output, through=128,
                      max_total_minutes=5, max_stage_minutes=2,
                      max_memory_mb=4096, max_disk_mb=30, eval_seeds=1)
    assert [m["steps"] for m in second["runs"][0]["milestones"]] == [64, 128]
    metadata = json.loads((output / "orchestrator-smoke" / "metadata.json").read_text(encoding="utf-8"))
    assert second["runs"][0]["milestones"][1]["training_wall_seconds"] == sum(
        segment["wall_seconds"] for segment in metadata["segments"])
    assert earlier.read_bytes() == original
    third = run_plan(plan_path=plan, output_root=output, through=128,
                     max_total_minutes=5, max_stage_minutes=2,
                     max_memory_mb=4096, max_disk_mb=30, eval_seeds=1)
    assert third["runs"][0]["milestones"] == second["runs"][0]["milestones"]
    assert earlier.read_bytes() == original
    plan.write_text(plan.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    with pytest.raises(ValueError, match="plan changed"):
        run_plan(plan_path=plan, output_root=output, through=128, eval_seeds=1)
