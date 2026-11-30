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


def enabled():
    """Default off; configuration never accepts a client-supplied model path."""
    return os.getenv("ECHELON_ENABLE_COMMAND_ONNX") == "1"


def available():
    if not enabled():
        return False
    try:
        _session()
        return True
    except (ValueError, ImportError, OSError):
        return False


@lru_cache(maxsize=1)
def _session():
    if not enabled() or not MODEL_PATH.is_file() or find_spec("numpy") is None or find_spec("onnxruntime") is None:
        raise ValueError("Trained Command model is unavailable on this server")
    if hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest() != MODEL_SHA256:
        raise ValueError("Trained Command model hash mismatch")
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    return ort.InferenceSession(str(MODEL_PATH), sess_options=options,
                                providers=["CPUExecutionProvider"])


class OnnxGeneral:
    identifier = MODEL_ID

    def __init__(self, army):
        if army not in ("Blue", "Red"):
            raise ValueError("Invalid Command army")
        self.army = army
        self.session = _session()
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
