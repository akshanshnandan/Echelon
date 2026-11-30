"""Matched candidate-only tournament: one command and one observation per turn."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from random import Random

from .arena import AgentInfo, CandidateAgent, evolutionary_agent, ppo_agent
from .baselines import select_action
from .tournament import export_csv, round_robin


BASELINES = ("uniform", "weighted", "candidate_heuristic")


def baseline_agent(name):
    if name not in BASELINES:
        raise ValueError("Unknown equal-budget baseline")
    state = {"key": None, "rng": None}

    def policy(observation, mask, view):
        battle = view.battle
        key = (battle.seed, battle.map_name, view.current_army,
               tuple(unit.kind for unit in view._units(view.current_army)))
        if state["key"] != key:
            state["key"] = key
            state["rng"] = Random(f"equal-budget-v1:{name}:{key}")
        return select_action(view, name, state["rng"])

    return CandidateAgent(AgentInfo(f"candidate-{name}", "candidate-baseline"), policy)


def factories(*, cem_checkpoint: Path, ppo_checkpoints: dict[str, Path]):
    cem_checkpoint = Path(cem_checkpoint)
    cem = json.loads(cem_checkpoint.read_text(encoding="utf-8"))
    weights = cem["best"]["weights"]
    result = {name: (lambda name=name: baseline_agent(name)) for name in BASELINES}
    result["cem"] = lambda: evolutionary_agent(weights)
    provenance = {"cem_sha256": hashlib.sha256(cem_checkpoint.read_bytes()).hexdigest()}
    for name, checkpoint in ppo_checkpoints.items():
        checkpoint = Path(checkpoint)
        if name in result or not checkpoint.is_file():
            raise ValueError("PPO name collides with a baseline or checkpoint is missing")
        agent = ppo_agent(checkpoint, name)
        result[name] = lambda agent=agent: agent
        provenance[f"{name}_sha256"] = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    return result, provenance


def compare(*, seeds=range(4), cem_checkpoint: Path,
            ppo_checkpoints: dict[str, Path] | None = None):
    agents, provenance = factories(cem_checkpoint=cem_checkpoint,
                                   ppo_checkpoints=ppo_checkpoints or {})
    result = round_robin(agents, seeds=seeds, simultaneous_candidates=True)
    for row in result["battles"]:
        if any(row["command_counts"][army] > row["decision_counts"][army]
               for army in ("Blue", "Red")):
            raise RuntimeError("Equal-command budget was violated")
    result.update({"comparison_type": "equal_candidate_command_budget_v1",
                   "candidate_action_version": 1,
                   "max_commands_per_army_per_decision": 1,
                   "provenance": provenance,
                   "limitations": ["Blue commands are applied before Red commands after both choices are frozen.",
                                   "Random policies use independent seeded streams; state trajectories still diverge.",
                                   "Results are development diagnostics, not reserved final testing."]})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cem-checkpoint", type=Path, default=Path("docs/command_cem_checkpoint_v1.json"))
    parser.add_argument("--ppo", action="append", default=[], metavar="NAME=PATH")
    parser.add_argument("--seeds", type=int, default=4)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not 1 <= args.seeds <= 20:
        parser.error("Use 1 to 20 development reset seeds")
    ppo = dict(item.split("=", 1) for item in args.ppo)
    result = compare(seeds=range(args.seeds), cem_checkpoint=args.cem_checkpoint,
                     ppo_checkpoints={name: Path(path) for name, path in ppo.items()})
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    export_csv(result, args.output.with_suffix(".csv"))
    print(json.dumps({"battles": len(result["battles"]), "matrix": result["matrix"]}, indent=2))


if __name__ == "__main__":
    main()
