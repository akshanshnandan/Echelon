"""Published CEM v2 scores must match complete development battle rows."""

import json
import shutil
from pathlib import Path

import pytest

from echelon.command_research.registry_advanced import ROOT
from echelon.command_research.summarize_cem_v2 import summarize


def test_cem_v2_summary_matches_published_and_rejects_tampered_score(tmp_path: Path):
    if not (ROOT / "runs/command_cem_v2_seed0/latest.json").is_file():
        pytest.skip("Full local CEM battle rows are intentionally not distributed")
    actual = summarize(ROOT / "runs")
    published = json.loads((ROOT / "docs/command_cem_v2_development_v1.json").read_text(encoding="utf-8"))
    assert actual == published
    assert sum(row["simulation_episodes"] for row in actual["runs"]) == 4608
    for seed in range(3):
        source = ROOT / "runs" / f"command_cem_v2_seed{seed}"
        target = tmp_path / f"command_cem_v2_seed{seed}"
        target.mkdir()
        for name in ("latest.json", "development_evaluation.json"):
            shutil.copy2(source / name, target / name)
    path = tmp_path / "command_cem_v2_seed0" / "development_evaluation.json"
    tampered = json.loads(path.read_text(encoding="utf-8"))
    tampered["summary"]["balanced"]["score"] = 1.0
    path.write_text(json.dumps(tampered), encoding="utf-8")
    with pytest.raises(ValueError, match="score differs"):
        summarize(tmp_path)


def test_published_cem_v2_budget_and_scores_are_internally_consistent():
    published = json.loads((ROOT / "docs/command_cem_v2_development_v1.json").read_text(encoding="utf-8"))
    assert len(published["runs"]) == 3
    assert all(row["completed_generations"] == 8 and row["objective_evaluations"] == 128
               and row["simulation_episodes"] == 1536 for row in published["runs"])
    for personality, comparison in published["comparisons"].items():
        scores = [row["development_scores"][personality] for row in published["runs"]]
        assert comparison["scores_by_run"] == scores
        assert comparison["mean_score"] == pytest.approx(sum(scores) / 3)
