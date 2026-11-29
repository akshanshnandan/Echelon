"""Small end-to-end learning check, requiring the full research install."""
from echelon.command_research.train import train
from echelon.command_research.evaluate import evaluate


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
