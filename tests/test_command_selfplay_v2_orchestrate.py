import hashlib
import json

import pytest

from echelon.command_research.selfplay_v2_orchestrate import run_plan
from echelon.command_research.train import train


def test_selfplay_orchestrator_pins_plan_and_skips_completed_work(tmp_path):
    trained = tmp_path / "trained"
    train(output=trained, seed=4, steps=64, max_steps=64, checkpoint_steps=64,
          max_minutes=2, max_memory_mb=4096, max_disk_mb=40)
    checkpoint = trained / "train_final.zip"
    sha = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    plan = {"schema_version": 2, "scenario_pool": "training-v2",
            "stages": 1, "steps_per_stage": 64, "scenario_seed": 73,
            "scenario_index_start": 30000,
            "opponent_seed": 577, "max_history": 3,
            "independent_checkpoint": str(checkpoint), "independent_sha256": sha,
            "runs": [{"id": "selfplay-orchestrator-test",
                      "start_checkpoint": str(checkpoint), "start_sha256": sha}]}
    plan_path = tmp_path / "plan.json"
    plan_path.write_text(json.dumps(plan), encoding="utf-8")
    output_root = tmp_path / "runs"
    args = dict(plan_path=plan_path, output_root=output_root,
                max_total_minutes=3, max_run_minutes=2, max_stage_minutes=2,
                max_memory_mb=4096, max_disk_mb=40, eval_seeds=1,
                headtohead_seeds=1)
    first = run_plan(**args)
    assert first["status"] == "completed"
    assert len(first["runs"][0]["stages"][0]["development_scores"]) == 3
    assert set(first["runs"][0]["stages"][0]["candidate_scores"]) == {"source", "independent"}
    episode_log = output_root / "selfplay-orchestrator-test/stage_1_episodes/episodes.jsonl"
    before = hashlib.sha256(episode_log.read_bytes()).hexdigest()
    assert run_plan(**args) == first
    assert hashlib.sha256(episode_log.read_bytes()).hexdigest() == before
    with pytest.raises(ValueError, match="plan changed"):
        plan["opponent_seed"] += 1
        plan_path.write_text(json.dumps(plan), encoding="utf-8")
        run_plan(**args)
