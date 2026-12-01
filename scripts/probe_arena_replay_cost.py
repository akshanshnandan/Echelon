"""Bounded local cost probe for completed, verified scripted Arena recordings."""
from __future__ import annotations

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import perf_counter

from echelon.command_live_arena import LiveArena


SIZES = ("skirmish", "field", "grand")


def measure(size: str, seed: int) -> dict:
    game = LiveArena("balanced", "aggressive", size=size, seed=seed)
    started = perf_counter()
    while not game.battle.finished:
        game.advance(60)
    simulation_seconds = perf_counter() - started
    started = perf_counter()
    record = game.recording()  # First call replays and verifies every tick.
    verification_seconds = perf_counter() - started
    started = perf_counter()
    assert game.recording() is record
    cached_seconds = perf_counter() - started
    payload_bytes = len(json.dumps(record, separators=(",", ":")).encode("utf-8"))
    return {"size": size, "seed": seed, "ticks": record["final"]["tick"],
            "commands": len(record["commands"]), "checkpoints": len(record["checkpoints"]),
            "payload_bytes": payload_bytes, "simulation_seconds": simulation_seconds,
            "verification_seconds": verification_seconds, "cached_seconds": cached_seconds}


def probe(*, seeds=(17,), sizes=SIZES, concurrency=1) -> dict:
    if not seeds or len(seeds) > 3 or any(not 0 <= seed <= 1_000_000 for seed in seeds):
        raise ValueError("Choose one to three bounded seeds")
    if not sizes or len(sizes) > 3 or len(set(sizes)) != len(sizes) or any(size not in SIZES for size in sizes):
        raise ValueError("Choose unique supported Arena sizes")
    if not 1 <= concurrency <= 3:
        raise ValueError("Concurrency must be between one and three")
    jobs = [(size, seed) for size in sizes for seed in seeds]
    started = perf_counter()
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        rows = list(pool.map(lambda job: measure(*job), jobs))
    return {"schema_version": 1, "agents": ["balanced", "aggressive"],
            "sizes": list(sizes), "seeds": list(seeds), "concurrency": concurrency,
            "wall_seconds": perf_counter() - started, "results": rows}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", type=int, nargs="+", default=[17])
    parser.add_argument("--sizes", nargs="+", choices=SIZES, default=list(SIZES))
    parser.add_argument("--concurrency", type=int, default=1)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = probe(seeds=args.seeds, sizes=args.sizes, concurrency=args.concurrency)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
