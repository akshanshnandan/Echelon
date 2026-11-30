"""Matched development benchmarks for Command v4 generals.

No reserved final-test seeds are used here. Scripted generals may issue multiple
orders per interval; the report exposes that difference in command counts.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from random import Random
from time import perf_counter

import numpy as np

from echelon.command_engine_v4 import MAPS, distance
from echelon.command_general_v4 import CommandGeneral
from .env import ACTION_BLOCK, CommandEnv

POLICIES = ("uniform", "weighted", "candidate_heuristic", "balanced", "aggressive", "defensive")
ROSTERS = (("infantry", "infantry", "cavalry", "artillery"),
           ("infantry", "infantry", "cavalry", "cavalry"))


def select_action(env: CommandEnv, policy: str, rng: Random) -> int:
    """Select a legal v1 candidate using only visible battle information."""
    mask = env.action_masks()
    legal = np.flatnonzero(mask).tolist()
    if policy == "uniform":
        return rng.choice(legal)
    if policy == "weighted":
        weights = []
        for action in legal:
            choice = (action - 1) % ACTION_BLOCK if action else -1
            weights.append({-1: 1.0, 0: 0.5, 1: 2.0, 2: 0.2}.get(choice, 1.5))
        return rng.choices(legal, weights=weights)[0]
    if policy != "candidate_heuristic":
        raise ValueError("Unknown candidate policy")
    battle = env.battle
    own = env._units(env.current_army)
    enemies = env._units("Red" if env.current_army == "Blue" else "Blue")
    choices = []
    for i, unit in enumerate(own):
        if not unit.effective:
            continue
        nearest = min((enemy for enemy in enemies if enemy.effective),
                      key=lambda e: (distance((unit.x, unit.y), (e.x, e.y)), e.id), default=None)
        if nearest is None:
            continue
        d = distance((unit.x, unit.y), (nearest.x, nearest.y))
        base = 1 + i * ACTION_BLOCK
        if unit.kind == "artillery" and d < 150:
            choices.append((100 + (150 - d), base + 2))
        if unit.order not in ("DEFEND", "ATTACK") and battle.hold[env.current_army] < 25:
            center_distance = distance((unit.x, unit.y), (battle.width / 2, battle.height / 2))
            choices.append((20 + center_distance / 100, base + 1))
        if unit.order != "ATTACK" or unit.target != nearest.id:
            target_index = enemies.index(nearest)
            choices.append((30 + (300 - min(d, 300)) / 100, base + 3 + target_index))
    if not choices:
        return 0
    return max(choices, key=lambda item: (item[0], -item[1]))[1]


def run_battle(policy: str, *, seed: int, map_name: str, army: str,
               roster: tuple[str, ...], decision_ticks: int = 30) -> dict:
    if policy not in POLICIES:
        raise ValueError("Unknown baseline policy")
    env = CommandEnv(map_name=map_name, agent_army=army, roster=roster,
                     enemy_roster=roster, decision_ticks=decision_ticks)
    env.reset(seed=seed)
    rng = Random(f"baseline:{seed}:{map_name}:{army}:{policy}")
    general = CommandGeneral(army, policy, interval=decision_ticks) if policy in POLICIES[3:] else None
    started = perf_counter()
    while not env.battle.finished:
        if general is not None:
            general.decide(env.battle)
            action = 0
        else:
            action = select_action(env, policy, rng)
        env.step(action)
    elapsed = perf_counter() - started
    events = env.battle.events
    return {"policy": policy, "seed": seed, "map": map_name, "army": army,
            "roster": list(roster), "winner": env.battle.winner,
            "reason": env.battle.reason, "ticks": env.battle.tick,
            "decisions": env.decisions, "invalid_actions": env.invalid_actions,
            "friendly_commands": sum(e["type"] == "order" and e["unit"].startswith(army[0]) for e in events),
            "objective_seconds": round(env.battle.hold[army], 2),
            "wall_seconds": elapsed, "ticks_per_second": env.battle.tick / max(elapsed, 1e-9)}


def benchmark(*, seeds=range(4), decision_ticks=30):
    seeds = tuple(seeds)
    if not seeds or len(set(seeds)) != len(seeds):
        raise ValueError("Provide distinct development seeds")
    rows = [run_battle(policy, seed=seed, map_name=map_name, army=army,
                       roster=roster, decision_ticks=decision_ticks)
            for seed in seeds for map_name in MAPS for roster in ROSTERS
            for army in ("Blue", "Red") for policy in POLICIES]
    summary = {}
    for policy in POLICIES:
        sample = [row for row in rows if row["policy"] == policy]
        seed_scores = [sum(row["winner"] == row["army"] or 0.5 * (row["winner"] is None)
                           for row in sample if row["seed"] == seed) /
                       sum(row["seed"] == seed for row in sample) for seed in seeds]
        bootstrap = Random(f"command-baseline-ci:{policy}:{seeds}")
        samples = sorted(sum(bootstrap.choices(seed_scores, k=len(seed_scores))) / len(seed_scores)
                         for _ in range(2000))
        summary[policy] = {
            "battles": len(sample),
            "wins": sum(row["winner"] == row["army"] for row in sample),
            "draws": sum(row["winner"] is None for row in sample),
            "losses": sum(row["winner"] not in (row["army"], None) for row in sample),
            "mean_decisions": sum(row["decisions"] for row in sample) / len(sample),
            "mean_commands": sum(row["friendly_commands"] for row in sample) / len(sample),
            "invalid_actions": sum(row["invalid_actions"] for row in sample),
            "objective_wins": sum(row["winner"] == row["army"] and row["reason"] == "objective" for row in sample),
            "mean_duration_ticks": sum(row["ticks"] for row in sample) / len(sample),
            "simulation_ticks_per_second": sum(row["ticks"] for row in sample) / sum(row["wall_seconds"] for row in sample),
            "total_wall_seconds": sum(row["wall_seconds"] for row in sample),
            "score_ci95_seed_bootstrap": [samples[49], samples[1949]],
        }
        summary[policy]["score"] = (summary[policy]["wins"] + summary[policy]["draws"] / 2) / len(sample)
    return {"schema_version": 1, "ruleset_version": 4, "opponent": "balanced",
            "decision_ticks": decision_ticks, "scenario_pool": "development-v1",
            "seeds": list(seeds),
            "note": "Scripted policies can issue multiple orders per decision; compare command counts.",
            "summary": summary, "battles": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", type=int, default=4)
    parser.add_argument("--decision-ticks", type=int, default=30)
    parser.add_argument("--output", type=Path, default=Path("runs/command_baselines.json"))
    args = parser.parse_args()
    if not 1 <= args.seeds <= 100 or not 1 <= args.decision_ticks <= 100:
        parser.error("seeds and decision-ticks must be within 1..100")
    result = benchmark(seeds=range(args.seeds), decision_ticks=args.decision_ticks)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))
    print(f"Saved {len(result['battles'])} development battles to {args.output}")


if __name__ == "__main__":
    main()
