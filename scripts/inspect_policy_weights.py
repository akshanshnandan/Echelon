"""Static weight inspection of the registered live policy (Workstream C, M-C2 diagnosis).

Usage (repo root): python scripts/inspect_policy_weights.py
Reports initializer shapes, the first-layer input-weight norm per observation block (global, own unit slots
0-3, own slots 4-14, enemy slots ...), and the action-head row norm for pass, slots 0-3 and slots 4-14.
"""
import json
import sys

import numpy as np
import onnx
from onnx import numpy_helper

path = sys.argv[1] if len(sys.argv) > 1 else "web/src/live-ai/models/field-candidates-shaped-100k.onnx"
model = onnx.load(path)
weights = {init.name: numpy_helper.to_array(init) for init in model.graph.initializer}
shapes = {name: list(value.shape) for name, value in weights.items()}

observation = 580
first = next(v for v in weights.values() if v.ndim == 2 and observation in v.shape)
first = first if first.shape[0] == observation else first.T  # (580, hidden)
head = next(v for v in weights.values() if v.ndim == 2 and 121 in v.shape)
head = head if head.shape[1] == 121 else head.T  # (hidden, 121)


def block(start, slots, width):
    return [float(np.linalg.norm(first[start + slot * width:start + (slot + 1) * width])) for slot in range(slots)]


own = block(10, 15, 12)
enemy = block(10 + 180, 15, 12)
own_extra = block(370, 15, 7)
enemy_extra = block(370 + 105, 15, 7)
columns = np.linalg.norm(head, axis=0)
report = {
    "model": path,
    "initializers": shapes,
    "firstLayerNormPerSlot": {"own": own, "enemy": enemy, "ownExtra": own_extra, "enemyExtra": enemy_extra},
    "headColumnNorm": {"pass": float(columns[0]), "slots0to3Mean": float(columns[1:33].mean()),
                       "slots4to14Mean": float(columns[33:].mean()),
                       "perSlotMean": [float(columns[1 + s * 8:9 + s * 8].mean()) for s in range(15)]},
}
print(json.dumps(report, indent=2))
