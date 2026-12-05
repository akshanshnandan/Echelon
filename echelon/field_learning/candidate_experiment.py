"""Train and evaluate masked candidate policies on the authoritative V2 simulator."""

import argparse
from collections import Counter
from hashlib import sha256
import itertools
import json
from pathlib import Path
from time import perf_counter

import numpy as np
from sb3_contrib import MaskablePPO
import torch

from .environment import FieldEnvironment, ROOT
from .pilot import write_json

PLAN = ROOT / "docs/phase38c/plan.json"
REFERENCES = ("legacy", "uniform", "heuristic")
POLICIES = ("ppo", "ppo-sampled", "uniform", "heuristic", "untrained", "legacy-uniform")
IMITATION_DECISIONS = 6000


def evaluate(env, plan, split, actors, model, output):
    grid = plan[split]
    scenario_base = plan["training"]["scenario"]
    opponents = list(plan["training"]["opponents"])
    if split == "heldOut" and actors != ["legacy-uniform"]:
        opponents.extend(REFERENCES)
    cases = itertools.product(grid["seeds"], grid["maps"], opponents, ("blue", "red"))
    matches = []
    example = None
    for seed, map_name, opponent, side in cases:
        scenario = dict(scenario_base, seed=seed, map=map_name, side=side,
                        opponent=opponent if opponent not in REFERENCES else "balanced")
        if opponent in REFERENCES:
            scenario["reference"] = opponent
        for actor in actors:
            rng = np.random.default_rng(seed + 29)
            if actor == "ppo-sampled":
                torch.manual_seed(seed + 29)
            observation, _ = env.reset(options={"scenario": scenario})
            terminated = False
            latency = 0.0
            while not terminated:
                mask = env.action_masks()
                start = perf_counter()
                if actor in ("ppo", "ppo-sampled", "untrained"):
                    action, _ = model.predict(observation, action_masks=mask, deterministic=actor != "ppo-sampled")
                elif actor == "heuristic":
                    action = env.heuristic
                else:
                    action = rng.choice(np.flatnonzero(mask))
                latency += perf_counter() - start
                observation, _, terminated, _, info = env.step(action)
            replay = env.request("replay")
            if replay["digest"] != info["summary"]["digest"]:
                raise RuntimeError("Evaluation replay did not reproduce")
            if actor == "ppo" and (example is None or (replay["final"]["result"]["winner"] == side and not example[0])):
                example = (replay["final"]["result"]["winner"] == side, replay)
            matches.append(dict(actor=actor, opponent=opponent, latencyMs=latency * 1000, **info["summary"]))
    if example:
        write_json(output / "replay.json", example[1])
    return matches


def imitate(model, plan, seed):
    """Learn the teacher's choice, including in states reached after random actions."""
    train = {**plan["training"], "seedRange": [60000, 62000]}
    demonstration = FieldEnvironment(train, candidates=True)
    rng = np.random.default_rng(seed)
    features, masks, actions = [], [], []
    started = perf_counter()
    try:
        obs, _ = demonstration.reset(seed=seed)
        for _ in range(IMITATION_DECISIONS):
            mask = demonstration.action_masks()
            teacher = demonstration.heuristic
            features.append(obs)
            masks.append(mask)
            actions.append(teacher)
            action = teacher if rng.random() < .8 else rng.choice(np.flatnonzero(mask))
            obs, _, done, _, _ = demonstration.step(action)
            if done:
                obs, _ = demonstration.reset()
    finally:
        demonstration.close()
    features = torch.from_numpy(np.asarray(features))
    masks = np.asarray(masks)
    actions = torch.from_numpy(np.asarray(actions, dtype=np.int64))
    policy = model.policy
    optimizer = torch.optim.Adam(policy.parameters(), lr=.001)
    losses = []
    for _ in range(12):
        losses_for_epoch = []
        for batch in np.array_split(rng.permutation(IMITATION_DECISIONS), 48):
            dist = policy.get_distribution(features[batch], action_masks=masks[batch])
            loss = -dist.log_prob(actions[batch]).mean()
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            losses_for_epoch.append(loss.item())
        losses.append(float(np.mean(losses_for_epoch)))
    return {"decisions": IMITATION_DECISIONS, "seconds": perf_counter() - started,
            "epochCrossEntropy": losses, "scenarios": demonstration.episodes,
            "teacherActionCounts": dict(Counter(actions.tolist()))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=["train", "evaluate"])
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--budget", type=int, choices=[10000, 100000, 500000], default=10000)
    parser.add_argument("--shaping", action="store_true")
    parser.add_argument("--imitate", action="store_true", help="Train an imitation warm start before PPO")
    parser.add_argument("--core-features", action="store_true", help="Zero the 210 added features for an observation ablation")
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--checkpoint", type=Path)
    parser.add_argument("--split", choices=["development", "heldOut"], default="development")
    parser.add_argument("--actors", nargs="+", choices=POLICIES, default=["ppo"])
    args = parser.parse_args()
    if args.operation == "evaluate" and {"ppo", "ppo-sampled"}.intersection(args.actors) and not args.checkpoint:
        parser.error("PPO evaluation requires --checkpoint")
    if args.operation == "evaluate" and "untrained" in args.actors and args.checkpoint:
        parser.error("Evaluate the untrained initialization separately")
    legacy = args.actors == ["legacy-uniform"]
    if "legacy-uniform" in args.actors and (not legacy or args.operation != "evaluate"):
        parser.error("Run legacy-uniform separately with the original observation and action space")
    args.output.mkdir(parents=True, exist_ok=False)
    manifest = PLAN.read_text(encoding="utf-8-sig")
    plan = json.loads(manifest)
    train = plan["training"]
    train["scenario"]["shaping"] = args.shaping
    if args.imitate and (args.core_features or args.resume or args.operation != "train"):
        parser.error("Imitation is a separate fresh, full-feature training run")
    if args.resume:
        prior = json.loads((args.resume.parent / "training.json").read_text())
        if (prior["shaping"] != args.shaping or prior.get("coreFeatures", False) != args.core_features
                or prior["steps"] >= args.budget):
            parser.error("Resume requires a matching reward variant and a larger absolute budget")
        train["seedRange"] = [69000, 70000] if prior["steps"] < 100000 else [72000, 80000]
    torch.set_num_threads(1)
    env = FieldEnvironment(train, candidates=not legacy, core_features=args.core_features)
    try:
        if not legacy and env.protocol != plan["protocol"]:
            raise RuntimeError("Incompatible experiment plan")
        model = None
        if args.operation == "train":
            model = (MaskablePPO.load(args.resume, env=env, device="cpu") if args.resume else
                     MaskablePPO("MlpPolicy", env, device="cpu", seed=plan["networkSeed"], **plan["ppo"]))
            if args.imitate:
                write_json(args.output / "imitation.json", imitate(model, plan, plan["networkSeed"] + 1))
                model.save(args.output / "imitation.zip")
                dev = FieldEnvironment(train, candidates=True)
                try:
                    rows = evaluate(dev, plan, "development", ["ppo"], model, args.output)
                finally:
                    dev.close()
                write_json(args.output / "development-imitation.json", rows)
            curve = []
            checkpoints = [step for step in (10000, 25000, 50000, 75000, 100000, 200000, 350000, 500000)
                           if model.num_timesteps < step <= args.budget]
            for step in checkpoints:
                start = perf_counter()
                before = model.num_timesteps
                index = len(env.completed)
                model.learn(step - before, reset_num_timesteps=False)
                training_seconds = perf_counter() - start
                model.save(args.output / f"step-{step}.zip")
                episodes = env.completed[index:]
                curve.append({"step": step, "trainingSeconds": training_seconds, "newDecisions": step - before,
                              "episodes": len(episodes), "trainingOutcomes": dict(Counter(
                                  "draw" if m["result"]["winner"] is None else
                                  "win" if m["result"]["winner"] == m["scenario"]["side"] else "loss" for m in episodes)),
                              "meanReward": sum(m["reward"] for m in episodes) / max(1, len(episodes))})
                if step in (10000, 50000, 100000, 200000, 350000, args.budget):
                    # Use a separate worker so snapshots and Gymnasium RNG in training remain intact.
                    dev = FieldEnvironment(train, candidates=True, core_features=args.core_features)
                    try:
                        rows = evaluate(dev, plan, "development", ["ppo"], model, args.output)
                    finally:
                        dev.close()
                    write_json(args.output / f"development-{step}.json", rows)
                write_json(args.output / "training.json", {
                    "protocol": env.protocol, "shaping": args.shaping, "coreFeatures": args.core_features,
                    "steps": model.num_timesteps,
                    "planSha256": sha256(manifest.encode()).hexdigest(), "curve": curve,
                    "trainingResets": env.episodes, "resume": str(args.resume) if args.resume else None,
                })
        else:
            if args.checkpoint:
                model = MaskablePPO.load(args.checkpoint, device="cpu")
            elif "untrained" in args.actors:
                model = MaskablePPO("MlpPolicy", env, device="cpu", seed=plan["networkSeed"], **plan["ppo"])
            rows = evaluate(env, plan, args.split, args.actors, model, args.output)
            write_json(args.output / "evaluation.json", rows)
    finally:
        env.close()


if __name__ == "__main__":
    main()
