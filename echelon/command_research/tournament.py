"""Reproducible Command v4 round robin with matched, mirrored scenarios."""
from __future__ import annotations

import argparse
import csv
import json
from itertools import combinations
from pathlib import Path
from random import Random

from .arena import ScriptedAgent, evolutionary_agent, ppo_agent, run_battle
from .baselines import ROSTERS


def agent_factories(names, *, cem_checkpoint=None, ppo_checkpoints=None):
    ppo_checkpoints = ppo_checkpoints or {}
    factories = {}
    for name in names:
        if name in ("balanced", "aggressive", "defensive"):
            factories[name] = lambda name=name: ScriptedAgent(name)
        elif name == "cem":
            if cem_checkpoint is None:
                raise ValueError("CEM checkpoint required")
            state = json.loads(Path(cem_checkpoint).read_text(encoding="utf-8"))
            weights = state["best"]["weights"]
            factories[name] = lambda weights=weights: evolutionary_agent(weights)
        elif name in ppo_checkpoints:
            checkpoint = Path(ppo_checkpoints[name])
            if not checkpoint.is_file():
                raise FileNotFoundError(checkpoint)
            loaded = ppo_agent(checkpoint, name)
            factories[name] = lambda loaded=loaded: loaded
        else:
            raise ValueError(f"Unknown tournament agent: {name}")
    if len(factories) < 2:
        raise ValueError("Tournament needs at least two agents")
    return factories


def _score(row, agent):
    if row["winner"] is None:
        return 0.5
    return float(row["winner"] == row["assignments"][agent])


def round_robin(factories, *, seeds=range(4), maps=("open_field", "ridge_forest"),
                rosters=ROSTERS, decision_ticks=30, record_dir=None,
                simultaneous_candidates=False):
    seeds = tuple(seeds)
    if not seeds or len(set(seeds)) != len(seeds):
        raise ValueError("Tournament needs distinct scenario seeds")
    rows = []
    names = sorted(factories)
    for first, second in combinations(names, 2):
        for seed in seeds:
            for map_name in maps:
                for roster in rosters:
                    for blue_name, red_name in ((first, second), (second, first)):
                        record = run_battle(factories[blue_name](), factories[red_name](),
                                            seed=seed, map_name=map_name,
                                            blue_roster=roster, red_roster=roster,
                                            decision_ticks=decision_ticks,
                                            simultaneous_candidates=simultaneous_candidates)
                        row = {"first": first, "second": second, "seed": seed,
                               "map": map_name, "size": "skirmish", "roster": list(roster),
                               "assignments": {blue_name: "Blue", red_name: "Red"},
                               "winner": record["final"]["winner"],
                               "reason": record["final"]["reason"],
                               "ticks": record["final"]["tick"],
                               "decision_counts": record["decision_counts"],
                               "command_counts": {
                                   army: sum(item["army"] == army for item in record["commands"])
                                   for army in ("Blue", "Red")},
                               "inference_ms_mean": record["inference_ms_mean"],
                               "routing_events": sum(event["type"] == "routed" for event in record["events"])}
                        rows.append(row)
                        if record_dir and seed == seeds[0] and map_name == maps[0] and roster == rosters[0]:
                            destination = Path(record_dir)
                            destination.mkdir(parents=True, exist_ok=True)
                            (destination / f"{blue_name}_vs_{red_name}.json").write_text(
                                json.dumps(record, indent=2), encoding="utf-8")
    matrix = {}
    for a in names:
        matrix[a] = {}
        for b in names:
            if a == b:
                continue
            sample = [row for row in rows if {row["first"], row["second"]} == {a, b}]
            seed_scores = [sum(_score(row, a) for row in sample if row["seed"] == seed) /
                           sum(row["seed"] == seed for row in sample) for seed in seeds]
            rng = Random(f"tournament-ci:{a}:{b}:{seeds}")
            draws = sorted(sum(rng.choices(seed_scores, k=len(seeds))) / len(seeds)
                           for _ in range(2000))
            matrix[a][b] = {"battles": len(sample),
                            "wins": sum(_score(row, a) == 1 for row in sample),
                            "draws": sum(_score(row, a) == 0.5 for row in sample),
                            "losses": sum(_score(row, a) == 0 for row in sample),
                            "score": sum(_score(row, a) for row in sample) / len(sample),
                            "score_ci95_seed_bootstrap": [draws[49], draws[1949]],
                            "by_map": {map_name: sum(_score(row, a) for row in sample if row["map"] == map_name) /
                                       sum(row["map"] == map_name for row in sample) for map_name in maps},
                            "mean_ticks": sum(row["ticks"] for row in sample) / len(sample),
                            "objective_outcomes": sum(row["reason"] == "objective" for row in sample)}
    return {"schema_version": 1, "ruleset_version": 4, "scenario_pool": "development-v1",
            "agents": names, "seeds": list(seeds), "maps": list(maps),
            "rosters": [list(roster) for roster in rosters],
            "decision_ticks": decision_ticks, "matrix": matrix, "battles": rows,
            "decision_order": "simultaneous_choice_blue_then_red_apply" if simultaneous_candidates else "blue_then_red",
            "rating_method": None,
            "rating_note": "No single rating is reported for this small development pool; compare paired matrix cells."}


def export_csv(result, path):
    with Path(path).open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=("first", "second", "seed", "map", "size",
                                                  "roster", "blue", "red", "winner", "reason",
                                                  "ticks", "blue_decisions", "red_decisions",
                                                  "blue_commands", "red_commands", "routing_events"))
        writer.writeheader()
        for row in result["battles"]:
            assignments = row["assignments"]
            writer.writerow({"first": row["first"], "second": row["second"],
                             "seed": row["seed"], "map": row["map"], "size": row["size"],
                             "roster": "+".join(row["roster"]),
                             "blue": next(agent for agent, army in assignments.items() if army == "Blue"),
                             "red": next(agent for agent, army in assignments.items() if army == "Red"),
                             "winner": row["winner"], "reason": row["reason"],
                             "ticks": row["ticks"],
                             "blue_decisions": row["decision_counts"]["Blue"],
                             "red_decisions": row["decision_counts"]["Red"],
                             "blue_commands": row["command_counts"]["Blue"],
                             "red_commands": row["command_counts"]["Red"],
                             "routing_events": row["routing_events"]})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--agents", nargs="+", default=["balanced", "aggressive", "defensive", "cem"])
    parser.add_argument("--cem-checkpoint", type=Path, default=Path("docs/command_cem_checkpoint_v1.json"))
    parser.add_argument("--ppo", action="append", default=[], metavar="NAME=PATH")
    parser.add_argument("--seeds", type=int, default=4)
    parser.add_argument("--output", type=Path, default=Path("docs/command_tournament_dev_v1.json"))
    parser.add_argument("--record-dir", type=Path)
    args = parser.parse_args()
    if not 1 <= args.seeds <= 20:
        parser.error("Use 1–20 development seeds")
    ppo = dict(item.split("=", 1) for item in args.ppo)
    factories = agent_factories(args.agents, cem_checkpoint=args.cem_checkpoint,
                                ppo_checkpoints=ppo)
    result = round_robin(factories, seeds=range(args.seeds), record_dir=args.record_dir)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    export_csv(result, args.output.with_suffix(".csv"))
    print(json.dumps(result["matrix"], indent=2))
    print(f"Saved {len(result['battles'])} battles to {args.output}")


if __name__ == "__main__":
    main()
