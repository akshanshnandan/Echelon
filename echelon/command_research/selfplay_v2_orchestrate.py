"""Run hash-pinned multi-seed self-play and idempotent development evaluations."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from random import Random
from time import perf_counter

from .arena import ppo_agent, run_battle
from .baselines import ROSTERS
from .evaluate import evaluate
from .scenario_plan import simulator_seed_for_reset
from .selfplay_v2 import SELFPLAY_INDEX_START, digest, train_selfplay_v2, write_json


DEFAULT_PLAN = Path(__file__).resolve().parents[2] / "docs/command_selfplay_v2_experiments.json"


def evaluate_candidate_panel(checkpoint: Path, opponent_checkpoint: Path, *, seeds=range(10)):
    """Same one-command budget, simultaneous choice, mirrored sides and scenarios."""
    agent = ppo_agent(checkpoint, "selfplay-policy")
    opponent = ppo_agent(opponent_checkpoint, "frozen-comparator")
    rows = []
    for seed in seeds:
        simulator_seed = simulator_seed_for_reset(seed)
        for map_name in ("open_field", "ridge_forest"):
            for roster in ROSTERS:
                for side in ("Blue", "Red"):
                    blue, red = (agent, opponent) if side == "Blue" else (opponent, agent)
                    record = run_battle(blue, red, seed=simulator_seed, map_name=map_name,
                                        blue_roster=roster, red_roster=roster,
                                        simultaneous_candidates=True)
                    final = record["final"]
                    rows.append({"seed": seed, "simulator_seed": simulator_seed,
                                 "map": map_name, "roster": list(roster), "army": side,
                                 "winner": final["winner"], "reason": final["reason"],
                                 "score": 0.5 if final["winner"] is None else
                                          1.0 if final["winner"] == side else 0.0,
                                 "ticks": final["tick"],
                                 "decision_counts": record["decision_counts"],
                                 "inference_ms_mean": record["inference_ms_mean"][side]})
    seeds = list(seeds)
    seed_scores = [sum(row["score"] for row in rows if row["seed"] == seed) / 8
                   for seed in seeds]
    rng = Random("selfplay-v2-candidate-panel-seed-bootstrap")
    samples = sorted(sum(rng.choices(seed_scores, k=len(seed_scores))) / len(seed_scores)
                     for _ in range(2000))
    return {"schema_version": 1, "scenario_pool": "development-v1",
            "decision_order": "simultaneous_choice_blue_then_red_apply",
            "command_budget": "one_candidate_per_army_every_30_ticks",
            "seeds": seeds, "checkpoint_sha256": digest(checkpoint),
            "opponent_sha256": digest(opponent_checkpoint),
            "summary": {"battles": len(rows), "score": sum(row["score"] for row in rows) / len(rows),
                        "score_ci95_seed_bootstrap": [samples[49], samples[1949]],
                        "wins": sum(row["score"] == 1 for row in rows),
                        "draws": sum(row["score"] == 0.5 for row in rows),
                        "losses": sum(row["score"] == 0 for row in rows)},
            "battles": rows}


def run_plan(*, plan_path: Path = DEFAULT_PLAN, output_root: Path,
             max_total_minutes=45.0, max_run_minutes=15.0, max_stage_minutes=10.0,
             max_memory_mb=4096.0, max_disk_mb=160.0, eval_seeds=20,
             headtohead_seeds=10,
             torch_threads=1):
    plan_path, output_root = Path(plan_path), Path(output_root)
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    runs = plan.get("runs", [])
    steps = plan.get("steps_per_stage")
    if (plan.get("schema_version") != 2 or plan.get("scenario_pool") != "training-v2" or
            plan.get("scenario_index_start") != SELFPLAY_INDEX_START or
            not isinstance(plan.get("stages"), int) or not 1 <= plan["stages"] <= 4 or
            not isinstance(steps, int) or not 64 <= steps <= 50_000 or steps % 64 or
            not 1 <= len(runs) <= 3 or len({run["id"] for run in runs}) != len(runs) or
            not 1 <= eval_seeds <= 20 or not 1 <= headtohead_seeds <= 20 or
            min(max_total_minutes, max_run_minutes, max_stage_minutes,
                max_memory_mb, max_disk_mb) <= 0):
        raise ValueError("Unsupported or unbounded self-play plan")
    independent = Path(plan["independent_checkpoint"])
    if digest(independent) != plan["independent_sha256"]:
        raise ValueError("Independent PPO checkpoint differs from the pinned plan")
    for run in plan["runs"]:
        if digest(Path(run["start_checkpoint"])) != run["start_sha256"]:
            raise ValueError(f"Starting PPO checkpoint differs from pinned plan: {run['id']}")
    output_root.mkdir(parents=True, exist_ok=True)
    pin = output_root / "plan_sha256.txt"
    plan_hash = digest(plan_path)
    if pin.exists() and pin.read_text(encoding="ascii").strip() != plan_hash:
        raise ValueError("Self-play plan changed within an existing output directory")
    if not pin.exists():
        pin.write_text(plan_hash + "\n", encoding="ascii")
    started = perf_counter()
    progress = {"schema_version": 2, "plan_sha256": plan_hash,
                "eval_seeds": list(range(eval_seeds)),
                "headtohead_seeds": list(range(headtohead_seeds)), "runs": []}
    progress_path = output_root / "orchestrator_progress.json"
    for run in plan["runs"]:
        remaining = max_total_minutes - (perf_counter() - started) / 60
        if remaining <= 0:
            progress["status"] = "total_runtime_limit"
            write_json(progress_path, progress)
            return progress
        output = output_root / run["id"]
        trained = train_selfplay_v2(
            start_checkpoint=Path(run["start_checkpoint"]),
            independent_checkpoint=independent, output=output,
            experiment_id=run["id"], stages=plan["stages"],
            steps_per_stage=plan["steps_per_stage"],
            scenario_seed=plan["scenario_seed"],
            opponent_seed=plan["opponent_seed"], max_history=plan["max_history"],
            max_total_minutes=min(max_run_minutes, remaining),
            max_stage_minutes=max_stage_minutes, max_memory_mb=max_memory_mb,
            max_disk_mb=max_disk_mb, torch_threads=torch_threads)
        row = {"id": run["id"], "status": trained["status"] if "status" in trained else "interrupted",
               "stages": []}
        progress["runs"].append(row)
        for stage in trained["stages"]:
            number = stage["stage"]
            checkpoint = output / f"stage_{number}.zip"
            if digest(checkpoint) != stage["checkpoint_sha256"]:
                raise ValueError("Self-play completed checkpoint hash differs")
            scores = {}
            for personality in ("balanced", "aggressive", "defensive"):
                if (perf_counter() - started) / 60 >= max_total_minutes:
                    progress["status"] = "total_runtime_limit"
                    write_json(progress_path, progress)
                    return progress
                path = output / f"development_stage{number}_{personality}.json"
                if path.exists():
                    result = json.loads(path.read_text(encoding="utf-8"))
                    if (result.get("checkpoint_sha256") != stage["checkpoint_sha256"] or
                            result.get("seeds") != list(range(eval_seeds)) or
                            result.get("scenario_pool") != "development-v1"):
                        raise ValueError("Existing self-play evaluation provenance differs")
                else:
                    result = evaluate(checkpoint, seeds=range(eval_seeds),
                                      opponent=personality, scenario_pool="development-v1")
                    result.update({"experiment_id": run["id"], "stage": number,
                                   "checkpoint_sha256": stage["checkpoint_sha256"]})
                    write_json(path, result)
                scores[personality] = result["summary"]["score"]
            candidate_scores = {}
            for label, comparator in (("source", Path(run["start_checkpoint"])),
                                      ("independent", independent)):
                if (perf_counter() - started) / 60 >= max_total_minutes:
                    progress["status"] = "total_runtime_limit"
                    write_json(progress_path, progress)
                    return progress
                path = output / f"development_stage{number}_vs_{label}.json"
                if path.exists():
                    result = json.loads(path.read_text(encoding="utf-8"))
                    if (result.get("checkpoint_sha256") != stage["checkpoint_sha256"] or
                            result.get("opponent_sha256") != digest(comparator) or
                            result.get("seeds") != list(range(headtohead_seeds))):
                        raise ValueError("Existing self-play candidate comparison differs")
                else:
                    result = evaluate_candidate_panel(checkpoint, comparator,
                                                      seeds=range(headtohead_seeds))
                    write_json(path, result)
                candidate_scores[label] = result["summary"]["score"]
            row["stages"].append({"stage": number, "steps": stage["steps"],
                                  "checkpoint_sha256": stage["checkpoint_sha256"],
                                  "training_wall_seconds": stage["wall_seconds"],
                                  "episodes": stage["episodes"],
                                  "opponent_selections": stage["opponent_selections"],
                                  "development_scores": scores,
                                  "candidate_scores": candidate_scores})
            write_json(progress_path, progress)
        if row["status"] != "completed":
            progress["status"] = row["status"]
            write_json(progress_path, progress)
            return progress
    progress["status"] = "completed"
    write_json(progress_path, progress)
    return progress


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", dest="plan_path", type=Path, default=DEFAULT_PLAN)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--max-total-minutes", type=float, default=45)
    parser.add_argument("--max-run-minutes", type=float, default=15)
    parser.add_argument("--max-stage-minutes", type=float, default=10)
    parser.add_argument("--max-memory-mb", type=float, default=4096)
    parser.add_argument("--max-disk-mb", type=float, default=160)
    parser.add_argument("--eval-seeds", type=int, default=20)
    parser.add_argument("--headtohead-seeds", type=int, default=10)
    parser.add_argument("--torch-threads", type=int, default=1)
    result = run_plan(**vars(parser.parse_args()))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
