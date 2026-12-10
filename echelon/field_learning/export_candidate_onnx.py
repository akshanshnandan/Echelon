"""Export a trusted Phase 38C candidate checkpoint to ONNX and verify masked action parity.

The exported graph maps the 580-value ``field-v5-candidates-v1`` observation to the 121
candidate logits of the deterministic policy head. Masking stays outside the graph:
``argmax(where(mask, logits, -inf))`` reproduces ``MaskablePPO.predict(deterministic=True)``.

Parity runs on the development grid only (seeds 71001-71002). It never opens a reserved pool.
Local-only: do not invoke with untrusted checkpoint files.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from time import perf_counter

import numpy as np

from .environment import ROOT, FieldEnvironment

PLAN = ROOT / "docs/phase38c/plan.json"
PROTOCOL = "field-v5-candidates-v1"
OBSERVATION_SIZE = 580
ACTION_COUNT = 121


def masked_action(logits, mask):
    logits = np.asarray(logits, dtype=np.float32)
    mask = np.asarray(mask, dtype=bool)
    if logits.shape != (ACTION_COUNT,) or mask.shape != (ACTION_COUNT,) or not mask[0]:
        raise ValueError("Invalid candidate logits or legal-action mask")
    if not np.isfinite(logits).all():
        raise ValueError("Non-finite policy logits")
    return int(np.argmax(np.where(mask, logits, -np.inf)))


def published_digests(experiment: str | None):
    """Digests of the published development matches for one experiment, keyed by scenario."""
    if not experiment:
        return {}
    rows = {}
    for line in (ROOT / "docs/phase38c/development.jsonl").read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        if row["experiment"] == experiment and row["actor"] == "ppo":
            s = row["scenario"]
            rows[(s["seed"], s["map"], s["opponent"], s["side"])] = row["digest"]
    return rows


def export(checkpoint: Path, output: Path, *, fixture: Path | None = None, fixture_decisions=24,
           experiment: str | None = None):
    import onnx
    import onnxruntime as ort
    import torch
    from sb3_contrib import MaskablePPO

    if not checkpoint.is_file():
        raise FileNotFoundError(checkpoint)
    torch.set_num_threads(1)
    model = MaskablePPO.load(checkpoint, device="cpu")
    if model.observation_space.shape != (OBSERVATION_SIZE,) or model.action_space.n != ACTION_COUNT:
        raise ValueError("Checkpoint is not a field-v5-candidates-v1 policy")
    policy = model.policy
    if policy.features_extractor.__class__.__name__ != "FlattenExtractor":
        raise ValueError("Only the verified flat MLP architecture is supported")
    logits_module = torch.nn.Sequential(policy.mlp_extractor.policy_net, policy.action_net).eval()
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(logits_module, torch.zeros((1, OBSERVATION_SIZE), dtype=torch.float32),
                      output, opset_version=17, dynamo=False,
                      input_names=["observation"], output_names=["logits"],
                      dynamic_axes={"observation": {0: "batch"}, "logits": {0: "batch"}})
    onnx.checker.check_model(str(output))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    session = ort.InferenceSession(str(output), sess_options=options, providers=["CPUExecutionProvider"])

    plan = json.loads(PLAN.read_text(encoding="utf-8-sig"))
    if plan["protocol"] != PROTOCOL:
        raise RuntimeError("Incompatible experiment plan")
    base = dict(plan["training"]["scenario"], shaping=False)
    env = FieldEnvironment(plan["training"], candidates=True)
    decisions = battles = wins = 0
    published = published_digests(experiment)
    digest_matches = digest_mismatches = 0
    max_logit_error = 0.0
    elapsed = 0.0
    samples = []
    try:
        for seed in plan["development"]["seeds"]:
            for map_name in plan["development"]["maps"]:
                for opponent in plan["training"]["opponents"]:
                    for side in ("blue", "red"):
                        scenario = dict(base, seed=seed, map=map_name, side=side, opponent=opponent)
                        observation, _ = env.reset(options={"scenario": scenario})
                        terminated = False
                        while not terminated:
                            mask = env.action_masks()
                            started = perf_counter()
                            logits = session.run(None, {"observation": observation[None]})[0][0]
                            elapsed += perf_counter() - started
                            with torch.no_grad():
                                reference = logits_module(torch.from_numpy(observation[None])).numpy()[0]
                            max_logit_error = max(max_logit_error, float(np.abs(reference - logits).max()))
                            onnx_action = masked_action(logits, mask)
                            torch_action, _ = model.predict(observation, action_masks=mask, deterministic=True)
                            if onnx_action != int(torch_action):
                                raise RuntimeError(f"ONNX/SB3 mismatch at {scenario}, decision {decisions}")
                            if fixture and len(samples) < fixture_decisions and decisions % 7 == 0:
                                samples.append({"scenario": scenario, "observation": observation.tolist(),
                                                "mask": mask.astype(int).tolist(), "action": onnx_action,
                                                "logits": [float(v) for v in logits]})
                            observation, _, terminated, _, info = env.step(onnx_action)
                            decisions += 1
                        battles += 1
                        summary = info["summary"]
                        wins += summary["result"]["winner"] == side
                        expected = published.get((seed, map_name, opponent, side))
                        if expected is not None:
                            if expected == summary["digest"]:
                                digest_matches += 1
                            else:
                                digest_mismatches += 1
    finally:
        env.close()
    if fixture:
        fixture.parent.mkdir(parents=True, exist_ok=True)
        fixture.write_text(json.dumps({"protocol": PROTOCOL, "source": checkpoint.name,
                                       "samples": samples}), encoding="utf-8")
    return {"schemaVersion": 1, "protocol": PROTOCOL, "sourceCheckpoint": checkpoint.as_posix(),
            "sourceSha256": hashlib.sha256(checkpoint.read_bytes()).hexdigest(),
            "onnxPath": output.as_posix(), "onnxSha256": hashlib.sha256(output.read_bytes()).hexdigest(),
            "onnxBytes": output.stat().st_size, "onnxVersion": onnx.__version__,
            "onnxruntimeVersion": ort.__version__, "torchVersion": torch.__version__,
            "input": ["observation", "float32", ["batch", OBSERVATION_SIZE]],
            "output": ["logits", "float32", ["batch", ACTION_COUNT]],
            "maskContract": "argmax(where(mask, logits, -infinity)); pass index 0 is always legal",
            "paritySplit": "development", "paritySeeds": plan["development"]["seeds"],
            "parityMaps": plan["development"]["maps"], "parityBattles": battles,
            "parityDecisions": decisions, "mismatchedActions": 0,
            "maxAbsLogitError": max_logit_error, "parityWins": wins,
            "publishedExperiment": experiment, "publishedDigestMatches": digest_matches,
            "publishedDigestMismatches": digest_mismatches,
            "meanOnnxInferenceMs": elapsed * 1000 / max(1, decisions)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--fixture", type=Path)
    parser.add_argument("--experiment", help="development.jsonl experiment to compare battle digests with")
    args = parser.parse_args()
    result = export(args.checkpoint, args.output, fixture=args.fixture, experiment=args.experiment)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
