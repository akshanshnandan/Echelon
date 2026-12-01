"""New self-play keeps actual opponent/scenario assignments and resumes exactly."""
import hashlib
import json

import pytest

from echelon.command_research.selfplay_v2 import SelfPlaySource, train_selfplay_v2
from echelon.command_research.train import train


def test_selfplay_v2_balanced_scenario_stream_and_idempotent_stages(tmp_path):
    source = tmp_path / "source"
    train(output=source, seed=3, steps=64, max_steps=64, checkpoint_steps=64,
          max_minutes=2, max_memory_mb=4096, max_disk_mb=40)
    checkpoint = source / "train_final.zip"
    output = tmp_path / "selfplay"
    args = dict(start_checkpoint=checkpoint, independent_checkpoint=checkpoint,
                output=output, experiment_id="selfplay-v2-test", stages=2,
                steps_per_stage=64, checkpoint_steps=64, max_total_minutes=3,
                max_stage_minutes=2, max_memory_mb=4096, max_disk_mb=40)
    first = train_selfplay_v2(**args)
    assert first["status"] == "completed"
    assert [stage["steps"] for stage in first["stages"]] == [128, 192]
    assert all(stage["parameters_changed"] and stage["invalid_actions"] == 0 and
               stage["reload_prediction_matches"]
               for stage in first["stages"])
    assert all(stage["rollouts"][-1]["decisions_per_second"] < 1000
               for stage in first["stages"])
    ledgers = [output / f"stage_{stage}_episodes/episodes.jsonl" for stage in (1, 2)]
    before = [hashlib.sha256(path.read_bytes()).hexdigest() for path in ledgers]
    assert train_selfplay_v2(**args) == first
    assert before == [hashlib.sha256(path.read_bytes()).hexdigest() for path in ledgers]
    allocation = json.loads(ledgers[0].read_text(encoding="utf-8").splitlines()[0])
    assert allocation["scenario"]["simulator_seed"] == 130000
    assert allocation["scenario"]["opponent"].startswith(("scripted-", "frozen-", "independent-"))
    assert allocation["scenario"]["agent_army"] in ("Blue", "Red")
    with pytest.raises(ValueError, match="configuration changed"):
        train_selfplay_v2(**{**args, "opponent_seed": 999})

    stage_source = SelfPlaySource(output=output / "stage_1_episodes",
                                  experiment_id="selfplay-v2-test", stage=0,
                                  scenario_seed=73, opponent_seed=577,
                                  history=[checkpoint], independent=checkpoint, resume=True)
    scenarios = [stage_source.scenario_at(index) for index in range(100)]
    assert {row["map_name"] for row in scenarios} == {"open_field", "ridge_forest"}
    assert {row["agent_army"] for row in scenarios} == {"Blue", "Red"}
    assert {row["opponent"].split("-")[0] for row in scenarios} == {
        "scripted", "frozen", "independent"}
    with pytest.raises(ValueError, match="exhausted"):
        stage_source.scenario_at(10_000)

    interrupted_output = tmp_path / "interrupted"
    recovery = {**args, "output": interrupted_output, "experiment_id": "selfplay-v2-recovery",
                "stages": 1, "steps_per_stage": 128}
    partial = train_selfplay_v2(**{**recovery, "max_stage_minutes": 0.0001})
    assert partial["interrupted"]["termination_reason"] == "runtime_limit"
    assert partial["interrupted"]["steps"] == 128
    resumed = train_selfplay_v2(**recovery)
    assert resumed["status"] == "completed"
    assert resumed["stages"][0]["steps"] == 192
    assert len(resumed["stages"][0]["rollouts"]) == 2
    events = [json.loads(line) for line in
              (interrupted_output / "stage_1_episodes/episodes.jsonl").read_text(encoding="utf-8").splitlines()]
    allocations = [event["scenario"]["simulator_seed"] for event in events
                   if event["event"] == "allocated"]
    assert len(allocations) == len(set(allocations))
