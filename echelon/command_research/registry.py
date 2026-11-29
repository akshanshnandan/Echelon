"""Build a versioned local-only Command model registry from verified artifacts."""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def build_registry(research_artifact: Path):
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
    return {"schema_version": 1, "models": models,
            "note": "These are six runs of one algorithm, not six independent AI algorithms."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--research-artifact", type=Path, default=Path("docs/command_ppo_development_v1.json"))
    parser.add_argument("--output", type=Path, default=Path("docs/command_model_registry_v1.json"))
    args = parser.parse_args()
    result = build_registry(args.research_artifact)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"Wrote {len(result['models'])} experimental local-only model entries to {args.output}")


if __name__ == "__main__":
    main()
