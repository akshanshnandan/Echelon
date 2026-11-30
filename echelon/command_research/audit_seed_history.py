"""Reconstruct pre-Phase-19 Command PPO simulator seeds from published metadata.

The old trainer logged episode counts, not individual allocations. This is a
reconstruction under the uninterrupted-run assumption, not a newly observed log.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np

from echelon.command_drafting import ai_draft
from .baselines import ROSTERS


ROOT = Path(__file__).resolve().parents[2]
POOLS = {"development-v1": range(20), "held-out-development-v1": range(100, 110)}


def reset_to_simulator_seed(reset_seed: int) -> int:
    return int(np.random.default_rng(reset_seed).integers(0, 2**32))


def historical_stream(model_seed: int, opponent: str, completed_episodes: int):
    """Include one possible unfinished episode after the reported completed count."""
    rng = np.random.default_rng(model_seed)
    for index in range(completed_episodes + 1):
        battle_seed = int(rng.integers(0, 2**32))
        personality = ("balanced" if opponent == "balanced" else
                       ("balanced", "aggressive", "defensive")[int(rng.integers(3))])
        yield index, battle_seed, personality


def audit():
    ppo = json.loads((ROOT / "docs/command_ppo_development_v1.json").read_text(encoding="utf-8"))
    architecture = json.loads((ROOT / "docs/command_architecture_dev_v1.json").read_text(encoding="utf-8"))
    cem = json.loads((ROOT / "docs/command_cem_checkpoint_v1.json").read_text(encoding="utf-8"))
    evaluation = {name: {reset_to_simulator_seed(seed): seed for seed in seeds}
                  for name, seeds in POOLS.items()}
    source_runs = [
        (row["id"], row["seed"], row["training"]["opponent"], row["training"]["episodes"])
        for row in ppo["runs"]
    ] + [
        (f"command-entity-seed{row['seed']}-8k", row["seed"], "mixture", row["training"]["episodes"])
        for row in architecture["runs"] if row["architecture"] == "entity"
    ]
    rows = []
    for identifier, model_seed, opponent, episodes in source_runs:
        stream = list(historical_stream(model_seed, opponent, episodes))
        digest = hashlib.sha256(json.dumps(stream, separators=(",", ":")).encode()).hexdigest()
        collisions = []
        for episode, simulator_seed, personality in stream:
            for pool, seed_lookup in evaluation.items():
                if simulator_seed not in seed_lookup:
                    continue
                enemy_roster = ai_draft("skirmish", personality, simulator_seed)
                collisions.append({"episode_index": episode,
                                   "training_simulator_seed": simulator_seed,
                                   "evaluation_pool": pool,
                                   "evaluation_reset_seed": seed_lookup[simulator_seed],
                                   "training_map": "open_field", "training_army": "Blue",
                                   "training_roster": list(ROSTERS[0]),
                                   "training_enemy_roster": list(enemy_roster),
                                   "training_opponent": personality,
                                   "identical_full_configuration": (pool == "development-v1" and
                                                                    personality == "balanced" and
                                                                    enemy_roster == ROSTERS[0])})
        rows.append({"experiment_id": identifier, "network_seed": model_seed,
                     "opponent_configuration": opponent,
                     "reported_completed_episodes": episodes,
                     "reconstructed_allocations_upper_bound": len(stream),
                     "first_training_simulator_seed": stream[0][1],
                     "stream_sha256": digest, "seed_collisions": collisions})
    return {"schema_version": 1, "method": "NumPy PCG64 stream after SB3 2.9.2 vector reset with network seed",
            "limitations": ["Historical episode allocations were not logged individually.",
                            "Reconstruction assumes uninterrupted published clean runs and includes at most one extra final allocation.",
                            "A deployment-seed collision is not necessarily an identical full scenario."],
            "evaluation_simulator_seeds": {name: {str(seed): reset for seed, reset in mapping.items()}
                                           for name, mapping in evaluation.items()},
            "selfplay_first_reset_probe": {"saved_checkpoint_network_seed": 1,
                                           "intended_preload_environment_reset_seed": 2000,
                                           "actual_first_training_environment_reset_seed": 1,
                                           "actual_first_training_simulator_seed": reset_to_simulator_seed(1),
                                           "matches_development_reset_seed": 1,
                                           "provenance": "Local 64-decision reproduction with installed SB3 2.9.2 and the historical source checkpoint; full historical self-play stream not logged or reconstructed."},
            "cem_reset_seed_audit": {"reset_seeds": list(range(1000, 1000 + cem["completed_generations"] * cem["scenario_seeds"])),
                                     "actual_simulator_seeds": [reset_to_simulator_seed(seed) for seed in range(
                                         1000, 1000 + cem["completed_generations"] * cem["scenario_seeds"])],
                                     "collisions_with_environment_development": sorted(
                                         set(reset_to_simulator_seed(seed) for seed in range(
                                             1000, 1000 + cem["completed_generations"] * cem["scenario_seeds"])) &
                                         set().union(*(set(mapping) for mapping in evaluation.values())))},
            "runs": rows}


def main():
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = audit()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps({"runs": len(result["runs"]),
                      "collisions": sum(len(run["seed_collisions"]) for run in result["runs"])}))


if __name__ == "__main__":
    main()
