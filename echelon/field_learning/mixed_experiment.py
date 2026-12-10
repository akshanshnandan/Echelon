"""Workstream C, M-C2: a controlled roster/size comparison that resumes the Phase 38C shaped-100k policy.

Two arms resume `docs/phase38c/checkpoints/shaped-100k.zip`. Each adds the same number of decisions on the
same training seeds with the same PPO settings, reward (material shaping), encoding
(field-v5-candidates-v1) and 121-candidate menu:

- control: 4 Vanguard v 4 Vanguard on Crossroads, the original training distribution;
- mixed:   own and opposing rosters sampled from Vanguard/Bulwark/Outriders, size 4 or 8, Crossroads.

The final checkpoint of each arm is its only candidate, so the development grid monitors the runs but
selects nothing. The frozen test grid runs only from a committed freeze manifest that pins the checkpoint
hashes. Seed pools (all unused elsewhere in the repository, all below every reserved range):
training 140000-149999, development 150001-150004, frozen test 150101-150108.

Usage (repository root):
  python -m echelon.field_learning.mixed_experiment train --arm control --output runs/mc2-control
  python -m echelon.field_learning.mixed_experiment train --arm mixed --output runs/mc2-mixed
  python -m echelon.field_learning.mixed_experiment development --checkpoint runs/mc2-mixed/final.zip --output runs/mc2-mixed/dev
  python -m echelon.field_learning.mixed_experiment test --freeze docs/workstreams/c-ai-mc2-freeze.json --output runs/mc2-test
"""

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from time import perf_counter

import numpy as np

from .environment import FieldEnvironment, ROOT

PROTOCOL = "field-v5-candidates-v1"
BASE_CHECKPOINT = ROOT / "docs/phase38c/checkpoints/shaped-100k.zip"
BASE_SHA256 = "6f3dfed4f122a0da30c3f9d23ac707cab91b44c5b812f0b6aec829822ecfce3b"
NETWORK_SEED = 4038
STEPS = 100_000
TRAINING_SEEDS = (140000, 150000)  # numpy integers(low, high): high is exclusive
DEVELOPMENT_SEEDS = (150001, 150002, 150003, 150004)
TEST_SEEDS = (150101, 150102, 150103, 150104, 150105, 150106, 150107, 150108)
# M-C3 replicate: a second, independent run per arm, fixed before it trained. Each replicate opens its own
# frozen test pool so the M-C2 pool (TEST_SEEDS) is never reused after its results were seen.
REPLICATES = {
    1: {"networkSeed": 4038, "testSeeds": TEST_SEEDS},
    2: {"networkSeed": 4039, "testSeeds": (150201, 150202, 150203, 150204, 150205, 150206, 150207, 150208)},
}
RESERVED_FLOOR = 200_000  # Command v4 final tests use >= 200000; the field arena reserves 1,000,000-1,999,999
OPPONENTS = ("balanced", "aggressive", "defensive", "maneuver")
ROSTERS = ("Vanguard", "Bulwark", "Outriders")
ARCHETYPES = ("plains", "countryside", "forest", "river", "marshland", "settlement", "pass")
# Configurations reported by both grids: (size, policy roster, opposing roster).
CONFIGURATIONS = ((4, "Vanguard", "Vanguard"), (4, "Bulwark", "Bulwark"), (8, "Vanguard", "Vanguard"))
PPO = {"n_steps": 1000, "batch_size": 125, "n_epochs": 4, "gamma": 0.995, "learning_rate": 0.0003, "ent_coef": 0.015}
BASE_SCENARIO = {"map": "crossroads", "mode": "classic", "cadence": 10, "shaping": True}

for pool in (TRAINING_SEEDS, DEVELOPMENT_SEEDS, *(r["testSeeds"] for r in REPLICATES.values())):
    assert max(pool) < RESERVED_FLOOR, "a reserved final-test seed would be used"
for replicate in REPLICATES.values():
    assert TRAINING_SEEDS[1] <= min(DEVELOPMENT_SEEDS) and max(DEVELOPMENT_SEEDS) < min(replicate["testSeeds"])
assert not set(REPLICATES[1]["testSeeds"]) & set(REPLICATES[2]["testSeeds"]), "replicate test pools must be disjoint"


def sample_scenario(rng, arm):
    """One training episode's scenario for an arm. Pure apart from `rng` (numpy Generator)."""
    if arm == "control":
        size, roster, opposing = 4, "Vanguard", "Vanguard"
    elif arm == "mixed":
        size = int(rng.choice((4, 8)))
        roster, opposing = str(rng.choice(ROSTERS)), str(rng.choice(ROSTERS))
    else:
        raise ValueError(f"Unknown arm {arm}")
    return {**BASE_SCENARIO, "seed": int(rng.integers(*TRAINING_SEEDS)), "size": size, "roster": roster,
            "opponentRoster": opposing, "side": str(rng.choice(("blue", "red"))), "opponent": str(rng.choice(OPPONENTS))}


def grid(seeds):
    """Fixed maps once (first seed), plus one generated archetype per seed, for every configuration."""
    terrains = [(seeds[0], "crossroads"), (seeds[0], "orchard")]
    terrains += [(seed, ARCHETYPES[index % len(ARCHETYPES)]) for index, seed in enumerate(seeds)]
    return [{**BASE_SCENARIO, "seed": seed, "map": terrain, "size": size, "roster": roster, "opponentRoster": opposing,
             "side": side, "opponent": opponent}
            for size, roster, opposing in CONFIGURATIONS for seed, terrain in terrains
            for opponent in OPPONENTS for side in ("blue", "red")]


class MixedEnvironment(FieldEnvironment):
    """FieldEnvironment whose episodes follow an arm's distribution instead of the Phase 38C plan."""

    def __init__(self, arm):
        super().__init__({"scenario": dict(BASE_SCENARIO), "seedRange": list(TRAINING_SEEDS), "opponents": list(OPPONENTS)},
                         candidates=True)
        self.arm = arm
        if self.protocol != PROTOCOL:
            raise RuntimeError("Incompatible Field Command worker")

    def reset(self, *, seed=None, options=None):
        if options and "scenario" in options:
            return super().reset(seed=seed, options=options)
        super(FieldEnvironment, self).reset(seed=seed)
        return super().reset(options={"scenario": sample_scenario(self.np_random, self.arm)})


def file_hash(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def play(env, model, scenarios):
    rows = []
    for scenario in scenarios:
        observation, _ = env.reset(options={"scenario": scenario})
        terminated = False
        decisions = 0
        while not terminated:
            action, _ = model.predict(observation, action_masks=env.action_masks(), deterministic=True)
            observation, _, terminated, _, info = env.step(action)
            decisions += 1
        summary = info["summary"]
        winner = summary["result"]["winner"]
        rows.append({"seed": scenario["seed"], "map": scenario["map"], "size": scenario["size"],
                     "roster": scenario["roster"], "opponentRoster": scenario["opponentRoster"],
                     "side": scenario["side"], "opponent": scenario["opponent"], "winner": winner,
                     "won": winner == scenario["side"], "decisions": decisions, "digest": summary["digest"]})
    return rows


def summarize(rows):
    def one(group):
        distinct = {}
        for row in group:
            distinct.setdefault(row["digest"], row)
        return {"games": len(group), "wins": sum(r["won"] for r in group), "draws": sum(r["winner"] is None for r in group),
                "distinctGames": len(distinct), "distinctWins": sum(r["won"] for r in distinct.values())}
    keys = sorted({f'{r["size"]} {r["roster"]} v {r["opponentRoster"]}' for r in rows})
    return {"all": one(rows), **{key: one([r for r in rows if f'{r["size"]} {r["roster"]} v {r["opponentRoster"]}' == key])
                                 for key in keys}}


def load(path, env=None):
    from sb3_contrib import MaskablePPO
    return MaskablePPO.load(path, env=env, device="cpu")


def train(args):
    import torch
    if file_hash(BASE_CHECKPOINT) != BASE_SHA256:
        raise RuntimeError("The base checkpoint does not match the registry")
    torch.set_num_threads(1)
    args.output.mkdir(parents=True, exist_ok=False)
    env = MixedEnvironment(args.arm)
    try:
        model = load(BASE_CHECKPOINT, env)
        for key, value in PPO.items():  # the checkpoint already carries these; assert rather than trust
            stored = getattr(model, key)
            if callable(stored):
                stored = stored(1.0)
            if not np.isclose(float(stored), float(value)):
                raise RuntimeError(f"Checkpoint {key}={stored} differs from the Phase 38C plan")
        network_seed = REPLICATES[args.replicate]["networkSeed"]
        model.set_random_seed(network_seed)
        started = perf_counter()
        before = model.num_timesteps
        model.learn(args.steps, reset_num_timesteps=False)
        seconds = perf_counter() - started
        model.save(args.output / "final.zip")
        episodes = env.completed
        outcome = lambda m: "draw" if m["result"]["winner"] is None else "win" if m["result"]["winner"] == m["scenario"]["side"] else "loss"
        record = {"protocol": PROTOCOL, "arm": args.arm, "base": str(BASE_CHECKPOINT.relative_to(ROOT)), "baseSha256": BASE_SHA256,
                  "replicate": args.replicate, "networkSeed": network_seed, "steps": {"before": before, "added": model.num_timesteps - before},
                  "trainingSeconds": seconds, "trainingSeeds": list(TRAINING_SEEDS), "ppo": PPO,
                  "episodes": len(episodes), "outcomes": dict(Counter(map(outcome, episodes))),
                  "byScenario": dict(Counter(f'{m["scenario"]["size"]} {m["scenario"]["roster"]} v {m["scenario"]["opponentRoster"]}'
                                             for m in episodes)),
                  "checkpointSha256": file_hash(args.output / "final.zip")}
        (args.output / "training.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({k: record[k] for k in ("arm", "steps", "trainingSeconds", "outcomes", "checkpointSha256")}))
    finally:
        env.close()


def development(args):
    args.output.mkdir(parents=True, exist_ok=False)
    env = MixedEnvironment("control")
    try:
        rows = play(env, load(args.checkpoint), grid(DEVELOPMENT_SEEDS))
    finally:
        env.close()
    report = {"split": "development", "seeds": list(DEVELOPMENT_SEEDS), "checkpoint": str(args.checkpoint),
              "checkpointSha256": file_hash(args.checkpoint), "summary": summarize(rows), "games": rows}
    (args.output / "development.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"]))


def test_pool(freeze):
    """The frozen test pool a freeze manifest names: one replicate's pool, never anything else."""
    for number, replicate in REPLICATES.items():
        if freeze.get("seeds") == list(replicate["testSeeds"]) and freeze.get("replicate", 1) == number:
            return replicate["testSeeds"]
    raise RuntimeError("The freeze manifest does not name a frozen test pool")


def test(args):
    freeze = json.loads(args.freeze.read_text(encoding="utf-8"))
    seeds = test_pool(freeze)
    for model in freeze["models"]:
        if file_hash(ROOT / model["checkpoint"]) != model["sha256"]:
            raise RuntimeError(f'{model["id"]}: checkpoint does not match the freeze manifest')
    args.output.mkdir(parents=True, exist_ok=False)
    env = MixedEnvironment("control")
    results = {}
    try:
        for model in freeze["models"]:
            rows = play(env, load(ROOT / model["checkpoint"]), grid(seeds))
            results[model["id"]] = {"sha256": model["sha256"], "summary": summarize(rows), "games": rows}
            print(model["id"], json.dumps(results[model["id"]]["summary"]))
    finally:
        env.close()
    report = {"split": "frozen test (opened once)", "seeds": list(seeds), "freezeSha256": file_hash(args.freeze),
              "results": results}
    (args.output / "test.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("operation", choices=["train", "development", "test"])
    parser.add_argument("--arm", choices=["control", "mixed"])
    parser.add_argument("--steps", type=int, default=STEPS)
    parser.add_argument("--replicate", type=int, choices=sorted(REPLICATES), default=1,
                        help="training replicate (network seed); 1 is the M-C2 run")
    parser.add_argument("--checkpoint", type=Path)
    parser.add_argument("--freeze", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.operation == "train" and not args.arm:
        parser.error("train requires --arm")
    if args.operation == "development" and not args.checkpoint:
        parser.error("development requires --checkpoint")
    if args.operation == "test" and not args.freeze:
        parser.error("test requires --freeze")
    {"train": train, "development": development, "test": test}[args.operation](args)


if __name__ == "__main__":
    main()
