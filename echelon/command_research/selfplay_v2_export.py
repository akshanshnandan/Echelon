"""Verify and export browser-safe self-play curves and battle-level evidence."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from random import Random

from .selfplay_v2 import digest


def _read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _seed_scores(result: dict, *, candidate: bool):
    seeds = result["seeds"]
    rows = result["battles"]
    if len(seeds) != len(set(seeds)) or len(rows) != 8 * len(seeds):
        raise ValueError("Self-play evaluation seed or battle count differs")
    seed_scores = []
    for seed in seeds:
        battles = [row for row in rows if row["seed"] == seed]
        configurations = {(row["map"], tuple(row["roster"]), row["army"])
                          for row in battles}
        if len(battles) != 8 or len(configurations) != 8:
            raise ValueError("Self-play deployment seed lacks eight mirrored configurations")
        for row in battles:
            expected = 0.5 if row["winner"] is None else 1.0 if row["winner"] == row["army"] else 0.0
            observed = row["score"] if candidate else (row["reward"] + 1) / 2
            if observed != expected:
                raise ValueError("Self-play battle outcome or reward differs")
            if candidate and row["decision_counts"]["Blue"] != row["decision_counts"]["Red"]:
                raise ValueError("Candidate opponents received unequal decision opportunities")
        scores = ([row["score"] for row in battles] if candidate else
                  [(row["reward"] + 1) / 2 for row in battles])
        seed_scores.append(sum(scores) / 8)
    if abs(sum(seed_scores) / len(seed_scores) - result["summary"]["score"]) > 1e-10:
        raise ValueError("Self-play battle rows differ from published score")
    return seed_scores


def export(root: Path):
    root = Path(root)
    progress = _read(root / "orchestrator_progress.json")
    if progress.get("schema_version") != 2 or progress.get("status") != "completed" or len(progress["runs"]) != 3:
        raise ValueError("Self-play experiment is incomplete")
    plan = _read(Path(__file__).resolve().parents[2] / "docs/command_selfplay_v2_experiments.json")
    if digest(Path(__file__).resolve().parents[2] / "docs/command_selfplay_v2_experiments.json") != progress["plan_sha256"]:
        raise ValueError("Self-play plan hash differs from completed run")
    comparisons = {}
    runs = []
    battle_rows = []
    for row in progress["runs"]:
        run_dir = root / row["id"]
        plan_run = next((item for item in plan["runs"] if item["id"] == row["id"]), None)
        if plan_run is None or len(row["stages"]) != plan["stages"]:
            raise ValueError("Self-play run or stages differ from pinned plan")
        stages = []
        for item in row["stages"]:
            number = item["stage"]
            checkpoint = run_dir / f"stage_{number}.zip"
            checkpoint_sha = digest(checkpoint)
            stage_meta = _read(run_dir / f"stage_{number}.json")
            if (checkpoint_sha != item["checkpoint_sha256"] or
                    checkpoint_sha != stage_meta["checkpoint_sha256"] or
                    stage_meta["steps"] != item["steps"] or
                    not stage_meta["reload_prediction_matches"]):
                raise ValueError("Self-play stage checkpoint or metadata differs")
            scores = {}
            for personality in ("balanced", "aggressive", "defensive"):
                result = _read(run_dir / f"development_stage{number}_{personality}.json")
                if (result.get("checkpoint_sha256") != checkpoint_sha or
                        result.get("seeds") != progress["eval_seeds"] or
                        result.get("scenario_pool") != "development-v1" or
                        result["summary"]["score"] != item["development_scores"][personality]):
                    raise ValueError("Self-play scripted evaluation provenance differs")
                by_seed = _seed_scores(result, candidate=False)
                comparisons.setdefault((number, "scripted", personality), []).append(by_seed)
                scores[personality] = result["summary"]["score"]
                battle_rows.extend({"run_id": row["id"], "stage": number,
                                    "opponent_kind": "scripted", "opponent": personality,
                                    **battle} for battle in result["battles"])
            candidate_scores = {}
            for label, opponent_sha in (("source", plan_run["start_sha256"]),
                                        ("independent", plan["independent_sha256"])):
                result = _read(run_dir / f"development_stage{number}_vs_{label}.json")
                if (result.get("checkpoint_sha256") != checkpoint_sha or
                        result.get("opponent_sha256") != opponent_sha or
                        result.get("seeds") != progress["headtohead_seeds"] or
                        result.get("decision_order") != "simultaneous_choice_blue_then_red_apply" or
                        result["summary"]["score"] != item["candidate_scores"][label]):
                    raise ValueError("Self-play candidate comparison provenance differs")
                by_seed = _seed_scores(result, candidate=True)
                comparisons.setdefault((number, "candidate", label), []).append(by_seed)
                candidate_scores[label] = result["summary"]["score"]
                battle_rows.extend({"run_id": row["id"], "stage": number,
                                    "opponent_kind": "candidate", "opponent": label,
                                    **battle} for battle in result["battles"])
            stages.append({"stage": number, "steps": stage_meta["steps"],
                           "checkpoint_sha256": checkpoint_sha,
                           "training_wall_seconds": stage_meta["wall_seconds"],
                           "episodes": stage_meta["episodes"],
                           "allocations": stage_meta["allocations"],
                           "invalid_actions": stage_meta["invalid_actions"],
                           "peak_observed_memory_mb": stage_meta["peak_observed_memory_mb"],
                           "opponent_selections": stage_meta["opponent_selections"],
                           "rollouts": stage_meta["rollouts"],
                           "scripted_scores": scores, "candidate_scores": candidate_scores})
        runs.append({"id": row["id"], "source_sha256": plan_run["start_sha256"],
                     "independent_sha256": plan["independent_sha256"], "stages": stages})
    summaries = []
    for (stage, kind, opponent), by_run in sorted(comparisons.items()):
        if len(by_run) != 3 or len({len(values) for values in by_run}) != 1:
            raise ValueError("Self-play independent runs or evaluation seeds differ")
        run_scores = [sum(values) / len(values) for values in by_run]
        rng = Random(f"selfplay-v2-{stage}-{kind}-{opponent}")
        samples = sorted(sum(sum(rng.choices(run, k=len(run))) / len(run)
                             for run in rng.choices(by_run, k=3)) / 3
                         for _ in range(2000))
        summaries.append({"stage": stage, "opponent_kind": kind,
                          "opponent": opponent, "network_seeds": 3,
                          "deployment_seeds": len(by_run[0]),
                          "scores_by_run": run_scores,
                          "mean_score": sum(run_scores) / 3,
                          "score_ci95_hierarchical_bootstrap": [samples[49], samples[1949]]})
    summary = {"schema_version": 1, "plan_sha256": progress["plan_sha256"],
               "scenario_pool": "development-v1", "reserved_final_test_opened": False,
               "training_scenario_index_start": plan["scenario_index_start"],
               "steps_per_stage": plan["steps_per_stage"],
               "source_steps": runs[0]["stages"][0]["steps"] - plan["steps_per_stage"],
               "runs": runs, "comparisons": summaries}
    battles = {"schema_version": 1, "plan_sha256": progress["plan_sha256"],
               "scenario_pool": "development-v1", "battles": battle_rows}
    return summary, battles


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-root", type=Path, required=True)
    parser.add_argument("--summary-output", type=Path, required=True)
    parser.add_argument("--battles-output", type=Path, required=True)
    args = parser.parse_args()
    summary, battles = export(args.run_root)
    for path, value in ((args.summary_output, summary), (args.battles_output, battles)):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, separators=(",", ":")), encoding="utf-8")
    print(f"Exported {len(summary['runs'])} self-play runs and {len(battles['battles'])} verified battle rows")


if __name__ == "__main__":
    main()
