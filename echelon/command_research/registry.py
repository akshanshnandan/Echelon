"""Build a versioned local-only Command model registry from verified artifacts."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


def build_registry(research_artifact: Path, evolution_checkpoint: Path | None = None,
                   evolution_evaluation: Path | None = None,
                   selfplay_metadata: Path | None = None,
                   selfplay_evaluation: Path | None = None,
                   architecture_artifact: Path | None = None,
                   onnx_export: Path | None = None):
    data = json.loads(research_artifact.read_text(encoding="utf-8"))
    models = []
    for run in data["runs"]:
        training = run["training"]
        models.append({
            "id": run["id"], "display_name": f"Command PPO-{run['group']} seed {run['seed']}",
            "algorithm": "MaskablePPO", "architecture": "MlpPolicy (64x64)",
            "training_method": "fixed balanced scripted opponent" if run["group"] == "A" else
                               "seeded balanced/aggressive/defensive scripted mixture",
            "training_decisions": training["completed_steps"], "training_seed": run["seed"],
            "parameter_count": 134800,
            "checkpoint_sha256": training["checkpoint_sha256"],
            "observation_version": 1, "action_version": 1,
            "ruleset": "Command v4", "supported_battle_sizes": ["skirmish"],
            "evaluation_provenance": "development-v1 seeds 0-19; both maps, sides, two rosters; balanced opponent",
            "development_score": run["evaluation"]["summary"]["score"],
            "inference_requirements": ["Python", "PyTorch", "sb3-contrib", "Gymnasium"],
            "artifact_location": training["checkpoint"].replace("\\", "/"),
            "status": ["trained", "evaluated", "experimental"],
            "available_for_live_play": False,
            "artifact_distributed": False,
            "known_limitations": ["Trained only on 4v4 Open Field as Blue",
                                  "8,192-decision budget", "Not final-test evaluated",
                                  "Requires trusted local checkpoint and training stack"],
        })
    if selfplay_metadata and selfplay_evaluation:
        metadata = json.loads(selfplay_metadata.read_text(encoding="utf-8"))
        evaluation = json.loads(selfplay_evaluation.read_text(encoding="utf-8"))
        models.append({
            "id": "command-ppo-selfplay-seed0-12k", "display_name": "Command PPO self-play seed 0",
            "algorithm": "MaskablePPO", "architecture": "MlpPolicy (64x64)",
            "training_method": "continued PPO-B against scripted, frozen history, and independent PPO mixture",
            "training_decisions": metadata["stages"][-1]["total_steps"],
            "additional_selfplay_decisions": 4096, "training_seed": metadata["seed"],
            "parameter_count": 134800,
            "checkpoint_sha256": metadata["final_checkpoint_sha256"],
            "observation_version": 1, "action_version": 1,
            "ruleset": "Command v4", "supported_battle_sizes": ["skirmish"],
            "evaluation_provenance": "development-v1 seeds 0-19 vs balanced; separate 2-seed head-to-head pool",
            "development_score": evaluation["summary"]["score"],
            "inference_requirements": ["Python", "PyTorch", "sb3-contrib", "Gymnasium"],
            "artifact_location": "runs/command_selfplay_seed0/train_final.zip",
            "status": ["trained", "evaluated", "experimental"],
            "available_for_live_play": False, "artifact_distributed": False,
            "known_limitations": ["One self-play training seed", "Score against balanced regressed",
                                  "No reserved final-test evaluation", "Trusted local checkpoint required"],
        })
    if architecture_artifact:
        study = json.loads(architecture_artifact.read_text(encoding="utf-8"))
        for run in study["runs"]:
            if run["architecture"] != "entity":
                continue
            seed = run["seed"]
            completed = run["continuation"] or run["training"]
            models.append({
                "id": f"command-ppo-entity-seed{seed}-8k",
                "display_name": f"Command PPO entity seed {seed}",
                "algorithm": "MaskablePPO", "architecture": "shared formation encoder with masked army pooling",
                "training_method": "mixed scripted opponents; matched MLP comparison",
                "training_decisions": 8192, "training_seed": seed,
                "parameter_count": completed["parameter_count"],
                "checkpoint_sha256": completed["checkpoint_sha256"],
                "observation_version": 1, "action_version": 1,
                "ruleset": "Command v4", "supported_battle_sizes": ["skirmish"],
                "evaluation_provenance": "development-v1 seeds 0-19; both maps, sides, two rosters; balanced opponent",
                "development_score": run["evaluation_8192"]["summary"]["score"],
                "inference_requirements": ["Python", "PyTorch", "sb3-contrib", "Gymnasium"],
                "artifact_location": completed["checkpoint"].replace("\\", "/"),
                "status": ["trained", "evaluated", "experimental"],
                "available_for_live_play": False, "artifact_distributed": False,
                "known_limitations": ["Trained only on 4v4 Open Field as Blue",
                                      "Fixed-slot action head is not permutation invariant",
                                      "Short 8,192-decision budget", "No reserved final-test evaluation",
                                      *( ["Resumed after local timer anomaly"] if run["continuation"] else [] )],
            })
    if evolution_checkpoint and evolution_evaluation:
        checkpoint = json.loads(evolution_checkpoint.read_text(encoding="utf-8"))
        evaluation = json.loads(evolution_evaluation.read_text(encoding="utf-8"))
        models.append({
            "id": "command-cem-seed0-gen5", "display_name": "Command CEM candidate general",
            "algorithm": "Cross-Entropy Method", "architecture": "linear candidate scorer",
            "training_method": "outcome fitness on seeded simulated battles",
            "training_battles": checkpoint["episodes_this_invocation"],
            "training_decisions": checkpoint["decisions_this_invocation"],
            "objective_evaluations": checkpoint["objective_evaluations_this_invocation"],
            "training_seed": checkpoint["seed"],
            "parameter_count": 9,
            "checkpoint_sha256": hashlib.sha256(evolution_checkpoint.read_bytes()).hexdigest(),
            "observation_version": 1, "action_version": 1,
            "ruleset": "Command v4", "supported_battle_sizes": ["skirmish"],
            "evaluation_provenance": "development-v1 seeds 0-19; both maps, sides, two rosters; balanced opponent",
            "development_score": evaluation["summary"]["score"],
            "inference_requirements": ["Python standard library", "NumPy", "Gymnasium"],
            "artifact_location": str(evolution_checkpoint).replace("\\", "/"),
            "status": ["trained", "evaluated", "experimental"],
            "available_for_live_play": False, "artifact_distributed": True,
            "known_limitations": ["One evolutionary seed and five generations",
                                  "Only balanced development opponent evaluated",
                                  "Not final-test evaluated"],
        })
    if onnx_export:
        export = json.loads(onnx_export.read_text(encoding="utf-8"))
        target = next(model for model in models if model["id"] == "command-ppo-b-seed1-8k")
        artifact = Path(export["onnx_path"])
        if not artifact.is_absolute():
            artifact = onnx_export.resolve().parent.parent / artifact
        if (target["checkpoint_sha256"] != export["source_sha256"] or
                hashlib.sha256(artifact.read_bytes()).hexdigest() != export["onnx_sha256"]):
            raise ValueError("ONNX export hashes do not match the registered policy")
        target.update({"artifact_distributed": True,
                       "inference_artifact": Path(export["onnx_path"]).as_posix(),
                       "inference_artifact_sha256": export["onnx_sha256"],
                       "inference_requirements": ["Python", "NumPy", "ONNX Runtime"],
                       "known_limitations": target["known_limitations"] +
                           ["ONNX action parity verified on 24 development battles",
                            "Public service integration is not enabled"]})
    return {"schema_version": 1, "models": models,
            "note": "PPO-A, PPO-B, entity, and self-play are MaskablePPO runs; self-play is a training method. CEM is a distinct optimization algorithm."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--research-artifact", type=Path, default=Path("docs/command_ppo_development_v1.json"))
    parser.add_argument("--output", type=Path, default=Path("docs/command_model_registry_v1.json"))
    parser.add_argument("--evolution-checkpoint", type=Path, default=Path("docs/command_cem_checkpoint_v1.json"))
    parser.add_argument("--evolution-evaluation", type=Path, default=Path("docs/command_cem_development_v1.json"))
    parser.add_argument("--selfplay-metadata", type=Path, default=Path("docs/command_selfplay_metadata_v1.json"))
    parser.add_argument("--selfplay-evaluation", type=Path, default=Path("docs/command_selfplay_balanced_dev_v1.json"))
    parser.add_argument("--architecture-artifact", type=Path, default=Path("docs/command_architecture_dev_v1.json"))
    parser.add_argument("--onnx-export", type=Path, default=Path("docs/command_onnx_export_v1.json"))
    args = parser.parse_args()
    result = build_registry(args.research_artifact, args.evolution_checkpoint, args.evolution_evaluation,
                            args.selfplay_metadata, args.selfplay_evaluation,
                            args.architecture_artifact, args.onnx_export)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"Wrote {len(result['models'])} experimental model entries to {args.output}")


if __name__ == "__main__":
    main()
