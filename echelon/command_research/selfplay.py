"""Bounded PPO self-play against scripted, frozen, and independent opponents."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from random import Random
from time import perf_counter

from sb3_contrib import MaskablePPO

from .arena import ScriptedAgent, ppo_agent
from .env import CommandEnv
from .train import BudgetCallback, directory_mb, parameter_hash, process_memory_mb


class SelfPlayOpponent:
    """Seeded episode mixture; frozen policies never update during a stage."""

    def __init__(self, *, seed: int, initial_frozen: Path, independent: Path,
                 interval=30, max_history=3):
        if not 1 <= max_history <= 8 or not 1 <= interval <= 100:
            raise ValueError("Invalid self-play pool configuration")
        self.rng = Random(seed)
        self.interval = interval
        self.max_history = max_history
        self.history = []
        self.independent = ppo_agent(independent, "independent-ppo")
        self.add_frozen(initial_frozen)
        self.selection_counts = {}
        self.identifier = "self-play-mixture"

    def add_frozen(self, checkpoint: Path):
        checkpoint = Path(checkpoint)
        if not checkpoint.is_file():
            raise FileNotFoundError(checkpoint)
        identifier = "frozen-" + hashlib.sha256(checkpoint.read_bytes()).hexdigest()[:12]
        if any(agent.info.identifier == identifier for agent in self.history):
            return
        self.history.append(ppo_agent(checkpoint, identifier))
        self.history = self.history[-self.max_history:]

    def reset(self, battle):
        category = self.rng.choices(("scripted", "history", "independent"), weights=(4, 4, 2))[0]
        if category == "scripted":
            personality = self.rng.choice(("balanced", "aggressive", "defensive"))
            self.current = ScriptedAgent(personality)
            self.current.interval = self.interval
        elif category == "history":
            self.current = self.rng.choice(self.history)
        else:
            self.current = self.independent
        self.current.reset(battle, "Red")
        self.identifier = self.current.info.identifier
        self.selection_counts[self.identifier] = self.selection_counts.get(self.identifier, 0) + 1

    def decide(self, battle):
        if battle.tick % self.interval == 0 and not battle.finished:
            self.current.act(battle, "Red")


def train_selfplay(*, start_checkpoint: Path, independent_checkpoint: Path,
                   output: Path, seed=0, stages=2, steps_per_stage=2048,
                   max_minutes=5.0, max_memory_mb=4096.0, max_disk_mb=80.0):
    if not 1 <= stages <= 10 or not 64 <= steps_per_stage <= 100_000 or steps_per_stage % 64:
        raise ValueError("Invalid self-play step budget")
    if min(max_minutes, max_memory_mb, max_disk_mb) <= 0:
        raise ValueError("Invalid self-play resource limit")
    output.mkdir(parents=True, exist_ok=True)
    opponent = SelfPlayOpponent(seed=seed, initial_frozen=start_checkpoint,
                                independent=independent_checkpoint)
    env = CommandEnv(opponent=opponent)
    env.reset(seed=2000 + seed)
    model = MaskablePPO.load(start_checkpoint, env=env, device="cpu")
    started = perf_counter()
    before = parameter_hash(model)
    stage_results = []
    for stage in range(stages):
        if (perf_counter() - started) / 60 >= max_minutes:
            break
        callback = BudgetCallback(output=output, started=started,
                                  max_minutes=max_minutes, max_memory_mb=max_memory_mb,
                                  max_disk_mb=max_disk_mb, checkpoint_steps=10**9)
        model.learn(total_timesteps=steps_per_stage, callback=callback, reset_num_timesteps=False)
        checkpoint = output / f"stage_{stage + 1}.zip"
        model.save(checkpoint)
        stage_results.append({"stage": stage + 1, "total_steps": model.num_timesteps,
                              "episodes": callback.episodes, "invalid_actions": callback.invalid_actions,
                              "opponent_selections": dict(opponent.selection_counts),
                              "stop_reason": callback.stop_reason,
                              "checkpoint": str(checkpoint),
                              "checkpoint_sha256": hashlib.sha256(checkpoint.read_bytes()).hexdigest(),
                              "rollouts": callback.history})
        if callback.stop_reason:
            break
        opponent.add_frozen(checkpoint)
        if directory_mb(output) > max_disk_mb:
            raise RuntimeError("Self-play artifacts exceeded disk limit")
    if not stage_results:
        raise RuntimeError("No self-play stage completed within limit")
    final = output / "train_final.zip"
    model.save(final)
    metadata = {"schema_version": 1, "algorithm": "MaskablePPO", "training_method": "self-play mixture",
                "seed": seed, "start_checkpoint": str(start_checkpoint),
                "independent_checkpoint": str(independent_checkpoint),
                "history_pool_limit": opponent.max_history,
                "stages": stage_results, "parameters_changed": before != parameter_hash(model),
                "final_checkpoint_sha256": hashlib.sha256(final.read_bytes()).hexdigest(),
                "wall_seconds": perf_counter() - started,
                "memory_mb": process_memory_mb(), "artifact_mb": directory_mb(output)}
    (output / "metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    env.close()
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start-checkpoint", type=Path, required=True)
    parser.add_argument("--independent-checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--stages", type=int, default=2)
    parser.add_argument("--steps-per-stage", type=int, default=2048)
    parser.add_argument("--max-minutes", type=float, default=5)
    parser.add_argument("--max-memory-mb", type=float, default=4096)
    parser.add_argument("--max-disk-mb", type=float, default=80)
    result = train_selfplay(**vars(parser.parse_args()))
    print(json.dumps({key: result[key] for key in ("parameters_changed", "wall_seconds", "stages")}, indent=2))


if __name__ == "__main__":
    main()
