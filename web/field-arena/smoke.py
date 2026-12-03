"""Minimal external policy exercising the local JSONL worker. No model training."""

import json
import subprocess
import time
from pathlib import Path


def main():
    worker = Path(__file__).with_name("worker.mjs")
    with subprocess.Popen(
        ["node", str(worker)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        text=True, encoding="utf-8",
    ) as process:
        def call(payload):
            process.stdin.write(json.dumps(payload) + "\n")
            process.stdin.flush()
            return json.loads(process.stdout.readline())

        reset = {"op": "reset", "configs": [
            {"size": size, "map": "crossroads", "seed": 1001, "mirrored": False}
            for size in (4, 8, 15)
        ]}
        initial = call(reset)
        assert initial == call(reset)
        assert initial["actionCapacity"] == 526
        assert "error" in call({"op": "step", "indexes": [[0, 0], [0, 526], [0, 0]]})

        def policy(seat):
            moves = [i for i, action in enumerate(seat["actions"]) if action["kind"] == "move"]
            return moves[0] if moves else 0

        def rollout():
            environments = initial["environments"]
            result = []
            for _ in range(15):
                choices = [None if env["result"] else [policy(seat) for seat in env["seats"]]
                           for env in environments]
                environments = call({"op": "step", "indexes": choices})["environments"]
                result.append(environments)
            return result

        started = time.perf_counter()
        first = rollout()
        elapsed = time.perf_counter() - started
        assert call(reset) == initial
        assert rollout() == first
        ticks = sum(env["tick"] for env in first[-1])
        print(f"Reproduced {ticks} ticks across three environments. "
              f"{ticks / elapsed:.0f} ticks/sec end-to-end ({elapsed:.3f}s).")
        process.stdin.close()


if __name__ == "__main__":
    main()
