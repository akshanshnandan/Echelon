"""Resumable CEM on explicit, versioned Command training scenarios."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
from random import Random
from time import perf_counter

from .env import CommandEnv
from .baselines import ROSTERS
from .evolution import FEATURES, _restore, _state, select_action
from .resources import directory_mb, process_memory_mb
from .scenario_plan import DEFAULT_MANIFEST, load_manifest, scenario_at


PERSONALITIES = ("balanced", "aggressive", "defensive")


def generation_scenarios(generation: int, *, scenario_seed: int, seed_groups: int, manifest: dict):
    """Use one training simulator seed on both maps and sides per group."""
    for offset in range(seed_groups):
        base = scenario_at(manifest, index=generation * seed_groups + offset,
                           scenario_seed=scenario_seed, opponents=PERSONALITIES)
        for map_name in ("open_field", "ridge_forest"):
            for army in ("Blue", "Red"):
                yield {**base, "map_name": map_name, "agent_army": army}


def fitness(weights, scenarios):
    score = decisions = 0
    for scenario in scenarios:
        env = CommandEnv(map_name=scenario["map_name"], roster=scenario["roster"],
                         enemy_roster=scenario["enemy_roster"],
                         agent_army=scenario["agent_army"], opponent=scenario["opponent"])
        _, info = env.reset(options={"simulator_seed": scenario["simulator_seed"]})
        if info["simulator_seed"] != scenario["simulator_seed"]:
            raise RuntimeError("Evolutionary scenario seed was not applied")
        while not env.battle.finished:
            _, _, done, _, info = env.step(select_action(env, weights))
            decisions += 1
            if done:
                break
        score += 1 if info["winner"] == scenario["agent_army"] else 0.5 if info["winner"] is None else 0
        env.close()
    return score / len(scenarios), decisions


def evaluate_development_v2(weights, *, seeds=range(20)):
    """Use exactly the PPO development maps, mirrored sides, rosters, and opponents."""
    if len(weights) != len(FEATURES):
        raise ValueError("Evolutionary weight count mismatch")
    seeds = tuple(seeds)
    if not seeds or any(not isinstance(seed, int) or not 0 <= seed < 20 for seed in seeds):
        raise ValueError("Use development reset seeds 0 through 19")
    rows = []
    for opponent in PERSONALITIES:
        for seed in seeds:
            for map_name in ("open_field", "ridge_forest"):
                for roster in ROSTERS:
                    for army in ("Blue", "Red"):
                        env = CommandEnv(map_name=map_name, roster=roster, enemy_roster=roster,
                                         agent_army=army, opponent=opponent)
                        _, info = env.reset(seed=seed)
                        while not env.battle.finished:
                            _, _, done, _, info = env.step(select_action(env, weights))
                            if done:
                                break
                        rows.append({"opponent": opponent, "seed": seed, "map": map_name,
                                     "roster": list(roster), "army": army,
                                     "winner": info["winner"], "reason": info["reason"],
                                     "ticks": info["tick"], "decisions": info["decisions"],
                                     "invalid_actions": info["invalid_actions"]})
                        env.close()
    summary = {}
    for opponent in PERSONALITIES:
        selected = [row for row in rows if row["opponent"] == opponent]
        wins = sum(row["winner"] == row["army"] for row in selected)
        draws = sum(row["winner"] is None for row in selected)
        summary[opponent] = {"battles": len(selected), "wins": wins, "draws": draws,
                             "losses": len(selected) - wins - draws,
                             "score": (wins + draws / 2) / len(selected),
                             "decisions": sum(row["decisions"] for row in selected),
                             "invalid_actions": sum(row["invalid_actions"] for row in selected)}
    return {"schema_version": 2, "scenario_pool": "development-v1",
            "seeds": list(seeds), "summary": summary, "battles": rows}


def _write(path: Path, value: dict):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2), encoding="utf-8")
    os.replace(temporary, path)


def evolve_v2(*, output: Path, seed=0, scenario_seed=73, generations=8,
              population=16, elite_count=4, seed_groups=3, max_minutes=30.0,
              max_memory_mb=2048.0, max_disk_mb=80.0, resume=False):
    if (not 1 <= generations <= 100 or not 4 <= population <= 100 or
            not 1 <= elite_count < population or not 1 <= seed_groups <= 20 or
            min(max_minutes, max_memory_mb, max_disk_mb) <= 0):
        raise ValueError("Invalid evolutionary budget")
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest()
    config = {"schema_version": 2, "algorithm": "CEM", "seed": seed,
              "scenario_seed": scenario_seed, "population": population,
              "elite_count": elite_count, "seed_groups": seed_groups,
              "manifest_sha256": hashlib.sha256(DEFAULT_MANIFEST.read_bytes()).hexdigest(),
              "action_version": 1, "observation_version": 1}
    config_path = output / "configuration.json"
    latest = output / "latest.json"
    if resume:
        if not latest.is_file() or json.loads(config_path.read_text(encoding="utf-8")) != config:
            raise ValueError("Evolution resume requires a matching completed generation")
        prior = json.loads(latest.read_text(encoding="utf-8"))
        rng = Random()
        rng.setstate(_restore(prior["rng_state"]))
        mean, deviation = prior["mean"], prior["deviation"]
        best, history = prior["best"], prior["history"]
        start_generation = prior["completed_generations"]
        episodes = prior["simulation_episodes"]
        decisions = prior["decision_count"]
        evaluations = prior["objective_evaluations"]
        work_episodes = prior["work_simulation_episodes"]
        work_decisions = prior["work_decision_count"]
        work_evaluations = prior["work_objective_evaluations"]
        prior_wall = prior["wall_seconds"]
    else:
        if any(output.iterdir()):
            raise ValueError("Evolution output exists; use matching resume")
        _write(config_path, config)
        rng = Random(seed)
        mean, deviation = [0.0] * len(FEATURES), [1.0] * len(FEATURES)
        best, history, start_generation = None, [], 0
        episodes = decisions = evaluations = 0
        work_episodes = work_decisions = work_evaluations = 0
        prior_wall = 0.0
        _write(latest, {**config, "completed_generations": 0, "mean": mean,
                        "deviation": deviation, "best": None, "history": [],
                        "rng_state": _state(rng), "simulation_episodes": 0,
                        "decision_count": 0, "objective_evaluations": 0,
                        "work_simulation_episodes": 0, "work_decision_count": 0,
                        "work_objective_evaluations": 0, "wall_seconds": 0.0,
                        "termination_reason": "initialized"})
    started = perf_counter()
    stop_reason = "target_generations"
    for generation in range(start_generation, generations):
        scenarios = list(generation_scenarios(generation, scenario_seed=scenario_seed,
                                              seed_groups=seed_groups, manifest=manifest))
        candidates = [[rng.gauss(m, s) for m, s in zip(mean, deviation)] for _ in range(population)]
        if best is not None:
            candidates[0] = best["weights"][:]
        scored = []
        for weights in candidates:
            if (perf_counter() - started) / 60 >= max_minutes:
                stop_reason = "runtime_limit"
                break
            if process_memory_mb() > max_memory_mb or directory_mb(output) > max_disk_mb:
                stop_reason = "resource_limit"
                break
            value, count = fitness(weights, scenarios)
            scored.append({"weights": weights, "fitness": value, "decisions": count})
            work_episodes += len(scenarios)
            work_decisions += count
            work_evaluations += 1
        if len(scored) < population:
            break  # Partial generation is not published or selected.
        scored.sort(key=lambda row: row["fitness"], reverse=True)
        best = {**scored[0], "generation": generation}
        elites = scored[:elite_count]
        mean = [sum(row["weights"][i] for row in elites) / elite_count for i in range(len(FEATURES))]
        deviation = [max(0.1, (sum((row["weights"][i] - mean[i]) ** 2 for row in elites) /
                               elite_count) ** 0.5) for i in range(len(FEATURES))]
        history.append({"generation": generation, "best_fitness": best["fitness"],
                        "mean_fitness": sum(row["fitness"] for row in scored) / population,
                        "fitnesses": [row["fitness"] for row in scored],
                        "simulator_seeds": sorted({scenario["simulator_seed"] for scenario in scenarios})})
        episodes += population * len(scenarios)
        decisions += sum(row["decisions"] for row in scored)
        evaluations += population
        state = {**config, "completed_generations": generation + 1, "mean": mean,
                 "deviation": deviation, "best": best, "history": history,
                 "rng_state": _state(rng), "simulation_episodes": episodes,
                 "decision_count": decisions, "objective_evaluations": evaluations,
                 "work_simulation_episodes": work_episodes,
                 "work_decision_count": work_decisions,
                 "work_objective_evaluations": work_evaluations,
                 "wall_seconds": prior_wall + perf_counter() - started,
                 "peak_observed_memory_mb": process_memory_mb(), "termination_reason": "checkpoint"}
        _write(output / f"generation_{generation + 1}.json", state)
        _write(latest, state)
    state = json.loads(latest.read_text(encoding="utf-8"))
    state["termination_reason"] = stop_reason
    state["wall_seconds"] = prior_wall + perf_counter() - started
    state["work_simulation_episodes"] = work_episodes
    state["work_decision_count"] = work_decisions
    state["work_objective_evaluations"] = work_evaluations
    state["artifact_mb"] = directory_mb(output)
    _write(latest, state)
    return state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--scenario-seed", type=int, default=73)
    parser.add_argument("--generations", type=int, default=8)
    parser.add_argument("--population", type=int, default=16)
    parser.add_argument("--elite-count", type=int, default=4)
    parser.add_argument("--seed-groups", type=int, default=3)
    parser.add_argument("--max-minutes", type=float, default=30)
    parser.add_argument("--max-memory-mb", type=float, default=2048)
    parser.add_argument("--max-disk-mb", type=float, default=80)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--evaluate-checkpoint", type=Path)
    args = parser.parse_args()
    if args.evaluate_checkpoint:
        checkpoint = json.loads(args.evaluate_checkpoint.read_text(encoding="utf-8"))
        if (checkpoint.get("schema_version") != 2 or checkpoint.get("algorithm") != "CEM" or
                checkpoint.get("manifest_sha256") != hashlib.sha256(DEFAULT_MANIFEST.read_bytes()).hexdigest()):
            raise ValueError("Unrecognized evolutionary checkpoint")
        result = evaluate_development_v2(checkpoint["best"]["weights"])
        args.output.mkdir(parents=True, exist_ok=True)
        destination = args.output / "development_evaluation.json"
        _write(destination, result)
        print(json.dumps(result["summary"], indent=2))
    else:
        del args.evaluate_checkpoint
        print(json.dumps(evolve_v2(**vars(args)), indent=2))


if __name__ == "__main__":
    main()
