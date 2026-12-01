import json
from pathlib import Path

import pytest

from echelon.command_research.selfplay_v2_export import _seed_scores


def test_published_selfplay_artifacts_are_complete_and_match_browser_copies():
    root = Path(__file__).resolve().parents[1]
    for name in ("selfplay_v2_curves_v1.json", "selfplay_v2_battles_v1.json"):
        source = root / "docs" / f"command_{name}"
        assert source.read_bytes() == (root / "web/public/research" / name).read_bytes()
    summary = json.loads((root / "docs/command_selfplay_v2_curves_v1.json").read_text())
    battles = json.loads((root / "docs/command_selfplay_v2_battles_v1.json").read_text())
    assert len(summary["runs"]) == 3
    assert all(len(run["stages"]) == 2 for run in summary["runs"])
    assert len(summary["comparisons"]) == 10
    assert summary["scenario_pool"] == "development-v1"
    assert summary["reserved_final_test_opened"] is False
    assert len(battles["battles"]) == 3840


def test_selfplay_export_requires_mirrored_unique_battle_rows():
    rows = [{"seed": 0, "map": map_name, "roster": [roster], "army": army,
             "score": 1.0 if army == "Blue" else 0.0,
             "winner": "Blue", "decision_counts": {"Blue": 3, "Red": 3}}
            for map_name in ("open_field", "ridge_forest")
            for roster in ("infantry", "cavalry") for army in ("Blue", "Red")]
    result = {"seeds": [0], "battles": rows, "summary": {"score": 0.5}}
    assert _seed_scores(result, candidate=True) == [0.5]
    rows[0]["map"] = "ridge_forest"
    with pytest.raises(ValueError, match="mirrored"):
        _seed_scores(result, candidate=True)
