"""Verify and compact matched 4v4/8v8 experimental transfer results."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from random import Random

from .size_transfer import SIZE_TRANSFER_SEED_START, PERSONALITIES, cases


def summarize(root: Path, *, count=5):
    if not 1 <= count <= 20:
        raise ValueError("Invalid transfer seed count")
    comparisons = []
    battle_rows = []
    source_hashes = {}
    total_battles = total_decisions = 0
    wall_seconds = 0.0
    for distribution in ("fixed", "mixed"):
        by_size = {}
        for size in ("skirmish", "field"):
            by_size[size] = {}
            expected = {(case["simulator_seed"], case["map"], case["roster_index"], case["army"])
                        for case in cases(size=size, count=count)}
            for opponent in PERSONALITIES:
                path = Path(root) / f"{distribution}-{size}-{opponent}.json"
                data = json.loads(path.read_text(encoding="utf-8"))
                if (data["schema_version"] != 1 or data["scenario_pool"] != "experimental-size-transfer-v1" or
                        data["evaluation_size"] != size or data["training_size"] != "skirmish" or
                        data["opponent"] != opponent or data["reserved_final_test_opened"] or
                        data["simulator_seeds"] != list(range(SIZE_TRANSFER_SEED_START,
                                                              SIZE_TRANSFER_SEED_START + count))):
                    raise ValueError(f"Transfer provenance mismatch: {path}")
                rows = data["battles"]
                actual = {(row["simulator_seed"], row["map"], row["roster_index"], row["army"])
                          for row in rows}
                if (len(rows) != len(expected) or actual != expected or
                        any(row["invalid_actions"] for row in rows) or
                        abs(sum(row["score"] for row in rows) / len(rows) - data["summary"]["score"]) > 1e-12):
                    raise ValueError(f"Transfer battle coverage or score mismatch: {path}")
                prior_hash = source_hashes.setdefault(distribution, data["checkpoint_sha256"])
                if data["checkpoint_sha256"] != prior_hash:
                    raise ValueError("Transfer source checkpoint changed between conditions")
                by_size[size][opponent] = data
                battle_rows.extend({"training_distribution": distribution, "evaluation_size": size,
                                    "opponent": opponent, **row} for row in rows)
                total_battles += len(rows)
                total_decisions += data["summary"]["decisions"]
                wall_seconds += data["summary"]["wall_seconds"]
        for opponent in PERSONALITIES:
            small = by_size["skirmish"][opponent]
            large = by_size["field"][opponent]
            paired = []
            for seed in range(SIZE_TRANSFER_SEED_START, SIZE_TRANSFER_SEED_START + count):
                score4 = sum(row["score"] for row in small["battles"] if row["simulator_seed"] == seed) / 8
                score8 = sum(row["score"] for row in large["battles"] if row["simulator_seed"] == seed) / 8
                paired.append(score8 - score4)
            rng = Random(f"transfer-paired:{distribution}:{opponent}:{count}")
            samples = sorted(sum(rng.choices(paired, k=count)) / count for _ in range(2000))
            comparisons.append({"training_distribution": distribution, "opponent": opponent,
                                "score_4v4": small["summary"]["score"],
                                "score_8v8": large["summary"]["score"],
                                "field_minus_skirmish": sum(paired) / count,
                                "field_minus_skirmish_ci95_seed_bootstrap": [samples[49], samples[1949]],
                                "seeds": count, "battles_per_size": count * 8})
    return {"schema_version": 1, "scenario_pool": "experimental-size-transfer-v1",
            "reserved_final_test_opened": False,
            "simulator_seeds": list(range(SIZE_TRANSFER_SEED_START,
                                          SIZE_TRANSFER_SEED_START + count)),
            "checkpoint_hashes": source_hashes,
            "experimental_sizes": ["skirmish", "field"],
            "field_live_play_supported": False,
            "total_battles": total_battles, "total_decisions": total_decisions,
            "summed_evaluation_wall_seconds": wall_seconds,
            "comparisons": comparisons, "battles": battle_rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-root", type=Path, required=True)
    parser.add_argument("--seeds", type=int, default=5)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = summarize(args.run_root, count=args.seeds)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"Verified {result['total_battles']} size-transfer battles")


if __name__ == "__main__":
    main()
