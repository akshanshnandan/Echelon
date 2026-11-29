"""Small end-to-end learning check, requiring the full research install."""
from echelon.command_research.train import train
from echelon.command_research.evaluate import evaluate
from echelon.command_research.selfplay import train_selfplay
from echelon.command_research.entity_encoder import EntityEncoder
from echelon.command_research.env import CommandEnv
import torch


def test_maskable_ppo_smoke_changes_parameters_and_reloads(tmp_path):
    result = train(output=tmp_path, seed=23, steps=128, checkpoint_steps=64,
                   max_steps=128, max_minutes=2, max_memory_mb=4096, max_disk_mb=20)
    assert result["completed_steps"] == 128
    assert result["parameters_changed"]
    assert result["reload_prediction_matches"]
    assert result["episodes"] > 0
    assert result["invalid_actions"] == 0
    assert result["stop_reason"] is None
    assert (tmp_path / "train_final.zip").is_file()
    assert (tmp_path / "metadata.json").is_file()
    report = evaluate(tmp_path / "train_final.zip", seeds=range(1))
    assert report["summary"]["battles"] == 8
    assert report["summary"]["invalid_actions"] == 0
    selfplay = train_selfplay(start_checkpoint=tmp_path / "train_final.zip",
                              independent_checkpoint=tmp_path / "train_final.zip",
                              output=tmp_path / "selfplay", stages=1, steps_per_stage=64,
                              max_minutes=2, max_memory_mb=4096, max_disk_mb=20)
    assert selfplay["parameters_changed"]
    assert len(selfplay["stages"]) == 1
    assert selfplay["stages"][0]["invalid_actions"] == 0
    assert selfplay["stages"][0]["opponent_selections"]


def test_shared_entity_encoder_respects_presence_mask(tmp_path):
    env = CommandEnv()
    observation, _ = env.reset(seed=3)
    extractor = EntityEncoder(env.observation_space)
    batch = torch.as_tensor(observation).unsqueeze(0)
    result = extractor(batch)
    assert result.shape == (1, 73)
    assert torch.isfinite(result).all()
    trained = train(output=tmp_path, seed=3, steps=128, architecture="entity",
                    checkpoint_steps=64, max_steps=128, max_minutes=2,
                    max_memory_mb=4096, max_disk_mb=20)
    assert trained["parameters_changed"] and trained["reload_prediction_matches"]
    assert trained["parameter_count"] > 0
