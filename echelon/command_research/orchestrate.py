"""Run bounded, resumable Command PPO milestones and development evaluations."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
from pathlib import Path
from time import perf_counter

from .evaluate import evaluate
from .train import directory_mb, train


DEFAULT_PLAN = Path(__file__).resolve().parents[2] / "docs/command_advanced_experiments_v1.json"


def digest(path: Path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _write_json(path: Path, value):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2), encoding="utf-8")
    os.replace(temporary, path)


def _plan(path: Path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("schema_version") != 1 or data.get("scenario_pool") != "training-v2":
        raise ValueError("Unsupported advanced experiment plan")
    targets = data.get("targets")
    if (not isinstance(targets, list) or not targets or any(not isinstance(t, int) or
            t < 64 or t % 64 for t in targets) or targets != sorted(set(targets))):
        raise ValueError("Invalid PPO milestone targets")
    runs = data.get("runs")
    if not isinstance(runs, list) or not runs or len({r.get("id") for r in runs}) != len(runs):
        raise ValueError("Experiment IDs must be unique")
    for run in runs:
        if (not isinstance(run.get("id"), str) or not run["id"].isascii() or
                not run["id"].replace("-", "").replace("_", "").isalnum() or
                not isinstance(run.get("network_seed"), int) or
                not isinstance(run.get("scenario_seed"), int) or
                run.get("opponent") not in ("balanced", "mixture") or
                run.get("architecture") not in ("mlp", "entity") or
                run.get("action_version", 1) not in (1, 2) or
                run.get("reward_version", 1) not in (1, 2)):
            raise ValueError("Invalid advanced experiment configuration")
    return data


def run_plan(*, plan_path: Path = DEFAULT_PLAN, output_root: Path,
             through: int, max_total_minutes=60.0, max_stage_minutes=12.0,
             max_memory_mb=4096.0, max_disk_mb=80.0, eval_seeds=20,
             torch_threads=1):
    plan_path = Path(plan_path)
    plan = _plan(plan_path)
    if through not in plan["targets"] or not 1 <= eval_seeds <= 20:
        raise ValueError("Requested milestone or development seed count is invalid")
    if min(max_total_minutes, max_stage_minutes, max_memory_mb, max_disk_mb) <= 0:
        raise ValueError("Resource limits must be positive")
    output_root = Path(output_root)
    output_root.mkdir(parents=True, exist_ok=True)
    pinned = output_root / "plan_sha256.txt"
    plan_sha = digest(plan_path)
    if pinned.exists() and pinned.read_text(encoding="ascii").strip() != plan_sha:
        raise ValueError("Experiment plan changed in an existing output directory")
    if not pinned.exists():
        pinned.write_text(plan_sha + "\n", encoding="ascii")
    started = perf_counter()
    progress = {"schema_version": 1, "plan_sha256": plan_sha,
                "requested_through": through, "runs": []}
    for run in plan["runs"]:
        output = output_root / run["id"]
        row = {"experiment_id": run["id"], "milestones": []}
        progress["runs"].append(row)
        for target in plan["targets"]:
            if target > through:
                break
            remaining_minutes = max_total_minutes - (perf_counter() - started) / 60
            if remaining_minutes <= 0:
                row["status"] = "total_runtime_limit"
                _write_json(output_root / "orchestrator_progress.json", progress)
                return progress
            metadata_path = output / "metadata.json"
            metadata = json.loads(metadata_path.read_text(encoding="utf-8")) if metadata_path.is_file() else None
            if metadata is not None and (metadata["experiment_id"] != run["id"] or
                                         metadata["seed"] != run["network_seed"] or
                                         metadata["scenario_seed"] != run["scenario_seed"] or
                                         metadata["opponent"] != run["opponent"] or
                                         metadata["architecture"] != run["architecture"] or
                                         metadata["action_version"] != run.get("action_version", 1) or
                                         metadata.get("reward_version", 1) != run.get("reward_version", 1)):
                raise ValueError("Stored experiment metadata differs from the pinned plan")
            completed = metadata["completed_steps"] if metadata else 0
            if completed < target:
                metadata = train(output=output, seed=run["network_seed"],
                                 scenario_seed=run["scenario_seed"],
                                 experiment_id=run["id"], architecture=run["architecture"],
                                 opponent=run["opponent"], steps=target-completed,
                                 action_version=run.get("action_version", 1),
                                 reward_version=run.get("reward_version", 1),
                                 resume=output / "train_final.zip" if metadata else None,
                                 max_steps=target, max_minutes=min(max_stage_minutes, remaining_minutes),
                                 max_memory_mb=max_memory_mb, max_disk_mb=max_disk_mb,
                                 checkpoint_steps=2048 if target >= 2048 else 64,
                                 torch_threads=torch_threads)
            if metadata["completed_steps"] < target:
                row["status"] = metadata["termination_reason"]
                row["completed_steps"] = metadata["completed_steps"]
                _write_json(output_root / "orchestrator_progress.json", progress)
                return progress
            frozen = output / f"milestone_{target}.zip"
            frozen_metadata = output / f"milestone_{target}.json"
            final_path = output / "train_final.zip"
            if metadata["completed_steps"] > target and (not frozen.exists() or not frozen_metadata.exists()):
                raise ValueError("Earlier milestone artifact is missing from a continued run")
            if not frozen.exists():
                temporary = frozen.with_suffix(".zip.tmp")
                shutil.copyfile(final_path, temporary)
                os.replace(temporary, frozen)
            checkpoint_sha = digest(frozen)
            if not frozen_metadata.exists():
                if checkpoint_sha != metadata["checkpoint_sha256"]:
                    raise ValueError("Frozen milestone checkpoint hash differs from training metadata")
                _write_json(frozen_metadata, {"steps": target, "checkpoint_sha256": checkpoint_sha,
                                              "completed_episodes": metadata["episodes"],
                                              "training_wall_seconds": metadata["wall_seconds"]})
            milestone_metadata = json.loads(frozen_metadata.read_text(encoding="utf-8"))
            if milestone_metadata["checkpoint_sha256"] != checkpoint_sha or milestone_metadata["steps"] != target:
                raise ValueError("Frozen milestone metadata is invalid")
            evaluations = {}
            for personality in ("balanced", "aggressive", "defensive"):
                if (perf_counter() - started) / 60 >= max_total_minutes:
                    row["status"] = "total_runtime_limit"
                    _write_json(output_root / "orchestrator_progress.json", progress)
                    return progress
                path = output / f"development_{target}_{personality}.json"
                if path.is_file():
                    result = json.loads(path.read_text(encoding="utf-8"))
                    if result.get("checkpoint_sha256") != checkpoint_sha or result.get("seeds") != list(range(eval_seeds)):
                        raise ValueError("Stored development evaluation has different provenance")
                else:
                    result = evaluate(frozen, seeds=range(eval_seeds), opponent=personality,
                                      scenario_pool="development-v1",
                                      action_version=run.get("action_version", 1))
                    result.update({"experiment_id": run["id"], "milestone_steps": target,
                                   "checkpoint_sha256": checkpoint_sha})
                    _write_json(path, result)
                if directory_mb(output) > max_disk_mb:
                    raise RuntimeError("Advanced experiment artifacts exceeded disk limit")
                evaluations[personality] = result["summary"]["score"]
            row["milestones"].append({"steps": target, "checkpoint_sha256": checkpoint_sha,
                                      "development_scores": evaluations,
                                      "completed_episodes": milestone_metadata["completed_episodes"],
                                      "training_wall_seconds": sum(segment["wall_seconds"] for segment in metadata["segments"]
                                                                   if segment["end_steps"] <= target)})
            _write_json(output_root / "orchestrator_progress.json", progress)
        row["status"] = "completed_requested_milestones"
    _write_json(output_root / "orchestrator_progress.json", progress)
    return progress


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", dest="plan_path", type=Path, default=DEFAULT_PLAN)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--through", type=int, default=25_024)
    parser.add_argument("--max-total-minutes", type=float, default=60)
    parser.add_argument("--max-stage-minutes", type=float, default=12)
    parser.add_argument("--max-memory-mb", type=float, default=4096)
    parser.add_argument("--max-disk-mb", type=float, default=80)
    parser.add_argument("--eval-seeds", type=int, default=20)
    parser.add_argument("--torch-threads", type=int, default=1)
    args = parser.parse_args()
    result = run_plan(**vars(args))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
