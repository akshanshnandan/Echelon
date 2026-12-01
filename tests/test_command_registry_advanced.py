"""Advanced registry must only publish hash-matched trusted inference artifacts."""

import json
import shutil
from pathlib import Path

import pytest

from echelon.command_research.registry_advanced import ROOT, build_advanced_registry


def test_advanced_registry_matches_published_artifact_and_blocks_tampering(tmp_path):
    actual = build_advanced_registry()
    published = json.loads((ROOT / "docs/command_model_registry_v2.json").read_text(encoding="utf-8"))
    assert actual == published
    assert len(actual["models"]) == 44
    by_id = {item["id"]: item for item in actual["models"]}
    for name in ("fixed", "mixed"):
        item = by_id[f"command-ppo-{name}-seed1-50k"]
        assert item["local_live_opt_in"] and item["artifact_distributed"]
        assert not item["public_live_enabled"]
        newer = by_id[f"command-ppo-{name}-seed1-100k"]
        assert newer["training_decisions"] == 100032
        assert not newer["local_live_opt_in"] and not newer["artifact_distributed"]
        assert item["checkpoint_sha256"] != newer["checkpoint_sha256"]
    assert not by_id["command-ppo-action2-mixed-seed0-25k"]["local_live_opt_in"]
    assert by_id["command-ppo-shaped-seed2-50k"]["reward_version"] == 2
    assert not by_id["command-ppo-shaped-seed2-50k"]["local_live_opt_in"]
    assert not by_id["command-ppo-selfplay-v2-seed1-stage2"]["local_live_opt_in"]
    assert not by_id["command-ppo-entity-v2-seed0-25k"]["local_live_opt_in"]
    (tmp_path / "docs").mkdir()
    (tmp_path / "models").mkdir()
    for name in ("command_model_registry_v1.json", "command_advanced_curves_v1.json",
                 "command_action_v2_curves_v1.json", "command_reward_shaping_curves_v1.json",
                 "command_entity_advanced_curves_v1.json",
                 "command_cem_v2_development_v1.json", "command_selfplay_v2_curves_v1.json",
                 "command_ppo_fixed_seed1_50k_onnx_v1.json",
                 "command_ppo_mixed_seed1_50k_onnx_v1.json"):
        shutil.copy2(ROOT / "docs" / name, tmp_path / "docs" / name)
    for name in ("command-ppo-fixed-seed1-50k.onnx", "command-ppo-mixed-seed1-50k.onnx"):
        shutil.copy2(ROOT / "models" / name, tmp_path / "models" / name)
    with (tmp_path / "models/command-ppo-fixed-seed1-50k.onnx").open("ab") as handle:
        handle.write(b"tamper")
    with pytest.raises(ValueError, match="hash mismatch"):
        build_advanced_registry(tmp_path)
