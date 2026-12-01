"""Explicit-scenario, staged Command PPO self-play with durable continuation.

This is a new experiment. The historical selfplay.py and its artifacts remain
unchanged; only trusted local checkpoints may be loaded.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
from pathlib import Path
from random import Random
from time import perf_counter

import torch
from sb3_contrib import MaskablePPO

from .arena import ScriptedAgent, ppo_agent
from .env import CommandEnv
from .scenario_plan import DEFAULT_MANIFEST, load_manifest, scenario_at
from .train import BudgetCallback, directory_mb, parameter_hash, process_memory_mb

SELFPLAY_INDEX_START = 30_000


def digest(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_json(path: Path, value) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2), encoding="utf-8")
    os.replace(temporary, path)


class EpisodeOpponent:
    def __init__(self, agent, army: str, interval: int):
        self.agent, self.army, self.interval = agent, army, interval
        self.identifier = agent.info.identifier

    def reset(self, battle):
        if isinstance(self.agent, ScriptedAgent):
            self.agent.interval = self.interval
        self.agent.reset(battle, self.army)

    def decide(self, battle):
        if not battle.finished and battle.tick % self.interval == 0:
            self.agent.act(battle, self.army)


class SelfPlaySource:
    """Append-only actual simulator/opponent assignments for one frozen stage."""

    def __init__(self, *, output: Path, experiment_id: str, stage: int,
                 scenario_seed: int, opponent_seed: int, history: list[Path],
                 independent: Path, resume: bool):
        self.output = Path(output)
        self.output.mkdir(parents=True, exist_ok=True)
        self.manifest = load_manifest()
        self.history = {"frozen-" + digest(path)[:12]: Path(path) for path in history}
        self.independent_id = "independent-" + digest(independent)[:12]
        self.paths = {**self.history, self.independent_id: Path(independent)}
        self.agents = {name: ppo_agent(path, name) for name, path in self.paths.items()}
        self.stage, self.scenario_seed, self.opponent_seed = stage, scenario_seed, opponent_seed
        self.log_path = self.output / "episodes.jsonl"
        self.config_path = self.output / "scenario_config.json"
        self.config = {"schema_version": 2, "experiment_id": experiment_id,
                       "stage": stage, "scenario_seed": scenario_seed,
                       "scenario_index_start": SELFPLAY_INDEX_START,
                       "opponent_seed": opponent_seed,
                       "manifest_sha256": digest(DEFAULT_MANIFEST),
                       "history": {name: digest(path) for name, path in self.history.items()},
                       "independent": {self.independent_id: digest(independent)}}
        if self.config_path.exists():
            if not resume or json.loads(self.config_path.read_text(encoding="utf-8")) != self.config:
                raise ValueError("Self-play scenario configuration differs from continuation")
        elif resume:
            raise ValueError("Self-play continuation has no scenario configuration")
        else:
            write_json(self.config_path, self.config)
        self.allocations = []
        self.completed = set()
        if self.log_path.exists():
            for line in self.log_path.read_text(encoding="utf-8").splitlines():
                event = json.loads(line)
                if event["event"] == "allocated":
                    expected = self.scenario_at(len(self.allocations))
                    if event["index"] != len(self.allocations) or event["scenario"] != expected:
                        raise ValueError("Self-play allocation ledger differs from frozen stage")
                    self.allocations.append(event)
                elif event["event"] == "completed":
                    if event["index"] >= len(self.allocations) or event["index"] in self.completed:
                        raise ValueError("Invalid self-play completion ledger")
                    self.completed.add(event["index"])
                else:
                    raise ValueError("Unknown self-play ledger event")
        self.active_index = None

    def scenario_at(self, index: int) -> dict:
        if not 0 <= index < 10_000:
            raise ValueError("Self-play stage scenario allocation is exhausted")
        global_index = SELFPLAY_INDEX_START + self.stage * 10_000 + index
        scenario = scenario_at(self.manifest, index=global_index,
                               scenario_seed=self.scenario_seed,
                               opponents=("balanced", "aggressive", "defensive"))
        rng = Random(f"selfplay-v2:{self.opponent_seed}:{global_index}")
        category = rng.choices(("scripted", "history", "independent"), weights=(5, 3, 2))[0]
        if category == "scripted":
            opponent_id = "scripted-" + scenario["opponent"]
        elif category == "history":
            opponent_id = rng.choice(list(self.history))
        else:
            opponent_id = self.independent_id
        scenario["opponent"] = opponent_id
        return scenario

    def _append(self, event):
        with self.log_path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(event, sort_keys=True, separators=(",", ":")) + "\n")
            handle.flush()
            os.fsync(handle.fileno())

    def next(self, *, environment_reset_seed=None):
        index = len(self.allocations)
        scenario = self.scenario_at(index)
        event = {"event": "allocated", "index": index,
                 "experiment_id": self.config["experiment_id"],
                 "environment_reset_seed": environment_reset_seed, "scenario": scenario}
        self._append(event)
        self.allocations.append(event)
        self.active_index = index
        identifier = scenario["opponent"]
        agent = (ScriptedAgent(identifier.removeprefix("scripted-"))
                 if identifier.startswith("scripted-") else self.agents[identifier])
        enemy_army = "Red" if scenario["agent_army"] == "Blue" else "Blue"
        return {**scenario, "opponent": EpisodeOpponent(agent, enemy_army, scenario["decision_ticks"])}

    def complete(self, *, winner, reason, decisions, invalid_actions):
        if self.active_index is None or self.active_index in self.completed:
            raise ValueError("No active self-play episode to complete")
        self._append({"event": "completed", "index": self.active_index,
                      "winner": winner, "reason": reason, "decisions": decisions,
                      "invalid_actions": invalid_actions})
        self.completed.add(self.active_index)
        self.active_index = None

    def selection_counts(self):
        counts = {}
        for event in self.allocations:
            name = event["scenario"]["opponent"]
            counts[name] = counts.get(name, 0) + 1
        return counts


class DurableCallback(BudgetCallback):
    def __init__(self, *, resume_path: Path, stage: int, prior_rollouts: list,
                 prior_wall_seconds: float, prior_invalid_actions: int, **kwargs):
        super().__init__(**kwargs)
        self.resume_path, self.stage = resume_path, stage
        self.prior_rollouts = prior_rollouts
        self.prior_wall_seconds = prior_wall_seconds
        self.prior_invalid_actions = prior_invalid_actions

    def save_pointer(self, checkpoint: Path, *, steps_override: int | None = None):
        write_json(self.resume_path, {"stage": self.stage,
                                      "steps": self.num_timesteps if steps_override is None else steps_override,
                                      "checkpoint": str(checkpoint),
                                      "checkpoint_sha256": digest(checkpoint),
                                      "rollouts": self.prior_rollouts + self.history,
                                      "wall_seconds": self.prior_wall_seconds + perf_counter() - self.started,
                                      "invalid_actions": self.prior_invalid_actions + self.invalid_actions})

    def _on_rollout_end(self):
        before = self.next_checkpoint
        super()._on_rollout_end()
        if self.num_timesteps >= before:
            checkpoint = self.output / f"checkpoint_{self.num_timesteps}.zip"
            self.save_pointer(checkpoint)


def train_selfplay_v2(*, start_checkpoint: Path, independent_checkpoint: Path,
                      output: Path, experiment_id: str, stages=2, steps_per_stage=8192,
                      scenario_seed=73, opponent_seed=577, max_history=3,
                      max_total_minutes=30.0, max_stage_minutes=12.0,
                      max_memory_mb=4096.0, max_disk_mb=160.0,
                      checkpoint_steps=2048, torch_threads=1):
    if (not 1 <= stages <= 4 or not 64 <= steps_per_stage <= 50_000 or
            steps_per_stage % 64 or not 1 <= max_history <= 4 or
            checkpoint_steps < 64 or checkpoint_steps % 64 or
            min(max_total_minutes, max_stage_minutes, max_memory_mb, max_disk_mb) <= 0 or
            not 1 <= torch_threads <= (os.cpu_count() or 1)):
        raise ValueError("Invalid bounded self-play configuration")
    torch.set_num_threads(torch_threads)
    start_checkpoint, independent_checkpoint = Path(start_checkpoint), Path(independent_checkpoint)
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    config = {"schema_version": 2, "experiment_id": experiment_id,
              "start_sha256": digest(start_checkpoint),
              "independent_sha256": digest(independent_checkpoint),
              "stages": stages, "steps_per_stage": steps_per_stage,
              "scenario_seed": scenario_seed,
              "scenario_index_start": SELFPLAY_INDEX_START,
              "opponent_seed": opponent_seed,
              "max_history": max_history, "checkpoint_steps": checkpoint_steps}
    config_path = output / "experiment_config.json"
    if config_path.exists():
        if json.loads(config_path.read_text(encoding="utf-8")) != config:
            raise ValueError("Self-play experiment configuration changed")
    elif any(output.iterdir()):
        raise ValueError("Self-play output exists without pinned configuration")
    else:
        write_json(config_path, config)
    source_model = MaskablePPO.load(start_checkpoint, device="cpu")
    source_steps = source_model.num_timesteps
    started = perf_counter()
    progress_path = output / "progress.json"
    progress = json.loads(progress_path.read_text(encoding="utf-8")) if progress_path.exists() else {
        "schema_version": 2, "experiment_id": experiment_id, "stages": []}
    for stage in range(stages):
        target = source_steps + (stage + 1) * steps_per_stage
        completed_path = output / f"stage_{stage + 1}.json"
        stage_checkpoint = output / f"stage_{stage + 1}.zip"
        if completed_path.exists():
            completed = json.loads(completed_path.read_text(encoding="utf-8"))
            if completed["steps"] != target or digest(stage_checkpoint) != completed["checkpoint_sha256"]:
                raise ValueError("Completed self-play stage hash or step count differs")
            continue
        remaining = max_total_minutes - (perf_counter() - started) / 60
        if remaining <= 0:
            break
        history = [start_checkpoint] + [output / f"stage_{index}.zip" for index in range(1, stage + 1)]
        history = history[-max_history:]
        stage_dir = output / f"stage_{stage + 1}_episodes"
        resume_path = output / "resume.json"
        pointer = json.loads(resume_path.read_text(encoding="utf-8")) if resume_path.exists() else None
        if pointer and pointer["stage"] == stage + 1:
            checkpoint = Path(pointer["checkpoint"])
            if digest(checkpoint) != pointer["checkpoint_sha256"]:
                raise ValueError("Self-play resume checkpoint hash differs")
            prior_rollouts = pointer.get("rollouts", [])
            prior_wall_seconds = pointer.get("wall_seconds", 0.0)
            prior_invalid_actions = pointer.get("invalid_actions", 0)
        else:
            checkpoint = start_checkpoint if stage == 0 else output / f"stage_{stage}.zip"
            prior_rollouts, prior_wall_seconds, prior_invalid_actions = [], 0.0, 0
        source = SelfPlaySource(output=stage_dir, experiment_id=experiment_id, stage=stage,
                                scenario_seed=scenario_seed, opponent_seed=opponent_seed,
                                history=history, independent=independent_checkpoint,
                                resume=(stage_dir / "scenario_config.json").exists())
        env = CommandEnv(scenario_source=source)
        model = MaskablePPO.load(checkpoint, env=env, device="cpu")
        stage_start = start_checkpoint if stage == 0 else output / f"stage_{stage}.zip"
        before = parameter_hash(MaskablePPO.load(stage_start, device="cpu"))
        stage_started = perf_counter()
        callback = DurableCallback(output=output, resume_path=resume_path, stage=stage + 1,
                                   prior_rollouts=prior_rollouts,
                                   prior_wall_seconds=prior_wall_seconds,
                                   prior_invalid_actions=prior_invalid_actions,
                                   started=stage_started,
                                   max_minutes=min(max_stage_minutes, remaining),
                                   max_memory_mb=max_memory_mb, max_disk_mb=max_disk_mb,
                                   checkpoint_steps=checkpoint_steps,
                                   initial_steps=model.num_timesteps)
        callback.next_checkpoint = model.num_timesteps + checkpoint_steps
        additional = target - model.num_timesteps
        if additional > 0:
            model.learn(total_timesteps=additional, callback=callback, reset_num_timesteps=False)
            if not callback.history or callback.history[-1]["steps"] < model.num_timesteps:
                # SB3 need not call rollout-end when a budget stops mid-rollout.
                callback._on_rollout_end()
        current = output / "working.zip"
        model.save(current)
        if directory_mb(output) > max_disk_mb:
            raise RuntimeError("Self-play artifacts exceeded disk limit")
        callback.save_pointer(current, steps_override=model.num_timesteps)
        result = {"stage": stage + 1, "steps": model.num_timesteps,
                  "additional_decisions": model.num_timesteps - (target - steps_per_stage),
                  "episodes": len(source.completed), "allocations": len(source.allocations),
                  "opponent_selections": source.selection_counts(),
                  "invalid_actions": prior_invalid_actions + callback.invalid_actions,
                  "parameters_changed": before != parameter_hash(model),
                  "wall_seconds": prior_wall_seconds + perf_counter() - stage_started,
                  "peak_observed_memory_mb": process_memory_mb(),
                  "termination_reason": callback.stop_reason or ("target_steps" if model.num_timesteps >= target else "interrupted"),
                  "rollouts": prior_rollouts + callback.history}
        if model.num_timesteps >= target:
            shutil.copyfile(current, stage_checkpoint)
            result["checkpoint_sha256"] = digest(stage_checkpoint)
            loaded = MaskablePPO.load(stage_checkpoint, env=env, device="cpu")
            observation = model._last_obs[0]
            mask = env.action_masks()
            original_action, _ = model.predict(observation, action_masks=mask, deterministic=True)
            loaded_action, _ = loaded.predict(observation, action_masks=mask, deterministic=True)
            if int(original_action) != int(loaded_action) or not mask[int(loaded_action)]:
                raise RuntimeError("Self-play checkpoint inference parity failed")
            result["reload_prediction_matches"] = True
            write_json(completed_path, result)
            callback.save_pointer(stage_checkpoint, steps_override=model.num_timesteps)
            progress["stages"] = [json.loads((output / f"stage_{index}.json").read_text(encoding="utf-8"))
                                  for index in range(1, stage + 2)]
            write_json(progress_path, progress)
        else:
            progress["interrupted"] = result
            write_json(progress_path, progress)
            env.close()
            return progress
        env.close()
    progress.pop("interrupted", None)
    progress["status"] = "completed" if len(progress["stages"]) == stages else "runtime_limit"
    write_json(progress_path, progress)
    return progress


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start-checkpoint", type=Path, required=True)
    parser.add_argument("--independent-checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--experiment-id", required=True)
    parser.add_argument("--stages", type=int, default=2)
    parser.add_argument("--steps-per-stage", type=int, default=8192)
    parser.add_argument("--scenario-seed", type=int, default=73)
    parser.add_argument("--opponent-seed", type=int, default=577)
    parser.add_argument("--max-history", type=int, default=3)
    parser.add_argument("--max-total-minutes", type=float, default=30)
    parser.add_argument("--max-stage-minutes", type=float, default=12)
    parser.add_argument("--max-memory-mb", type=float, default=4096)
    parser.add_argument("--max-disk-mb", type=float, default=160)
    parser.add_argument("--checkpoint-steps", type=int, default=2048)
    parser.add_argument("--torch-threads", type=int, default=1)
    print(json.dumps(train_selfplay_v2(**vars(parser.parse_args())), indent=2))


if __name__ == "__main__":
    main()
