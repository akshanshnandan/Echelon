"""Gymnasium client for the persistent, local TypeScript simulation worker."""

import json
from pathlib import Path
import subprocess

import gymnasium as gym
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
PROTOCOL = "field-v5-learning-v1"


class FieldEnvironment(gym.Env):
    def __init__(self, training_plan, *, candidates=False, core_features=False):
        self.plan = training_plan
        self.core_features = core_features
        self.protocol = "field-v5-candidates-v1" if candidates else PROTOCOL
        self.worker = subprocess.Popen(
            ["node", str(ROOT / "web/field-arena/learning-worker.mjs"),
             *(["--candidates"] if candidates else [])],
            cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
        )
        try:
            hello = self.request("hello")
            if hello["protocol"] != self.protocol:
                raise RuntimeError("Incompatible Field Command worker")
            self.observation_space = gym.spaces.Box(
                -np.inf, np.inf, (hello["observationSize"],), dtype=np.float32
            )
            self.action_space = gym.spaces.Discrete(hello["actionCount"])
        except BaseException:
            self.close()
            raise
        self.episodes = []
        self.completed = []
        self.total_reward = 0.0

    def request(self, op, **payload):
        self.worker.stdin.write(json.dumps(dict(op=op, protocol=self.protocol, **payload)) + "\n")
        self.worker.stdin.flush()
        line = self.worker.stdout.readline()
        if not line:
            raise RuntimeError("Field Command worker closed its output")
        response = json.loads(line)
        if "error" in response:
            raise RuntimeError(response["error"])
        return response

    def observe(self, response):
        self.heuristic = response.get("heuristic")
        self.mask = np.asarray(response["mask"], dtype=bool)
        observation = np.asarray(response["observation"], dtype=np.float32)
        if (observation.shape != self.observation_space.shape or not np.isfinite(observation).all()
                or self.mask.shape != (self.action_space.n,) or not self.mask[0]):
            raise RuntimeError("Invalid observation or action mask from Field Command")
        if self.core_features:
            observation[370:] = 0
        return observation

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        if options and "scenario" in options:
            scenario = options["scenario"]
        else:
            rng = self.np_random
            scenario = {**self.plan["scenario"],
                        "seed": int(rng.integers(*self.plan["seedRange"])),
                        "side": str(rng.choice(["blue", "red"])),
                        "opponent": str(rng.choice(self.plan["opponents"]))}
        observation = self.observe(self.request("reset", scenario=scenario))
        self.episodes.append(scenario)
        self.total_reward = 0.0
        return observation, {"scenario": scenario}

    def action_masks(self):
        return self.mask.copy()

    def step(self, action):
        response = self.request("step", action=int(action))
        self.total_reward += response["reward"]
        info = {"terminalReward": response["terminal"], "objectiveReward": response["objective"]}
        if "strength" in response:
            info["strengthReward"] = response["strength"]
        if response["terminated"]:
            info["summary"] = response["summary"]
            self.completed.append({**response["summary"], "reward": self.total_reward})
        return self.observe(response), response["reward"], response["terminated"], False, info

    def close(self):
        if self.worker.stdin:
            self.worker.stdin.close()
        try:
            self.worker.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.worker.kill()
            self.worker.wait()
        finally:
            if self.worker.stdout:
                self.worker.stdout.close()
