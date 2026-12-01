"""Bounded MaskablePPO training for Command v4 candidate actions.

Heavy ML imports stay in this research module, outside the web dependency set.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
from pathlib import Path
from time import perf_counter

import gymnasium
import numpy
import torch
import stable_baselines3
import sb3_contrib
from sb3_contrib import MaskablePPO
from stable_baselines3.common.callbacks import BaseCallback

from .env import ACTION_VERSION, OBSERVATION_VERSION, CommandEnv
from .entity_encoder import EntityEncoder
from .resources import directory_mb, process_memory_mb
from .scenario_plan import EpisodeLedger

def parameter_hash(model):
    digest = hashlib.sha256()
    for name, tensor in model.policy.state_dict().items():
        digest.update(name.encode())
        digest.update(tensor.detach().cpu().numpy().tobytes())
    return digest.hexdigest()


class BudgetCallback(BaseCallback):
    def __init__(self, *, output: Path, started: float, max_minutes: float,
                 max_memory_mb: float, max_disk_mb: float, checkpoint_steps: int,
                 initial_steps: int = 0):
        super().__init__()
        self.output, self.started = output, started
        self.max_minutes, self.max_memory_mb = max_minutes, max_memory_mb
        self.max_disk_mb, self.checkpoint_steps = max_disk_mb, checkpoint_steps
        self.initial_steps = initial_steps
        self.history = []
        self.episodes = 0
        self.invalid_actions = 0
        self.episode_rewards = []
        self.episode_returns = []
        self.current_returns = []
        self.stop_reason = None
        self.next_checkpoint = checkpoint_steps

    def _on_step(self):
        rewards = self.locals.get("rewards", [])
        if len(self.current_returns) != len(rewards):
            self.current_returns = [0.0] * len(rewards)
        for index, (done, reward, info) in enumerate(zip(self.locals.get("dones", []),
                                                          rewards, self.locals.get("infos", []))):
            if not numpy.isfinite(reward):
                raise RuntimeError("Non-finite training reward")
            self.current_returns[index] += float(reward)
            self.episodes += bool(done)
            self.invalid_actions += info.get("invalid_actions", 0) if done else 0
            if done:
                self.episode_rewards.append(float(reward))
                self.episode_returns.append(self.current_returns[index])
                self.current_returns[index] = 0.0
        if self.num_timesteps % 64 == 0:
            if (perf_counter() - self.started) / 60 >= self.max_minutes:
                self.stop_reason = "runtime_limit"
            elif process_memory_mb() >= self.max_memory_mb:
                self.stop_reason = "memory_limit"
            elif directory_mb(self.output) >= self.max_disk_mb:
                self.stop_reason = "disk_limit"
        return self.stop_reason is None

    def _on_rollout_end(self):
        elapsed = perf_counter() - self.started
        values = self.model.logger.name_to_value
        self.history.append({"steps": self.num_timesteps, "wall_seconds": elapsed,
                             "decisions_per_second": (self.num_timesteps - self.initial_steps) / max(elapsed, 1e-9),
                             "episodes": self.episodes, "invalid_actions": self.invalid_actions,
                             "mean_terminal_reward_100": (sum(self.episode_rewards[-100:]) /
                                                          len(self.episode_rewards[-100:])
                                                          if self.episode_rewards else None),
                             "mean_episode_return_100": (sum(self.episode_returns[-100:]) /
                                                         len(self.episode_returns[-100:])
                                                         if self.episode_returns else None),
                             "policy_loss": values.get("train/policy_gradient_loss"),
                             "value_loss": values.get("train/value_loss"),
                             "entropy_loss": values.get("train/entropy_loss")})
        if self.num_timesteps >= self.next_checkpoint:
            self.model.save(self.output / f"checkpoint_{self.num_timesteps}.zip")
            self.next_checkpoint += self.checkpoint_steps


def train(*, output: Path, seed: int, steps: int, opponent: str = "balanced",
          architecture: str = "mlp", resume: Path | None = None, max_steps=100_000, max_minutes=30.0,
          max_memory_mb=4096.0, max_disk_mb=512.0, checkpoint_steps=2048,
          scenario_seed=73, experiment_id=None, torch_threads=1, action_version=ACTION_VERSION,
          reward_version=1):
    if not 1 <= steps <= max_steps or not 1 <= checkpoint_steps <= max_steps:
        raise ValueError("Training step limits are invalid")
    if min(max_minutes, max_memory_mb, max_disk_mb) <= 0:
        raise ValueError("Resource limits must be positive")
    if opponent not in ("balanced", "mixture"):
        raise ValueError("Unknown training opponent configuration")
    if architecture not in ("mlp", "entity"):
        raise ValueError("Unknown training architecture")
    if action_version not in (1, 2):
        raise ValueError("Unsupported Command action version")
    if reward_version not in (1, 2):
        raise ValueError("Unsupported Command reward version")
    if not isinstance(torch_threads, int) or not 1 <= torch_threads <= (os.cpu_count() or 1):
        raise ValueError("Torch thread count is invalid")
    torch.set_num_threads(torch_threads)
    output = Path(output)
    if output.is_dir() and any(output.iterdir()) and (
        resume is None or not (output / "scenario_config.json").is_file()
    ):
        raise ValueError("Training output already exists; use a new experiment ID or matching resume")
    output.mkdir(parents=True, exist_ok=True)
    if directory_mb(output) >= max_disk_mb:
        raise ValueError("Output directory already exceeds disk limit")
    opponents = "balanced" if opponent == "balanced" else ("balanced", "aggressive", "defensive")
    prior_path = output / "metadata.json"
    prior = json.loads(prior_path.read_text(encoding="utf-8")) if resume and prior_path.is_file() else None
    if prior is not None:
        if (prior["seed"] != seed or prior["architecture"] != architecture or
                prior["opponent"] != opponent or prior["action_version"] != action_version or
                prior.get("reward_version", 1) != reward_version or
                hashlib.sha256(Path(resume).read_bytes()).hexdigest() != prior["checkpoint_sha256"]):
            raise ValueError("Resume seed, architecture, opponent, or checkpoint differs from prior run")
    ledger = EpisodeLedger(output=output, experiment_id=experiment_id or output.name,
                           scenario_seed=scenario_seed,
                           opponents=(opponents,) if isinstance(opponents, str) else opponents,
                           resume=resume is not None and (output / "scenario_config.json").exists())
    env = CommandEnv(opponent=opponents, scenario_source=ledger, action_version=action_version,
                     reward_version=reward_version)
    if resume:
        model = MaskablePPO.load(resume, env=env, device="cpu")
        actual_architecture = ("entity" if isinstance(model.policy.features_extractor, EntityEncoder)
                               else "mlp")
        if model.seed != seed or actual_architecture != architecture:
            raise ValueError("Resume checkpoint seed or architecture is incompatible")
    else:
        policy_kwargs = ({"features_extractor_class": EntityEncoder} if architecture == "entity" else None)
        model = MaskablePPO("MlpPolicy", env, seed=seed, n_steps=64, batch_size=64,
                            learning_rate=3e-4, gamma=0.99, verbose=0, device="cpu",
                            policy_kwargs=policy_kwargs)
    initial_steps = model.num_timesteps
    before = parameter_hash(model)
    started = perf_counter()
    callback = BudgetCallback(output=output, started=started, max_minutes=max_minutes,
                              max_memory_mb=max_memory_mb, max_disk_mb=max_disk_mb,
                              checkpoint_steps=checkpoint_steps,
                              initial_steps=initial_steps)
    if resume:
        callback.next_checkpoint = model.num_timesteps + checkpoint_steps
    model.learn(total_timesteps=steps, callback=callback, reset_num_timesteps=resume is None)
    final_path = output / "train_final.zip"
    model.save(final_path)
    if directory_mb(output) > max_disk_mb:
        raise RuntimeError("Training artifacts exceeded disk limit")
    after = parameter_hash(model)
    loaded = MaskablePPO.load(final_path, env=env, device="cpu")
    # A save/load parity check must not allocate a development episode or move
    # the durable training cursor.
    obs = model._last_obs[0]
    mask = env.action_masks()
    original_action, _ = model.predict(obs, action_masks=mask, deterministic=True)
    loaded_action, _ = loaded.predict(obs, action_masks=mask, deterministic=True)
    if int(original_action) != int(loaded_action) or not mask[int(loaded_action)]:
        raise RuntimeError("Checkpoint inference parity failed")
    segment_seconds = perf_counter() - started
    terminal_reward_sum = (prior.get("terminal_reward_sum", 0) if prior else 0) + sum(callback.episode_rewards)
    episode_return_sum = (prior.get("episode_return_sum", prior.get("terminal_reward_sum", 0)) if prior else 0) + sum(callback.episode_returns)
    total_episodes = len(ledger.completed)
    checkpoint_sha256 = hashlib.sha256(final_path.read_bytes()).hexdigest()
    segment = {"start_steps": initial_steps,
               "end_steps": model.num_timesteps, "requested_additional_steps": steps,
               "torch_threads": torch_threads,
               "wall_seconds": segment_seconds,
               "termination_reason": callback.stop_reason or "target_steps",
               "checkpoint_sha256": checkpoint_sha256}
    metadata = {
        "schema_version": 1, "ruleset_version": 4,
        "observation_version": OBSERVATION_VERSION, "action_version": action_version,
        "reward_version": reward_version,
        "algorithm": "MaskablePPO", "architecture": architecture,
        "parameter_count": sum(parameter.numel() for parameter in model.policy.parameters()),
        "opponent": opponent, "seed": seed, "requested_steps": steps,
        "experiment_id": ledger.config["experiment_id"],
        "torch_threads": torch_threads,
        "scenario_seed": scenario_seed, "scenario_manifest_sha256": ledger.config["manifest_sha256"],
        "scenario_allocations": len(ledger.allocations),
        "completed_scenario_episodes": len(ledger.completed),
        "episode_log": str(ledger.log_path),
        "completed_steps": model.num_timesteps, "resume_from": str(resume) if resume else None,
        "before_parameter_hash": before, "after_parameter_hash": after,
        "parameters_changed": before != after,
        "checkpoint": str(final_path), "checkpoint_sha256": checkpoint_sha256,
        "reload_prediction_matches": True, "episodes": total_episodes,
        "invalid_actions": (prior["invalid_actions"] if prior else 0) + callback.invalid_actions,
        "terminal_reward_sum": terminal_reward_sum,
        "mean_terminal_reward": terminal_reward_sum / total_episodes if total_episodes else None,
        "episode_return_sum": episode_return_sum,
        "mean_episode_return": episode_return_sum / total_episodes if total_episodes else None,
        "stop_reason": callback.stop_reason,
        "termination_reason": callback.stop_reason or "target_steps",
        "wall_seconds": (prior["wall_seconds"] if prior else 0) + segment_seconds,
        "peak_observed_memory_mb": process_memory_mb(),
        "artifact_mb": directory_mb(output),
        "rollouts": (prior.get("rollouts", []) if prior else []) + callback.history,
        "segments": (prior.get("segments", []) if prior else []) + [segment],
        "hardware": {"platform": platform.platform(), "processor": platform.processor(),
                     "cpu_count": os.cpu_count()},
        "versions": {"python": platform.python_version(), "gymnasium": gymnasium.__version__,
                     "numpy": numpy.__version__, "torch": torch.__version__,
                     "stable_baselines3": stable_baselines3.__version__,
                     "sb3_contrib": sb3_contrib.__version__},
    }
    temporary = output / "metadata.json.tmp"
    temporary.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    os.replace(temporary, output / "metadata.json")
    env.close()
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--steps", type=int, default=256)
    parser.add_argument("--opponent", choices=("balanced", "mixture"), default="balanced")
    parser.add_argument("--architecture", choices=("mlp", "entity"), default="mlp")
    parser.add_argument("--action-version", type=int, choices=(1, 2), default=1)
    parser.add_argument("--reward-version", type=int, choices=(1, 2), default=1)
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--max-steps", type=int, default=100_000)
    parser.add_argument("--max-minutes", type=float, default=30)
    parser.add_argument("--max-memory-mb", type=float, default=4096)
    parser.add_argument("--max-disk-mb", type=float, default=512)
    parser.add_argument("--checkpoint-steps", type=int, default=2048)
    parser.add_argument("--scenario-seed", type=int, default=73)
    parser.add_argument("--experiment-id")
    parser.add_argument("--torch-threads", type=int, default=1)
    args = parser.parse_args()
    result = train(**vars(args))
    print(json.dumps({key: result[key] for key in ("completed_steps", "parameters_changed",
                                               "reload_prediction_matches", "episodes", "invalid_actions",
                                               "stop_reason", "wall_seconds", "checkpoint")}, indent=2))


if __name__ == "__main__":
    main()
