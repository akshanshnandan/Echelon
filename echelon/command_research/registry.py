"""Build a versioned local-only Command model registry from verified artifacts."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


def build_registry(research_artifact: Path, evolution_checkpoint: Path | None = None,
                   evolution_evaluation: Path | None = None):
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
    return {"schema_version": 1, "models": models,
            "note": "The six PPO entries are runs of one algorithm; CEM is a distinct optimization algorithm."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--research-artifact", type=Path, default=Path("docs/command_ppo_development_v1.json"))
    parser.add_argument("--output", type=Path, default=Path("docs/command_model_registry_v1.json"))
    parser.add_argument("--evolution-checkpoint", type=Path, default=Path("docs/command_cem_checkpoint_v1.json"))
    parser.add_argument("--evolution-evaluation", type=Path, default=Path("docs/command_cem_development_v1.json"))
    args = parser.parse_args()
    result = build_registry(args.research_artifact, args.evolution_checkpoint, args.evolution_evaluation)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"Wrote {len(result['models'])} experimental local-only model entries to {args.output}")


if __name__ == "__main__":
    main()
