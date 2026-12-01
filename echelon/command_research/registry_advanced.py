"""Extend the historical registry with hash-verified advanced research models."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def _read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def build_advanced_registry(root: Path = ROOT):
    docs = root / "docs"
    historical = _read(docs / "command_model_registry_v1.json")
    curves = (_read(docs / "command_advanced_curves_v1.json"),
              _read(docs / "command_action_v2_curves_v1.json"),
              _read(docs / "command_reward_shaping_curves_v1.json"),
              _read(docs / "command_entity_advanced_curves_v1.json"))
    exports = {}
    for name in ("fixed", "mixed"):
        report = _read(docs / f"command_ppo_{name}_seed1_50k_onnx_v1.json")
        artifact = root / report["onnx_path"]
        if hashlib.sha256(artifact.read_bytes()).hexdigest() != report["onnx_sha256"]:
            raise ValueError("Distributed ONNX artifact hash mismatch")
        exports[name] = report
    models = list(historical["models"])
    for model in models:
        model["local_live_opt_in"] = model["id"] == "command-ppo-b-seed1-8k"
        model["public_live_enabled"] = False
    for study in curves:
        for run in study["runs"]:
            version = run["action_version"]
            reward_version = run.get("reward_version", 1)
            entity = run.get("architecture") == "entity"
            distribution = run["opponent_distribution"]
            if distribution not in ("balanced", "mixture"):
                raise ValueError("Unknown advanced opponent distribution")
            label = ("entity-v2" if entity else "shaped" if reward_version == 2 else
                     "fixed" if distribution == "balanced" else "mixed")
            seed = run["network_seed"]
            # Preserve the published 50K actor when longer runs add checkpoints.
            milestones = ([point for point in run["milestones"] if point["steps"] >= 25024]
                          if entity else
                          [point for point in run["milestones"] if point["steps"] >= 50048]
                          if version == 1 and reward_version == 1 else
                          run["milestones"] if reward_version == 2 else run["milestones"][-1:])
            for latest in milestones:
                thousands = f"{latest['steps'] // 1000}k"
                model_id = (f"command-ppo-{label}-seed{seed}-{thousands}" if version == 1 else
                            f"command-ppo-action2-{label}-seed{seed}-{thousands}")
                export = (exports.get(label) if version == 1 and reward_version == 1 and seed == 1 and
                          latest["steps"] == 50048 else None)
                if export and export["source_sha256"] != latest["checkpoint_sha256"]:
                    raise ValueError("ONNX source checkpoint differs from research milestone")
                entry = {
                "id": model_id,
                "display_name": f"Command PPO {'action v2 ' if version == 2 else ''}{label} seed {seed} · {thousands.upper()}",
                "algorithm": "MaskablePPO", "architecture": ("shared formation encoder with masked army pooling" if entity else "MlpPolicy (64x64)"),
                "training_method": f"explicit-scenario {distribution} scripted opponent distribution; reward v{reward_version}",
                "training_decisions": latest["steps"], "training_seed": seed,
                "training_episodes": latest.get("completed_episodes") or run["completed_episodes"],
                "training_wall_seconds": latest.get("training_wall_seconds") or run["training_wall_seconds"],
                "parameter_count": run["parameter_count"],
                "checkpoint_sha256": latest["checkpoint_sha256"],
                "observation_version": 1, "action_version": version,
                "reward_version": reward_version,
                "ruleset": "Command v4", "supported_battle_sizes": ["skirmish"],
                "evaluation_provenance": "development-v1 seeds 0–19; both maps, sides, two rosters; three scripted opponents",
                "development_score": latest["development_scores"]["balanced"],
                "development_scores": latest["development_scores"],
                "inference_requirements": (["Python", "NumPy", "ONNX Runtime"] if export else
                                           ["Python", "PyTorch", "sb3-contrib", "Gymnasium"]),
                "artifact_location": f"runs/{'command_entity_advanced_v1' if entity else 'command_reward_shaping_v2' if reward_version == 2 else 'command_advanced_v1' if version == 1 else 'command_action_v2_v1'}/{run['experiment_id']}/milestone_{latest['steps']}.zip",
                "status": ["trained", "evaluated", "experimental"],
                "artifact_distributed": bool(export),
                "available_for_live_play": False,
                "local_live_opt_in": bool(export), "public_live_enabled": False,
                "known_limitations": ["4v4 training and development evaluation only",
                                      "No reserved final-test evaluation",
                                      *( ["Entity encoder underperformed the matched MLP at 25K"] if entity else [] ),
                                      *( ["Potential reward shaping is experimental"] if reward_version == 2 else [] ),
                                      *( ["Group actions affect multiple formations per decision"] if version == 2 else [] ),
                                      *( [] if export else ["Trusted local training checkpoint only"] )],
            }
                if export:
                    entry.update({"inference_artifact": export["onnx_path"],
                                  "inference_artifact_sha256": export["onnx_sha256"],
                                  "onnx_parity_battles": export["parity_battles"],
                                  "onnx_parity_decisions": export["parity_decisions"]})
                models.append(entry)
    cem = _read(docs / "command_cem_v2_development_v1.json")
    for run in cem["runs"]:
        models.append({
            "id": f"command-cem-v2-seed{run['seed']}-gen{run['completed_generations']}",
            "display_name": f"Command CEM v2 seed {run['seed']}",
            "algorithm": "Cross-Entropy Method", "architecture": "linear candidate scorer",
            "training_method": "explicit-scenario outcome fitness; 16 candidates and three training seed groups per generation",
            "training_battles": run["simulation_episodes"],
            "training_decisions": run["decision_count"],
            "objective_evaluations": run["objective_evaluations"],
            "training_wall_seconds": run["wall_seconds"], "training_seed": run["seed"],
            "parameter_count": len(run["best_weights"]),
            "checkpoint_sha256": run["checkpoint_sha256"],
            "observation_version": 1, "action_version": 1,
            "ruleset": "Command v4", "supported_battle_sizes": ["skirmish"],
            "evaluation_provenance": "development-v1 seeds 0–19; both maps, sides, two rosters; three scripted opponents",
            "development_score": run["development_scores"]["balanced"],
            "development_scores": run["development_scores"],
            "inference_requirements": ["Python", "NumPy", "Gymnasium"],
            "artifact_location": "docs/command_cem_v2_development_v1.json",
            "status": ["trained", "evaluated", "experimental"],
            "artifact_distributed": True, "available_for_live_play": False,
            "local_live_opt_in": False, "public_live_enabled": False,
            "known_limitations": ["4v4 development evaluation only",
                                  "Outcome fitness varied between generations",
                                  "No reserved final-test evaluation"],
        })
    selfplay = _read(docs / "command_selfplay_v2_curves_v1.json")
    if selfplay["reserved_final_test_opened"] or len(selfplay["runs"]) != 3:
        raise ValueError("Incomplete self-play v2 provenance")
    for run in selfplay["runs"]:
        if len(run["stages"]) != 2:
            raise ValueError("Incomplete self-play v2 run")
        for stage in run["stages"]:
            seed = int(run["id"].rsplit("seed", 1)[1])
            models.append({
                "id": f"command-ppo-selfplay-v2-seed{seed}-stage{stage['stage']}",
                "display_name": f"Command PPO self-play v2 seed {seed}, stage {stage['stage']}",
                "algorithm": "MaskablePPO", "architecture": "MlpPolicy (64x64)",
                "training_method": "staged scripted/frozen/independent opponent curriculum; sparse reward",
                "training_decisions": stage["steps"], "additional_selfplay_decisions": stage["stage"] * selfplay["steps_per_stage"],
                "training_seed": seed, "training_episodes": stage["episodes"],
                "training_wall_seconds": stage["training_wall_seconds"],
                "checkpoint_sha256": stage["checkpoint_sha256"],
                "observation_version": 1, "action_version": 1, "reward_version": 1,
                "ruleset": "Command v4", "supported_battle_sizes": ["skirmish"],
                "evaluation_provenance": "development-v1; 20 scripted and 10 candidate deployment seeds; both maps, sides, two rosters",
                "development_score": stage["scripted_scores"]["balanced"],
                "development_scores": stage["scripted_scores"],
                "candidate_scores": stage["candidate_scores"],
                "inference_requirements": ["Python", "PyTorch", "sb3-contrib", "Gymnasium"],
                "artifact_location": f"runs/command_selfplay_v2_fresh/{run['id']}/stage_{stage['stage']}.zip",
                "status": ["trained", "evaluated", "experimental"],
                "artifact_distributed": False, "available_for_live_play": False,
                "local_live_opt_in": False, "public_live_enabled": False,
                "known_limitations": ["4v4 development evaluation only", "No reserved final-test evaluation",
                                      "No consistent improvement across three network seeds",
                                      "Trusted local training checkpoint only"],
            })
    if len({model["id"] for model in models}) != len(models):
        raise ValueError("Advanced model IDs are not unique")
    return {"schema_version": 2, "ruleset": "Command v4", "models": models,
            "note": "PPO checkpoints share the MaskablePPO algorithm; self-play stages are continuation checkpoints, not independent algorithms. Action v2 and reward v2 are separate experiments. Development scores are not final-test rankings. Live inference requires an operator flag."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "docs/command_model_registry_v2.json")
    args = parser.parse_args()
    result = build_advanced_registry()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"Registered {len(result['models'])} verified historical and advanced agents")


if __name__ == "__main__":
    main()
