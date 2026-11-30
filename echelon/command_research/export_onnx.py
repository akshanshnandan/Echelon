"""Export a trusted local MLP Command PPO policy and verify masked action parity."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from time import perf_counter

import numpy as np

from .baselines import ROSTERS
from .env import ACTION_COUNT, GLOBAL_FEATURES, ENTITY_FEATURES, MAX_UNITS, CommandEnv

OBSERVATION_SIZE = 2 * MAX_UNITS * ENTITY_FEATURES + GLOBAL_FEATURES


def masked_action(logits, mask):
    logits = np.asarray(logits, dtype=np.float32)
    mask = np.asarray(mask, dtype=bool)
    if logits.shape != (ACTION_COUNT,) or mask.shape != (ACTION_COUNT,) or not mask.any():
        raise ValueError("Invalid Command v1 logits or legal-action mask")
    if not np.isfinite(logits).all():
        raise ValueError("Non-finite policy logits")
    return int(np.argmax(np.where(mask, logits, -np.inf)))


def export(checkpoint: Path, output: Path, *, verify_seeds=(100, 101, 102)):
    """Local-only trusted checkpoint; do not invoke with arbitrary user files."""
    import onnx
    import onnxruntime as ort
    import torch
    from sb3_contrib import MaskablePPO

    if not checkpoint.is_file():
        raise FileNotFoundError(checkpoint)
    model = MaskablePPO.load(checkpoint, device="cpu")
    if model.observation_space.shape != (OBSERVATION_SIZE,) or model.action_space.n != ACTION_COUNT:
        raise ValueError("Checkpoint is not a Command observation/action v1 MLP")
    policy = model.policy
    if policy.features_extractor.__class__.__name__ != "FlattenExtractor":
        raise ValueError("Only the verified flat MLP architecture is supported")
    logits_module = torch.nn.Sequential(policy.mlp_extractor.policy_net, policy.action_net).eval()
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(logits_module, torch.zeros((1, OBSERVATION_SIZE), dtype=torch.float32),
                      output, opset_version=17, dynamo=False,
                      input_names=["observation_v1"], output_names=["candidate_logits_v1"],
                      dynamic_axes={"observation_v1": {0: "batch"},
                                    "candidate_logits_v1": {0: "batch"}})
    onnx.checker.check_model(str(output))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    session = ort.InferenceSession(str(output), sess_options=options,
                                   providers=["CPUExecutionProvider"])
    decisions = 0
    battles = 0
    elapsed = 0.0
    for seed in verify_seeds:
        for map_name in ("open_field", "ridge_forest"):
            for roster in ROSTERS:
                for army in ("Blue", "Red"):
                    env = CommandEnv(map_name=map_name, roster=roster,
                                     enemy_roster=roster, agent_army=army)
                    observation, _ = env.reset(seed=seed)
                    while True:
                        mask = env.action_masks()
                        started = perf_counter()
                        logits = session.run(None, {"observation_v1": observation[None].astype(np.float32)})[0][0]
                        elapsed += perf_counter() - started
                        onnx_action = masked_action(logits, mask)
                        torch_action, _ = model.predict(observation, action_masks=mask,
                                                        deterministic=True)
                        if onnx_action != int(torch_action):
                            raise RuntimeError(f"ONNX/SB3 action mismatch at seed {seed}, "
                                               f"{map_name}, {army}, decision {decisions}")
                        observation, reward, done, truncated, info = env.step(onnx_action)
                        decisions += 1
                        if done or truncated:
                            if not np.isfinite(reward) or info["invalid_actions"]:
                                raise RuntimeError("Invalid parity trajectory")
                            break
                    battles += 1
                    env.close()
    return {"schema_version": 1, "source_checkpoint": checkpoint.as_posix(),
            "source_sha256": hashlib.sha256(checkpoint.read_bytes()).hexdigest(),
            "onnx_path": output.as_posix(), "onnx_sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
            "onnx_bytes": output.stat().st_size, "onnx_version": onnx.__version__,
            "onnxruntime_version": ort.__version__, "torch_version": torch.__version__,
            "ruleset": "Command v4", "observation_version": 1, "action_version": 1,
            "input": ["observation_v1", "float32", ["batch", OBSERVATION_SIZE]],
            "output": ["candidate_logits_v1", "float32", ["batch", ACTION_COUNT]],
            "mask_contract": "argmax(where(legal_action_mask, logits, -infinity)); no-op index 0 is legal",
            "parity_seeds": list(verify_seeds), "parity_battles": battles,
            "parity_decisions": decisions, "mismatched_actions": 0,
            "mean_onnx_inference_ms": elapsed * 1000 / decisions,
            "public_live_play_enabled": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    result = export(args.checkpoint, args.output)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
