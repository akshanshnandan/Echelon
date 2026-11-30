"""Versioned ONNX artifact integrity and legal-mask contract."""
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
import pytest

from echelon.command_research.env import ACTION_COUNT, CommandEnv
from echelon.command_research.export_onnx import masked_action
from echelon.command_research.registry import build_registry


ROOT = Path(__file__).resolve().parents[1]


def test_masked_action_never_selects_illegal_logit():
    logits = np.zeros(ACTION_COUNT, dtype=np.float32)
    logits[5] = 100
    mask = np.zeros(ACTION_COUNT, dtype=bool)
    mask[0] = mask[3] = True
    assert masked_action(logits, mask) == 0
    logits[3] = 1
    assert masked_action(logits, mask) == 3
    with pytest.raises(ValueError, match="mask"):
        masked_action(logits, np.zeros(ACTION_COUNT, dtype=bool))
    with pytest.raises(ValueError, match="Non-finite"):
        masked_action(np.full(ACTION_COUNT, np.nan), mask)


def test_export_hash_and_registry_metadata():
    report = json.loads((ROOT / "docs/command_onnx_export_v1.json").read_text(encoding="utf-8"))
    artifact = ROOT / Path(report["onnx_path"])
    assert artifact.stat().st_size == report["onnx_bytes"]
    assert hashlib.sha256(artifact.read_bytes()).hexdigest() == report["onnx_sha256"]
    assert report["mismatched_actions"] == 0
    assert report["parity_decisions"] > 0
    registry = build_registry(ROOT / "docs/command_ppo_development_v1.json",
                              onnx_export=ROOT / "docs/command_onnx_export_v1.json")
    model = next(item for item in registry["models"] if item["id"] == "command-ppo-b-seed1-8k")
    assert model["artifact_distributed"]
    assert not model["available_for_live_play"]
    assert model["inference_artifact_sha256"] == report["onnx_sha256"]


def test_distributed_policy_runs_on_real_command_observations():
    session = ort.InferenceSession(str(ROOT / "models/command-ppo-b-seed1-8k.onnx"),
                                   providers=["CPUExecutionProvider"])
    for map_name in ("open_field", "ridge_forest"):
        env = CommandEnv(map_name=map_name)
        for seed in (100, 101):
            observation, _ = env.reset(seed=seed)
            logits = session.run(None, {"observation_v1": observation[None]})[0]
            assert logits.shape == (1, ACTION_COUNT)
            assert env.action_masks()[masked_action(logits[0], env.action_masks())]
        env.close()
