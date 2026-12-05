"""Reproduce a fixed-budget Maskable PPO learning pilot and mirrored evaluation."""

import argparse
from hashlib import sha256
from importlib.metadata import version
import itertools
import json
from pathlib import Path
import platform
from time import perf_counter

import numpy as np
from sb3_contrib import MaskablePPO
from stable_baselines3.common.callbacks import CheckpointCallback
import torch

from .environment import FieldEnvironment, PROTOCOL, ROOT


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def evaluate(env, plan, model, output):
    rng = np.random.default_rng(38)
    records = []
    setup = plan["scenario"]
    cases = itertools.product(plan["seeds"], plan["maps"], plan["opponents"], ("blue", "red"))
    for seed, map_name, opponent, side in cases:
        scenario = dict(setup, seed=seed, map=map_name, opponent=opponent, side=side)
        for policy in plan["compare"]:
            observation, _ = env.reset(options={"scenario": scenario})
            terminated = False
            elapsed = 0.0
            while not terminated:
                mask = env.action_masks()
                start = perf_counter()
                if policy == "ppo":
                    action, _ = model.predict(observation, action_masks=mask, deterministic=True)
                else:
                    action = rng.choice(np.flatnonzero(mask))
                elapsed += perf_counter() - start
                observation, _, terminated, _, info = env.step(action)
            replay = env.request("replay")
            if replay["digest"] != info["summary"]["digest"]:
                raise RuntimeError("Replay verification disagreed with the episode")
            if len(records) == 0:
                write_json(output / "pilot-replay.json", replay)
            records.append(dict(policy=policy, latencyMs=elapsed * 1000, **info["summary"]))
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, help="Trusted pilot checkpoint for evaluation only")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    manifest = (ROOT / "docs/phase38b/pilot-plan.json").read_text(encoding="utf-8")
    plan = json.loads(manifest)
    if plan["version"] != PROTOCOL:
        raise RuntimeError("Unsupported pilot plan")
    training = plan["training"]
    torch.set_num_threads(1)
    env = FieldEnvironment(training)
    try:
        metrics = None
        if args.checkpoint:
            checkpoint = args.checkpoint
        else:
            model = MaskablePPO("MlpPolicy", env, device="cpu", seed=training["networkSeed"], **training["ppo"])
            start = perf_counter()
            model.learn(total_timesteps=training["steps"], callback=CheckpointCallback(
                save_freq=1024, save_path=str(args.output), name_prefix="pilot"
            ))
            metrics = dict(seconds=perf_counter() - start, decisions=model.num_timesteps,
                           resets=env.episodes.copy(), completed=env.completed.copy())
            checkpoint = args.output / "final.zip"
            model.save(checkpoint)
        model = MaskablePPO.load(checkpoint, device="cpu")
        start = perf_counter()
        records = evaluate(env, plan["evaluation"], model, args.output)
        write_json(args.output / "pilot-results.json", {
            "protocol": PROTOCOL, "planSha256": sha256(manifest.encode("utf-8")).hexdigest(),
            "checkpointSha256": sha256(checkpoint.read_bytes()).hexdigest(),
            "versions": {name: version(name) for name in ("gymnasium", "torch", "sb3-contrib")},
            "platform": platform.platform(), "training": metrics,
            "evaluationSeconds": perf_counter() - start, "matches": records,
        })
    finally:
        env.close()


if __name__ == "__main__":
    main()
