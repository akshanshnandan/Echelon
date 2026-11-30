"""Equal-budget benchmark uses comparable candidate actions on mirrored sides."""
from pathlib import Path

from echelon.command_research.equal_budget import compare


def test_candidate_only_comparison_has_mirrors_and_one_command_budget():
    root = Path(__file__).resolve().parents[1]
    result = compare(seeds=range(1),
                     cem_checkpoint=root / "docs/command_cem_checkpoint_v1.json")
    assert result["comparison_type"] == "equal_candidate_command_budget_v1"
    assert result["decision_order"] == "simultaneous_choice_blue_then_red_apply"
    assert len(result["battles"]) == 6 * 2 * 2 * 2
    assert set(result["agents"]) == {"uniform", "weighted", "candidate_heuristic", "cem"}
    for row in result["battles"]:
        assert all(row["command_counts"][army] <= row["decision_counts"][army]
                   for army in ("Blue", "Red"))
    for pair in {tuple(sorted((row["first"], row["second"]))) for row in result["battles"]}:
        for map_name in ("open_field", "ridge_forest"):
            for roster in result["rosters"]:
                mirrored = [row for row in result["battles"] if
                            (row["first"], row["second"]) == pair and row["map"] == map_name and
                            row["roster"] == roster]
                assert len(mirrored) == 2
                assert {row["assignments"][pair[0]] for row in mirrored} == {"Blue", "Red"}
