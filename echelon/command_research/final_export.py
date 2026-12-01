"""Verify and summarize the hash-frozen reserved Command v4 evaluation."""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from random import Random

from .final_test import DEFAULT_FREEZE, scenarios, validate_freeze
from .selfplay_v2 import digest


def _interval(by_run: list[list[float]], key: str):
    if len(by_run) != 3 or any(len(run) != 20 for run in by_run):
        raise ValueError("Final interval requires three independent runs and 20 deployment seeds")
    rng = Random(f"command-final-v1:{key}")
    draws = sorted(sum(sum(rng.choices(run, k=20)) / 20
                       for run in rng.choices(by_run, k=3)) / 3
                   for _ in range(5000))
    return [draws[124], draws[4874]]


def _score(rows):
    if not rows:
        raise ValueError("Empty final-test subgroup")
    return sum(row["score"] for row in rows) / len(rows)


def _validate_row(row, model, scenario, index):
    if (row["index"] != index or row["scenario"] != scenario or
            row["model_id"] != model["id"] or row["checkpoint_sha256"] != model["sha256"] or
            row["winner"] not in ("Blue", "Red", None) or
            row["reason"] not in ("objective", "elimination", "time_limit") or
            row["score"] != (0.5 if row["winner"] is None else
                             1.0 if row["winner"] == scenario["agent_army"] else 0.0) or
            not 0 < row["ticks"] <= 5400 or row["decisions"] <= 0 or
            row["invalid_actions"] < 0 or
            not math.isfinite(row["inference_ms_per_decision"]) or
            row["inference_ms_per_decision"] < 0 or
            any(not isinstance(row["final_routing_count"].get(army), int) or
                row["final_routing_count"][army] < 0 or
                not math.isfinite(row["final_mean_morale"].get(army, float("nan")))
                for army in ("Blue", "Red"))):
        raise ValueError("Final-test battle row or outcome differs from freeze")


def export(root: Path, freeze_path: Path = DEFAULT_FREEZE):
    root = Path(root)
    plan = validate_freeze(freeze_path)
    freeze_sha = digest(Path(freeze_path))
    if (root / "freeze_sha256.txt").read_text(encoding="ascii").strip() != freeze_sha:
        raise ValueError("Final-test output freeze pin differs")
    progress = json.loads((root / "progress.json").read_text(encoding="utf-8"))
    if (progress.get("status") != "completed" or progress.get("freeze_sha256") != freeze_sha or
            len(progress.get("models", [])) != len(plan["models"]) or
            len({item["id"] for item in progress["models"]}) != len(plan["models"])):
        raise ValueError("Reserved evaluation is incomplete")
    scenario_grid = scenarios(plan)
    all_rows = []
    models = []
    grouped = {group: {opponent: [] for opponent in plan["scripted_opponents"]}
               for group in ("fixed", "mixed", "cem")}
    for model in plan["models"]:
        rows = [json.loads(line) for line in (root / f"{model['id']}.jsonl").read_text(encoding="utf-8").splitlines()]
        if len(rows) != len(scenario_grid):
            raise ValueError("Final-test model has incomplete scenario grid")
        for index, row in enumerate(rows):
            _validate_row(row, model, scenario_grid[index], index)
        completed = {item["id"]: item["completed"] for item in progress["models"]}
        if completed.get(model["id"]) != len(rows):
            raise ValueError("Final-test progress and ledger differ")
        by_opponent = {}
        for opponent in plan["scripted_opponents"]:
            subset = [row for row in rows if row["scenario"]["opponent"] == opponent]
            if len(subset) != 320:
                raise ValueError("Final-test scripted opponent grid differs")
            by_seed = []
            for simulator_seed in range(plan["simulator_seed_start"],
                                        plan["simulator_seed_start"] + plan["simulator_seed_count"]):
                seed_rows = [row for row in subset if row["scenario"]["simulator_seed"] == simulator_seed]
                if len(seed_rows) != 16:
                    raise ValueError("Final-test deployment seed lacks sixteen configurations")
                by_seed.append(_score(seed_rows))
            grouped[model["group"]][opponent].append(by_seed)
            by_opponent[opponent] = {"score": _score(subset),
                                     "wins": sum(row["score"] == 1 for row in subset),
                                     "draws": sum(row["score"] == 0.5 for row in subset),
                                     "losses": sum(row["score"] == 0 for row in subset),
                                     "score_by_simulator_seed": by_seed}
        models.append({"id": model["id"], "group": model["group"],
                       "training_seed": model["training_seed"],
                       "checkpoint_sha256": model["sha256"], "battles": len(rows),
                       "by_opponent": by_opponent,
                       "by_map": {name: _score([row for row in rows if row["scenario"]["map_name"] == name])
                                  for name in plan["maps"]},
                       "by_friendly_roster": {"/".join(roster): _score([row for row in rows if row["scenario"]["roster"] == roster])
                                              for roster in plan["friendly_rosters"]},
                       "by_enemy_roster": {"/".join(roster): _score([row for row in rows if row["scenario"]["enemy_roster"] == roster])
                                           for roster in plan["enemy_rosters"]},
                       "objective_outcomes": sum(row["reason"] == "objective" for row in rows),
                       "elimination_outcomes": sum(row["reason"] == "elimination" for row in rows),
                       "time_limit_outcomes": sum(row["reason"] == "time_limit" for row in rows),
                       "mean_ticks": sum(row["ticks"] for row in rows) / len(rows),
                       "mean_decisions": sum(row["decisions"] for row in rows) / len(rows),
                       "invalid_actions": sum(row["invalid_actions"] for row in rows),
                       "mean_inference_ms_per_decision": sum(row["inference_ms_per_decision"] for row in rows) / len(rows),
                       "mean_final_routing_count": sum(row["final_routing_count"][row["scenario"]["agent_army"]]
                                                       for row in rows) / len(rows),
                       "mean_final_morale": sum(row["final_mean_morale"][row["scenario"]["agent_army"]]
                                                for row in rows) / len(rows)})
        all_rows.extend(rows)
    comparisons = []
    for group, opponents in grouped.items():
        for opponent, by_run in opponents.items():
            scores = [sum(seed_scores) / 20 for seed_scores in by_run]
            comparisons.append({"group": group, "opponent": opponent,
                                "training_seeds": [0, 1, 2], "simulator_seeds": 20,
                                "battles": 960, "scores_by_run": scores,
                                "mean_score": sum(scores) / 3,
                                "score_ci95_hierarchical": _interval(by_run, f"{group}:{opponent}")})
    summary = {"schema_version": 1, "freeze_sha256": freeze_sha,
               "scenario_pool": plan["scenario_pool"], "ruleset_version": 4,
               "observation_version": 1, "action_version": 1,
               "simulator_seed_start": plan["simulator_seed_start"],
               "simulator_seed_count": plan["simulator_seed_count"],
               "primary_metric": plan["primary_metric"],
               "uncertainty_method": plan["uncertainty_method"],
               "models": models, "comparisons": comparisons,
               "total_battles": len(all_rows), "runner_wall_seconds": progress["wall_seconds"]}
    battles = {"schema_version": 1, "freeze_sha256": freeze_sha,
               "scenario_pool": plan["scenario_pool"], "battles": all_rows}
    return summary, battles


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-root", type=Path, required=True)
    parser.add_argument("--freeze", type=Path, default=DEFAULT_FREEZE)
    parser.add_argument("--summary-output", type=Path, required=True)
    parser.add_argument("--battles-output", type=Path, required=True)
    args = parser.parse_args()
    summary, battles = export(args.run_root, args.freeze)
    for path, value in ((args.summary_output, summary), (args.battles_output, battles)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, separators=(",", ":")), encoding="utf-8")
    print(f"Verified {len(summary['models'])} frozen models and {summary['total_battles']} battles")


if __name__ == "__main__":
    main()
