"""Fixed, opt-in Command PPO opponent using only NumPy and ONNX Runtime."""
from __future__ import annotations

import hashlib
import os
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path
from time import perf_counter

MODEL_ID = "command-ppo-b-seed1-8k"
OPPONENT_CODE = "ppo_b_seed1"
MODEL_PATH = Path(__file__).resolve().parents[2] / "models" / f"{MODEL_ID}.onnx"
MODEL_SHA256 = "3d6e80cddc8030a5a441d5828715865181d6deee2e7102243652abc60f4f72e8"
DECISION_TICKS = 30
TRUSTED_MODELS = {
    OPPONENT_CODE: (MODEL_ID, MODEL_PATH, MODEL_SHA256),
    "ppo_fixed_seed1_50k": ("command-ppo-fixed-seed1-50k",
                            MODEL_PATH.parent / "command-ppo-fixed-seed1-50k.onnx",
                            "22bae030525344d8b051af4915f3e8dc2671b952df0772c70cac75589fd3b4ec"),
    "ppo_mixed_seed1_50k": ("command-ppo-mixed-seed1-50k",
                            MODEL_PATH.parent / "command-ppo-mixed-seed1-50k.onnx",
                            "24d8a9afb92a5ed85e0db66f5a278d7975a7baa0a0208b8fd0db4bb0a8b6f176"),
}


def enabled():
    """Default off; configuration never accepts a client-supplied model path."""
    return os.getenv("ECHELON_ENABLE_COMMAND_ONNX") == "1"


def available(code=OPPONENT_CODE):
    if not enabled():
        return False
    try:
        _session(code)
        return True
    except (ValueError, ImportError, OSError):
        return False


@lru_cache(maxsize=3)
def _session(code=OPPONENT_CODE):
    entry = TRUSTED_MODELS.get(code)
    if (not enabled() or entry is None or not entry[1].is_file() or
            find_spec("numpy") is None or find_spec("onnxruntime") is None):
        raise ValueError("Trained Command model is unavailable on this server")
    model_id, path, expected_hash = entry
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected_hash:
        raise ValueError("Trained Command model hash mismatch")
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    return ort.InferenceSession(str(path), sess_options=options,
                                providers=["CPUExecutionProvider"])


class OnnxGeneral:
    identifier = MODEL_ID

    def __init__(self, army, code=OPPONENT_CODE):
        if army not in ("Blue", "Red"):
            raise ValueError("Invalid Command army")
        if code not in TRUSTED_MODELS:
            raise ValueError("Unknown trained Command model")
        self.army = army
        self.identifier = TRUSTED_MODELS[code][0]
        self.session = _session(code)
        self.decisions = 0
        self.inference_seconds = 0.0

    def decide(self, battle):
        if battle.finished or battle.tick % DECISION_TICKS:
            return
        import numpy as np
        from .encoding import ACTION_COUNT, apply_action, legal_mask, observe

        observation = observe(battle, self.army)
        mask = legal_mask(battle, self.army)
        if not mask[0]:
            raise RuntimeError("Command no-op must remain legal")
        started = perf_counter()
        logits = self.session.run(None, {"observation_v1": observation[None]})[0][0]
        self.inference_seconds += perf_counter() - started
        if logits.shape != (ACTION_COUNT,) or not np.isfinite(logits).all():
            raise RuntimeError("Invalid trained Command policy output")
        action = int(np.argmax(np.where(mask, logits, -np.inf)))
        apply_action(battle, self.army, action)
        self.decisions += 1
