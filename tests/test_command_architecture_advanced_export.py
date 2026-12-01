"""Paired architecture uncertainty preserves network and deployment grouping."""

import pytest
import json
from pathlib import Path

from echelon.command_research.architecture_advanced_export import _paired_interval


def test_paired_interval_uses_matched_deployment_scores():
    pairs = [([0.5] * 20, [0.25] * 20) for _ in range(3)]
    assert _paired_interval(pairs, "constant") == [0.25, 0.25]
    with pytest.raises(ValueError, match="three runs"):
        _paired_interval(pairs[:2], "incomplete")


def test_published_extended_architecture_artifacts_match_browser():
    root = Path(__file__).resolve().parents[1]
    names = ("entity_advanced_curves_v1.json", "entity_architecture_25k_v1.json",
             "entity_architecture_25k_battles_v1.json")
    for name in names:
        assert (root / "docs" / f"command_{name}").read_bytes() == (
            root / "web/public/research" / name).read_bytes()
    summary = json.loads((root / "docs/command_entity_architecture_25k_v1.json").read_text())
    battles = json.loads((root / "docs/command_entity_architecture_25k_battles_v1.json").read_text())
    assert summary["steps"] == 25024 and summary["reserved_final_test_opened"] is False
    assert len(summary["runs"]) == 3 and len(summary["comparisons"]) == 3
    assert len(battles["battles"]) == 2880
