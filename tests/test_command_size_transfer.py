import json
from pathlib import Path

import pytest

from echelon.command_research.scenario_plan import load_manifest
from echelon.command_research.size_transfer import SIZE_TRANSFER_SEED_START, cases, evaluate
from echelon.command_research.summarize_size_transfer import summarize


def test_transfer_cases_use_legal_disjoint_explicit_simulator_seeds():
    manifest = load_manifest()
    rows = list(cases(size="field", count=3))
    assert len(rows) == 24
    assert {row["simulator_seed"] for row in rows} == set(range(SIZE_TRANSFER_SEED_START,
                                                                  SIZE_TRANSFER_SEED_START + 3))
    assert all(len(row["roster"]) == 8 for row in rows)
    assert {row["army"] for row in rows} == {"Blue", "Red"}
    assert set(range(manifest["reserved_final"]["simulator_seed_start"],
                     manifest["reserved_final"]["simulator_seed_stop"])).isdisjoint(
                         row["simulator_seed"] for row in rows)
    with pytest.raises(ValueError):
        list(cases(size="grand", count=1))


def test_untrained_smoke_checkpoint_runs_deterministic_field_transfer(tmp_path: Path):
    from sb3_contrib import MaskablePPO
    from echelon.command_research.env import CommandEnv

    model = MaskablePPO("MlpPolicy", CommandEnv(), seed=5, n_steps=64, batch_size=64, device="cpu")
    checkpoint = tmp_path / "policy.zip"
    model.save(checkpoint)
    first = evaluate(checkpoint, size="field", count=1)
    second = evaluate(checkpoint, size="field", count=1)
    assert first["battles"] == second["battles"]
    assert first["summary"]["battles"] == 8
    assert first["summary"]["invalid_actions"] == 0
    assert first["compatibility_status"].startswith("experimental transfer")


def test_transfer_summary_rejects_missing_mirrored_case(tmp_path: Path):
    for distribution in ("fixed", "mixed"):
        for size in ("skirmish", "field"):
            rows = [{"simulator_seed": case["simulator_seed"], "map": case["map"],
                     "roster_index": case["roster_index"], "army": case["army"],
                     "score": 0.5, "invalid_actions": 0}
                    for case in cases(size=size, count=1)]
            for opponent in ("balanced", "aggressive", "defensive"):
                payload = {"schema_version": 1, "scenario_pool": "experimental-size-transfer-v1",
                           "evaluation_size": size, "training_size": "skirmish",
                           "opponent": opponent, "reserved_final_test_opened": False,
                           "simulator_seeds": [SIZE_TRANSFER_SEED_START],
                           "checkpoint_sha256": distribution, "battles": rows,
                           "summary": {"score": 0.5, "decisions": 8, "wall_seconds": 1.0}}
                (tmp_path / f"{distribution}-{size}-{opponent}.json").write_text(json.dumps(payload))
    result = summarize(tmp_path, count=1)
    assert result["total_battles"] == len(result["battles"]) == 96
    damaged = tmp_path / "mixed-field-balanced.json"
    payload = json.loads(damaged.read_text())
    payload["battles"].pop()
    damaged.write_text(json.dumps(payload))
    with pytest.raises(ValueError, match="coverage"):
        summarize(tmp_path, count=1)
