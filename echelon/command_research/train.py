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
from sb3_contrib import MaskablePPO
from stable_baselines3.common.callbacks import BaseCallback

from .env import ACTION_VERSION, OBSERVATION_VERSION, CommandEnv
from .entity_encoder import EntityEncoder


def process_memory_mb():
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
                        ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
                        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                        ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]
        counters = Counters()
        counters.cb = ctypes.sizeof(counters)
        psapi = ctypes.WinDLL("psapi", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = (wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD)
        if not psapi.GetProcessMemoryInfo(kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
            raise OSError(ctypes.get_last_error(), "Could not measure process memory")
        return counters.WorkingSetSize / 2**20
    import resource
    usage = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return usage / (1024 if platform.system() != "Darwin" else 2**20)


def directory_mb(path: Path):
    return sum(file.stat().st_size for file in path.rglob("*") if file.is_file()) / 2**20


def parameter_hash(model):
    digest = hashlib.sha256()
    for name, tensor in model.policy.state_dict().items():
        digest.update(name.encode())
        digest.update(tensor.detach().cpu().numpy().tobytes())
    return digest.hexdigest()


class BudgetCallback(BaseCallback):
    def __init__(self, *, output: Path, started: float, max_minutes: float,
                 max_memory_mb: float, max_disk_mb: float, checkpoint_steps: int):
        super().__init__()
        self.output, self.started = output, started
        self.max_minutes, self.max_memory_mb = max_minutes, max_memory_mb
        self.max_disk_mb, self.checkpoint_steps = max_disk_mb, checkpoint_steps
        self.history = []
        self.episodes = 0
        self.invalid_actions = 0
        self.episode_rewards = []
        self.stop_reason = None
        self.next_checkpoint = checkpoint_steps

    def _on_step(self):
        for done, reward, info in zip(self.locals.get("dones", []),
                                      self.locals.get("rewards", []), self.locals.get("infos", [])):
            self.episodes += bool(done)
            self.invalid_actions += info.get("invalid_actions", 0) if done else 0
            if done:
                if not numpy.isfinite(reward):
                    raise RuntimeError("Non-finite training reward")
                self.episode_rewards.append(float(reward))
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
                             "decisions_per_second": self.num_timesteps / max(elapsed, 1e-9),
                             "episodes": self.episodes, "invalid_actions": self.invalid_actions,
                             "mean_terminal_reward_100": (sum(self.episode_rewards[-100:]) /
                                                          len(self.episode_rewards[-100:])
                                                          if self.episode_rewards else None),
                             "policy_loss": values.get("train/policy_gradient_loss"),
                             "value_loss": values.get("train/value_loss"),
                             "entropy_loss": values.get("train/entropy_loss")})
        if self.num_timesteps >= self.next_checkpoint:
            self.model.save(self.output / f"checkpoint_{self.num_timesteps}.zip")
            self.next_checkpoint += self.checkpoint_steps


def train(*, output: Path, seed: int, steps: int, opponent: str = "balanced",
          architecture: str = "mlp", resume: Path | None = None, max_steps=100_000, max_minutes=30.0,
          max_memory_mb=4096.0, max_disk_mb=512.0, checkpoint_steps=2048):
    if not 1 <= steps <= max_steps or not 1 <= checkpoint_steps <= max_steps:
        raise ValueError("Training step limits are invalid")
    if min(max_minutes, max_memory_mb, max_disk_mb) <= 0:
        raise ValueError("Resource limits must be positive")
    if opponent not in ("balanced", "mixture"):
        raise ValueError("Unknown training opponent configuration")
    if architecture not in ("mlp", "entity"):
        raise ValueError("Unknown training architecture")
    output.mkdir(parents=True, exist_ok=True)
    if directory_mb(output) >= max_disk_mb:
        raise ValueError("Output directory already exceeds disk limit")
    opponents = "balanced" if opponent == "balanced" else ("balanced", "aggressive", "defensive")
    env = CommandEnv(opponent=opponents)
    env.reset(seed=1000 + seed)  # Disjoint from development seeds 0–19.
    if resume:
        model = MaskablePPO.load(resume, env=env, device="cpu")
    else:
        policy_kwargs = ({"features_extractor_class": EntityEncoder} if architecture == "entity" else None)
        model = MaskablePPO("MlpPolicy", env, seed=seed, n_steps=64, batch_size=64,
                            learning_rate=3e-4, gamma=0.99, verbose=0, device="cpu",
                            policy_kwargs=policy_kwargs)
    before = parameter_hash(model)
    started = perf_counter()
    callback = BudgetCallback(output=output, started=started, max_minutes=max_minutes,
                              max_memory_mb=max_memory_mb, max_disk_mb=max_disk_mb,
                              checkpoint_steps=checkpoint_steps)
    if resume:
        callback.next_checkpoint = model.num_timesteps + checkpoint_steps
    model.learn(total_timesteps=steps, callback=callback, reset_num_timesteps=resume is None)
    final_path = output / "train_final.zip"
    model.save(final_path)
    if directory_mb(output) > max_disk_mb:
        raise RuntimeError("Training artifacts exceeded disk limit")
    after = parameter_hash(model)
    loaded = MaskablePPO.load(final_path, env=env, device="cpu")
    obs, _ = env.reset(seed=19)
    mask = env.action_masks()
    original_action, _ = model.predict(obs, action_masks=mask, deterministic=True)
    loaded_action, _ = loaded.predict(obs, action_masks=mask, deterministic=True)
    if int(original_action) != int(loaded_action) or not mask[int(loaded_action)]:
        raise RuntimeError("Checkpoint inference parity failed")
    metadata = {
        "schema_version": 1, "ruleset_version": 4,
        "observation_version": OBSERVATION_VERSION, "action_version": ACTION_VERSION,
        "algorithm": "MaskablePPO", "architecture": architecture,
        "parameter_count": sum(parameter.numel() for parameter in model.policy.parameters()),
        "opponent": opponent, "seed": seed, "requested_steps": steps,
        "completed_steps": model.num_timesteps, "resume_from": str(resume) if resume else None,
        "before_parameter_hash": before, "after_parameter_hash": after,
        "parameters_changed": before != after,
        "checkpoint": str(final_path), "checkpoint_sha256": hashlib.sha256(final_path.read_bytes()).hexdigest(),
        "reload_prediction_matches": True, "episodes": callback.episodes,
        "invalid_actions": callback.invalid_actions,
        "mean_terminal_reward": (sum(callback.episode_rewards) / len(callback.episode_rewards)
                                 if callback.episode_rewards else None),
        "stop_reason": callback.stop_reason,
        "wall_seconds": perf_counter() - started,
        "peak_observed_memory_mb": process_memory_mb(),
        "artifact_mb": directory_mb(output), "rollouts": callback.history,
        "hardware": {"platform": platform.platform(), "processor": platform.processor(),
                     "cpu_count": os.cpu_count()},
        "versions": {"python": platform.python_version(), "gymnasium": gymnasium.__version__,
                     "numpy": numpy.__version__, "torch": torch.__version__},
    }
    (output / "metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    env.close()
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--steps", type=int, default=256)
    parser.add_argument("--opponent", choices=("balanced", "mixture"), default="balanced")
    parser.add_argument("--architecture", choices=("mlp", "entity"), default="mlp")
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--max-steps", type=int, default=100_000)
    parser.add_argument("--max-minutes", type=float, default=30)
    parser.add_argument("--max-memory-mb", type=float, default=4096)
    parser.add_argument("--max-disk-mb", type=float, default=512)
    parser.add_argument("--checkpoint-steps", type=int, default=2048)
    args = parser.parse_args()
    result = train(**vars(args))
    print(json.dumps({key: result[key] for key in ("completed_steps", "parameters_changed",
                                               "reload_prediction_matches", "episodes", "invalid_actions",
                                               "stop_reason", "wall_seconds", "checkpoint")}, indent=2))


if __name__ == "__main__":
    main()
