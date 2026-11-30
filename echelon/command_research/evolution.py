"""Cross-Entropy Method for a candidate-based Command v4 general.

Fitness is battle outcome score; all populations, scenarios, and mutations are
seeded. JSON checkpoints contain only numeric weights and RNG state.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from random import Random
from time import perf_counter

from echelon.command_engine_v4 import distance
from .baselines import ROSTERS
from .env import ACTION_BLOCK, CommandEnv

FEATURES = ("noop", "hold", "defend", "retreat", "attack", "target_distance",
            "low_health_retreat", "objective_need", "artillery_target")


def candidate_features(env: CommandEnv, action: int):
    features = [0.0] * len(FEATURES)
    if action == 0:
        features[0] = 1
        return features
    unit_index, choice = divmod(action - 1, ACTION_BLOCK)
    unit = env._units(env.current_army)[unit_index]
    if choice < 3:
        features[choice + 1] = 1
        if choice == 2:
            features[6] = 1 - unit.health / 100
        if choice == 1:
            features[7] = 1 - env.battle.hold[env.current_army] / 35
    else:
        enemy = env._units("Red" if env.current_army == "Blue" else "Blue")[choice - 3]
        features[4] = 1
        features[5] = 1 - min(1, distance((unit.x, unit.y), (enemy.x, enemy.y)) / env.battle.width)
        features[8] = float(enemy.kind == "artillery")
    return features


def select_action(env: CommandEnv, weights):
    if len(weights) != len(FEATURES):
        raise ValueError("Evolutionary weight count mismatch")
    legal = [i for i, valid in enumerate(env.action_masks()) if valid]
    return max(legal, key=lambda action: (sum(w * f for w, f in zip(weights, candidate_features(env, action))), -action))


def evaluate_weights(weights, scenarios):
    wins = draws = decisions = 0
    for seed, map_name, roster, army in scenarios:
        env = CommandEnv(map_name=map_name, roster=roster, enemy_roster=roster,
                         agent_army=army)
        env.reset(seed=seed)
        while not env.battle.finished:
            _, _, done, _, info = env.step(select_action(env, weights))
            decisions += 1
            if done:
                break
        wins += info["winner"] == army
        draws += info["winner"] is None
        env.close()
    return (wins + draws / 2) / len(scenarios), decisions


def evaluate_development(weights, *, seeds=range(20)):
    rows = []
    for seed in seeds:
        for map_name in ("open_field", "ridge_forest"):
            for roster in ROSTERS:
                for army in ("Blue", "Red"):
                    env = CommandEnv(map_name=map_name, roster=roster,
                                     enemy_roster=roster, agent_army=army)
                    env.reset(seed=seed)
                    while not env.battle.finished:
                        env.step(select_action(env, weights))
                    rows.append({"seed": seed, "map": map_name, "roster": list(roster),
                                 "army": army, "winner": env.battle.winner,
                                 "reason": env.battle.reason, "ticks": env.battle.tick,
                                 "decisions": env.decisions, "invalid_actions": env.invalid_actions})
                    env.close()
    wins = sum(row["winner"] == row["army"] for row in rows)
    draws = sum(row["winner"] is None for row in rows)
    return {"schema_version": 1, "scenario_pool": "development-v1",
            "summary": {"battles": len(rows), "wins": wins, "draws": draws,
                        "losses": len(rows) - wins - draws,
                        "score": (wins + draws / 2) / len(rows),
                        "decisions": sum(row["decisions"] for row in rows),
                        "invalid_actions": sum(row["invalid_actions"] for row in rows)},
            "battles": rows}


def scenarios_for_generation(generation, count):
    """Training seeds are disjoint from development seeds 0–19."""
    return [(1000 + generation * count + index, map_name, roster, army)
            for index in range(count)
            for map_name in ("open_field", "ridge_forest")
            for roster in ROSTERS for army in ("Blue", "Red")]


def _state(rng):
    version, values, gaussian = rng.getstate()
    return [version, list(values), gaussian]


def _restore(state):
    return state[0], tuple(state[1]), state[2]


def evolve(*, output: Path, seed=0, generations=5, population=12,
           elite_count=3, scenario_seeds=2, max_minutes=5.0, resume=None):
    if not 1 <= generations <= 100 or not 4 <= population <= 100 or not 1 <= elite_count < population:
        raise ValueError("Invalid evolutionary population configuration")
    if not 1 <= scenario_seeds <= 20 or max_minutes <= 0:
        raise ValueError("Invalid evolutionary resource limit")
    output.mkdir(parents=True, exist_ok=True)
    rng = Random(seed)
    mean = [0.0] * len(FEATURES)
    deviation = [1.0] * len(FEATURES)
    history = []
    best = None
    start_generation = 0
    if resume:
        old = json.loads(Path(resume).read_text(encoding="utf-8"))
        if old["seed"] != seed or old["population"] != population or old["elite_count"] != elite_count or old["scenario_seeds"] != scenario_seeds:
            raise ValueError("Resume configuration mismatch")
        rng.setstate(_restore(old["rng_state"]))
        mean, deviation = old["mean"], old["deviation"]
        best, history = old["best"], old["history"]
        start_generation = old["completed_generations"]
    started = perf_counter()
    total_episodes = total_decisions = total_evaluations = 0
    for generation in range(start_generation, start_generation + generations):
        if (perf_counter() - started) / 60 >= max_minutes:
            break
        scenarios = scenarios_for_generation(generation, scenario_seeds)
        candidates = [[rng.gauss(m, s) for m, s in zip(mean, deviation)] for _ in range(population)]
        if best is not None:
            candidates[0] = best["weights"][:]  # preserve the best genome unchanged
        scored = []
        for weights in candidates:
            fitness, decisions = evaluate_weights(weights, scenarios)
            scored.append({"weights": weights, "fitness": fitness, "decisions": decisions})
            total_episodes += len(scenarios)
            total_decisions += decisions
            total_evaluations += 1
        scored.sort(key=lambda item: item["fitness"], reverse=True)
        # Each generation uses fresh training scenarios, so cross-generation
        # raw fitness values are not directly comparable.
        best = {**scored[0], "generation": generation}
        elites = scored[:elite_count]
        mean = [sum(item["weights"][i] for item in elites) / elite_count for i in range(len(FEATURES))]
        deviation = [max(0.1, (sum((item["weights"][i] - mean[i]) ** 2 for item in elites) / elite_count) ** 0.5)
                     for i in range(len(FEATURES))]
        history.append({"generation": generation, "best_fitness": scored[0]["fitness"],
                        "mean_fitness": sum(item["fitness"] for item in scored) / population,
                        "fitnesses": [item["fitness"] for item in scored],
                        "scenario_seeds": [1000 + generation * scenario_seeds + i for i in range(scenario_seeds)]})
        checkpoint = {"schema_version": 1, "algorithm": "CEM", "seed": seed,
                      "population": population, "elite_count": elite_count,
                      "scenario_seeds": scenario_seeds, "completed_generations": generation + 1,
                      "mean": mean, "deviation": deviation, "best": best,
                      "history": history, "rng_state": _state(rng),
                      "episodes_this_invocation": total_episodes,
                      "decisions_this_invocation": total_decisions,
                      "objective_evaluations_this_invocation": total_evaluations,
                      "wall_seconds_this_invocation": perf_counter() - started}
        (output / f"generation_{generation + 1}.json").write_text(json.dumps(checkpoint, indent=2), encoding="utf-8")
    if not history:
        raise RuntimeError("No evolutionary generation completed within the time limit")
    final = output / "latest.json"
    final.write_text(json.dumps(checkpoint, indent=2), encoding="utf-8")
    return checkpoint


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--generations", type=int, default=5)
    parser.add_argument("--population", type=int, default=12)
    parser.add_argument("--elite-count", type=int, default=3)
    parser.add_argument("--scenario-seeds", type=int, default=2)
    parser.add_argument("--max-minutes", type=float, default=5)
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--evaluate-only", action="store_true")
    args = parser.parse_args()
    if args.evaluate_only:
        if not args.resume:
            parser.error("--evaluate-only requires --resume with a trusted local JSON checkpoint")
        state = json.loads(args.resume.read_text(encoding="utf-8"))
        result = evaluate_development(state["best"]["weights"])
        args.output.mkdir(parents=True, exist_ok=True)
        destination = args.output / "development_evaluation.json"
        destination.write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(json.dumps(result["summary"], indent=2))
        return
    del args.evaluate_only
    result = evolve(**vars(args))
    print(json.dumps({key: result[key] for key in ("completed_generations", "best",
                                               "episodes_this_invocation", "decisions_this_invocation",
                                               "wall_seconds_this_invocation")}, indent=2))


if __name__ == "__main__":
    main()
