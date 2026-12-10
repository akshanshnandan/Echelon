"""Committed ONNX export of the selected Phase 38C candidate policy (Workstream C).

These checks need only onnxruntime: no torch and no checkpoint loading.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

from echelon.field_learning.export_candidate_onnx import ACTION_COUNT, OBSERVATION_SIZE, PROTOCOL, masked_action

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "docs/workstreams/c-ai-onnx-export-shaped-100k.json"
FIXTURE = ROOT / "web/src/live-ai/fixtures/shaped-100k-parity.json"


def test_masked_action_never_selects_illegal_candidates():
    logits = np.zeros(ACTION_COUNT, dtype=np.float32)
    logits[5] = 9.0
    logits[7] = 1.0
    mask = np.zeros(ACTION_COUNT, dtype=bool)
    mask[[0, 7]] = True
    assert masked_action(logits, mask) == 7
    mask[7] = False
    assert masked_action(logits, mask) == 0
    with pytest.raises(ValueError):
        masked_action(logits, np.zeros(ACTION_COUNT, dtype=bool))  # pass must stay legal
    with pytest.raises(ValueError):
        masked_action(np.full(ACTION_COUNT, np.nan), np.ones(ACTION_COUNT, dtype=bool))


def test_report_matches_committed_model_and_published_checkpoint():
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    model = (ROOT / report["onnxPath"]).read_bytes()
    assert hashlib.sha256(model).hexdigest() == report["onnxSha256"]
    assert len(model) == report["onnxBytes"]
    manifest = json.loads((ROOT / "docs/phase38c/model-manifest.json").read_text(encoding="utf-8"))
    assert manifest["models"]["shaped-100k"]["sha256"] == report["sourceSha256"]
    assert report["protocol"] == PROTOCOL
    assert report["mismatchedActions"] == 0 and report["publishedDigestMismatches"] == 0
    assert report["paritySeeds"] == [71001, 71002]  # development pool only


def test_onnx_runtime_reproduces_fixture_decisions():
    ort = pytest.importorskip("onnxruntime")
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    session = ort.InferenceSession(str(ROOT / report["onnxPath"]), providers=["CPUExecutionProvider"])
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fixture["protocol"] == PROTOCOL and len(fixture["samples"]) >= 20
    for sample in fixture["samples"]:
        observation = np.asarray(sample["observation"], dtype=np.float32)[None, :]
        assert observation.shape == (1, OBSERVATION_SIZE)
        logits = session.run(None, {"observation": observation})[0][0]
        np.testing.assert_allclose(logits, sample["logits"], atol=1e-4)
        assert masked_action(logits, sample["mask"]) == sample["action"]
