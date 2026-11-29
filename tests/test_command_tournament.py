import csv

from echelon.command_research.tournament import agent_factories, export_csv, round_robin


def test_matched_round_robin_and_csv(tmp_path):
    factories = agent_factories(["balanced", "defensive"])
    result = round_robin(factories, seeds=range(1), maps=("open_field",),
                         rosters=(("infantry", "infantry", "cavalry", "artillery"),),
                         record_dir=tmp_path / "records")
    assert len(result["battles"]) == 2
    assert result["matrix"]["balanced"]["defensive"]["battles"] == 2
    assert result["matrix"]["defensive"]["balanced"]["score"] == 1 - result["matrix"]["balanced"]["defensive"]["score"]
    assert len(list((tmp_path / "records").glob("*.json"))) == 2
    path = tmp_path / "results.csv"
    export_csv(result, path)
    with path.open(newline="") as file:
        rows = list(csv.DictReader(file))
    assert len(rows) == 2
    assert {row["blue"] for row in rows} == {"balanced", "defensive"}
