"""Audit published AI results against committed artifacts.

Recomputes every number cited for Phase 38B (pilot), Phase 38C (candidate menu /
PPO / imitation) and the Command v4 reserved final test from the committed
artifacts, and optionally cross-checks them against the original local outputs.

Read-only: this script never writes into docs/ or into the local run directories.
It never runs training, evaluation or the battle engine.

Usage (from the repository root):

    py -3 scripts/audit_ai_claims.py [--local-runs C:/.../Echelon-arena-candidates/runs]
                                     [--command-runs C:/.../Echelon/runs] [--out report.json]

Prints a JSON object: {"claims": {claim_id: {published, recomputed, match, source, artifact}}, "summary": ...}.
Dependencies: Python standard library and numpy.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
P38C = ROOT / "docs" / "phase38c"
P38B = ROOT / "docs" / "phase38b"
DOCS = ROOT / "docs"

HANDCRAFTED = ("balanced", "aggressive", "defensive", "maneuver")
REFERENCES = ("legacy", "uniform", "heuristic")

CLAIMS: dict[str, dict] = {}


def claim(cid, published, recomputed, source, artifact, match=None, note=None):
    if match is None:
        match = published == recomputed
    entry = {"published": published, "recomputed": recomputed, "match": bool(match),
             "source": source, "artifact": artifact}
    if note:
        entry["note"] = note
    CLAIMS[cid] = entry


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def load_jsonl(path: Path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def side(m):
    return m["scenario"]["side"]


def won(m):
    return m["result"]["winner"] == side(m)


def wins(rs):
    return sum(won(m) for m in rs)


def draws(rs):
    return sum(m["result"]["winner"] is None for m in rs)


def focal(m, key):
    return m[key][side(m)]


def f2(x):
    return f"{x:.2f}"


# --------------------------------------------------------------------------------------
# Phase 38C held-out (81001-81003, opened pool; reporting only)
# --------------------------------------------------------------------------------------

HELD_ROWS = {
    # label: (experiment, actor, readme line, per-opponent wins B/A/D/M, total)
    "legacy-uniform": ("legacy-uniform", "legacy-uniform", 44, [2, 0, 0, 1], 3),
    "uniform": ("uniform-and-heuristic", "uniform", 45, [3, 0, 0, 4], 7),
    "heuristic": ("uniform-and-heuristic", "heuristic", 46, [13, 6, 13, 16], 48),
    "imitation": ("imitation", "ppo", 47, [15, 6, 12, 15], 48),
    "imitation-ppo-10k": ("imitation-ppo-10k", "ppo", 48, [16, 8, 18, 18], 60),
    "shaped-100k": ("shaped-100k", "ppo", 49, [18, 17, 18, 17], 70),
    "shaped-500k": ("shaped-500k", "ppo", 50, [18, 13, 16, 14], 61),
}

PERF_ROWS = {
    # label: (line, control str, enemy str, survival str, accepted, decisions, replacements, latency str)
    "legacy-uniform": (56, "0.62", "64.06", "0.24", 4002, 4343, "?", "0.073"),
    "uniform": (57, "3.42", "72.49", "0.88", 2551, 4625, "614", "0.065"),
    "heuristic": (58, "5.57", "25.07", "2.11", 3111, 3986, "999", "0.001"),
    "imitation": (59, "4.01", "25.93", "2.19", 3367, 4123, "1042", "1.109"),
    "imitation-ppo-10k": (60, "2.44", "25.49", "2.82", 3152, 3768, "1038", "1.118"),
    "shaped-100k": (61, "4.06", "14.61", "2.88", 2462, 3506, "839", "0.603"),
    "shaped-500k": (62, "4.60", "60.65", "2.78", 1652, 3694, "498", "0.652"),
}


def audit_held_out():
    held = load_jsonl(P38C / "held-out.jsonl")
    src = "docs/phase38c/README.md"
    art = "docs/phase38c/held-out.jsonl"
    claim("38c.held.record_count", 828, len(held), src + "#L40", art,
          note="7 selector rows x 72 vs handcrafted = 504, plus 6 rows (uniform, heuristic, imitation, imitation+PPO, 100k, 500k) x 54 vs references = 324 -> 828")
    seeds = sorted({m["scenario"]["seed"] for m in held})
    maps = sorted({m["scenario"]["map"] for m in held})
    claim("38c.held.seeds", [81001, 81002, 81003], seeds, src + "#L40", art)
    claim("38c.held.maps", ["crossroads", "forest", "river"], maps, src + "#L40", art)

    def subset(exp, actor, opponents):
        return [m for m in held if m["experiment"] == exp and m["actor"] == actor and m["opponent"] in opponents]

    invalid = 0
    for label, (exp, actor, line, per_opp, total) in HELD_ROWS.items():
        rs = subset(exp, actor, HANDCRAFTED)
        rec = [wins([m for m in rs if m["opponent"] == o]) for o in HANDCRAFTED]
        claim(f"38c.held.{label}.per_opponent_wins_of_18", per_opp, rec, f"{src}#L{line}", art)
        claim(f"38c.held.{label}.total_of_72", [total, 72], [wins(rs), len(rs)], f"{src}#L{line}", art)
        claim(f"38c.held.{label}.draws", 0, draws(rs), f"{src}#L{line}", art,
              note="table reports wins only; draws would be hidden")
        pl, pc, pe, ps, pa, pd, pr, plat = PERF_ROWS[label]
        n = len(rs)
        control = sum(focal(m, "control") for m in rs) / n
        enemy = sum(sum(m["control"].values()) - focal(m, "control") for m in rs) / n
        survival = sum(m[side(m)]["activeFormations"] for m in rs) / n
        accepted = sum(focal(m, "accepted") for m in rs)
        decisions = sum(m["decisions"] for m in rs)
        repl = str(sum(m["replacements"] for m in rs)) if all("replacements" in m for m in rs) else "?"
        latency = sum(m["latencyMs"] for m in rs) / decisions
        claim(f"38c.held.{label}.perf_row",
              [pc, pe, ps, pa, pd, pr, plat],
              [f2(control), f2(enemy), f2(survival), accepted, decisions, repl, f"{latency:.3f}"],
              f"{src}#L{pl}", art,
              note=f"unrounded control={control!r} enemy={enemy!r} survival={survival!r} latency_ms={latency!r}")
        invalid += sum(m["masked"] + focal(m, "rejected") for m in rs)
    claim("38c.held.focal_invalid_vs_handcrafted", 0, invalid, src + "#L64", art)

    # Imitation(+PPO) vs reference opponents (line 52)
    for label, pub in (("imitation-ppo-10k", [18, 18, 13]), ("imitation", [18, 18, 12])):
        exp, actor = HELD_ROWS[label][:2]
        rec = [wins(subset(exp, actor, (o,))) for o in REFERENCES]
        claim(f"38c.held.{label}.vs_legacy_uniform_heuristic_of_18", pub, rec, src + "#L52", art)
    # Per side / per map splits (line 52)
    for label, pub_side, pub_map in (("imitation-ppo-10k", [29, 31], [18, 20, 22]),
                                     ("shaped-100k", [35, 35], [24, 23, 23])):
        exp, actor = HELD_ROWS[label][:2]
        rs = subset(exp, actor, HANDCRAFTED)
        rec_side = [wins([m for m in rs if side(m) == s]) for s in ("blue", "red")]
        rec_map = [wins([m for m in rs if m["scenario"]["map"] == mp]) for mp in ("crossroads", "forest", "river")]
        claim(f"38c.held.{label}.blue_red_of_36", pub_side, rec_side, src + "#L52", art)
        claim(f"38c.held.{label}.crossroads_forest_river_of_24", pub_map, rec_map, src + "#L52", art)
    # Headline (line 3) and PROGRESS (line 29) restate table totals; covered above.
    for label, total in (("shaped-100k", 70), ("imitation-ppo-10k", 60), ("heuristic", 48)):
        exp, actor = HELD_ROWS[label][:2]
        claim(f"38c.headline.{label}", total, wins(subset(exp, actor, HANDCRAFTED)), src + "#L3", art)
    for label, total in (("shaped-100k", 70), ("shaped-500k", 61)):
        exp, actor = HELD_ROWS[label][:2]
        claim(f"progress.m0.{label}", total, wins(subset(exp, actor, HANDCRAFTED)),
              "docs/PROGRESS.md#L29", art)
    # "126 held-out digests for the selected checkpoint": count of held-out matches per trained selector
    for label in ("imitation-ppo-10k", "shaped-100k"):
        exp, actor = HELD_ROWS[label][:2]
        n = len([m for m in held if m["experiment"] == exp and m["actor"] == actor])
        claim(f"38c.held.{label}.match_count", 126, n, src + "#L70", art)
    return held


# --------------------------------------------------------------------------------------
# Phase 38C development (71001-71002)
# --------------------------------------------------------------------------------------

DEV_ROWS = [
    # (experiment, actor, readme line, wins, mean own control str)
    ("uniform-and-heuristic", "uniform", 21, 9, "10.00"),
    ("uniform-and-heuristic", "heuristic", 22, 14, "10.50"),
    ("untrained", "untrained", 23, 0, "20.34"),
    ("ppo-10k", "ppo", 24, 0, "0.00"),
    ("ppo-10k-sampled", "ppo-sampled", 25, 7, "8.50"),
    ("ppo-10k-core", "ppo", 26, 5, "6.56"),
    ("shaped-10k", "ppo", 27, 4, "25.62"),
    ("shaped-50k", "ppo", 28, 2, "1.59"),
    ("shaped-100k", "ppo", 29, 29, "2.91"),
    ("shaped-200k", "ppo", 30, 8, "1.84"),
    ("shaped-350k", "ppo", 31, 3, "1.69"),
    ("shaped-500k", "ppo", 32, 26, "4.28"),
    ("imitation", "ppo", 33, 17, "10.56"),
    ("imitation-ppo-10k", "ppo", 34, 17, "2.75"),
]


def audit_development():
    dev = load_jsonl(P38C / "development.jsonl")
    src = "docs/phase38c/README.md"
    art = "docs/phase38c/development.jsonl"
    with (P38C / "learning-curve.csv").open(encoding="utf-8") as handle:
        curve = {(r["experiment"], r["actor"]): r for r in csv.DictReader(handle)}
    claim("38c.dev.seeds", [71001, 71002], sorted({m["scenario"]["seed"] for m in dev}), src + "#L17", art)
    claim("38c.dev.maps", ["crossroads", "orchard"], sorted({m["scenario"]["map"] for m in dev}), src + "#L17", art)
    for exp, actor, line, pub_w, pub_c in DEV_ROWS:
        rs = [m for m in dev if m["experiment"] == exp and m["actor"] == actor]
        control = sum(focal(m, "control") for m in rs) / len(rs)
        claim(f"38c.dev.{exp}.{actor}", [pub_w, 32, pub_c], [wins(rs), len(rs), f2(control)],
              f"{src}#L{line}", art, note=f"unrounded mean own control={control!r}; draws={draws(rs)}")
        row = curve.get((exp, actor))
        csv_vals = None if row is None else [int(row["wins"]), int(row["draws"]), int(row["losses"]), float(row["mean_own_control_ticks"])]
        rec_vals = [wins(rs), draws(rs), len(rs) - wins(rs) - draws(rs), control]
        claim(f"38c.curve_csv.{exp}.{actor}", csv_vals, rec_vals, "docs/phase38c/learning-curve.csv",
              art, match=csv_vals is not None and csv_vals[:3] == rec_vals[:3] and abs(csv_vals[3] - control) < 1e-9)
    # pass share 100k -> 200k (line 36)
    for exp, pub in (("shaped-100k", [533, 1478]), ("shaped-200k", [1693, 2478])):
        rs = [m for m in dev if m["experiment"] == exp]
        passes = sum(m.get("candidateChoices", {}).get("pass", 0) for m in rs)
        dec = sum(m["decisions"] for m in rs)
        claim(f"38c.dev.{exp}.pass_of_decisions", pub, [passes, dec], src + "#L36", art)
    # learning-curve.svg baselines (assemble script hardcodes 9/14 and 10.0/10.5)
    return dev


def audit_plan_and_training(local_runs: Path | None):
    plan = P38C / "plan.json"
    raw = plan.read_bytes()
    lf = raw.replace(b"\r\n", b"\n")
    tc = load_json(P38C / "training-curves.json")
    published = tc.get("candidate-500k-shaped", {}).get("planSha256")
    claim("38c.training.500k.steps", 500000, tc.get("candidate-500k-shaped", {}).get("steps"),
          "docs/phase38c/README.md#L76", "docs/phase38c/training-curves.json")
    hashes = {"crlf_checkout": hashlib.sha256(raw).hexdigest(), "lf": hashlib.sha256(lf).hexdigest()}
    claim("38c.training.500k.plan_sha256_matches_plan_json", published, hashes,
          "docs/phase38c/README.md#L76", "docs/phase38c/plan.json + training-curves.json",
          match=published in hashes.values(),
          note="README says the 500k log records 'a matching SHA-256 of the frozen plan'")
    plan_hashes = {k: v.get("planSha256") for k, v in tc.items() if isinstance(v, dict) and "planSha256" in v}
    claim("38c.training.plan_sha256_consistent_across_runs", True, plan_hashes,
          "docs/phase38c/README.md#L76", "docs/phase38c/training-curves.json",
          match=len(set(plan_hashes.values())) == 1)
    if local_runs:
        lp = local_runs.parent / "docs" / "phase38c" / "plan.json"
        found = {}
        if lp.exists():
            b = lp.read_bytes()
            found = {"local docs/phase38c/plan.json": hashlib.sha256(b).hexdigest(),
                     "local docs/phase38c/plan.json (LF)": hashlib.sha256(b.replace(b"\r\n", b"\n")).hexdigest()}
        claim("38c.local.plan_files_sha256", published, found, "docs/phase38c/README.md#L76",
              str(local_runs.parent), match=published in found.values())


# --------------------------------------------------------------------------------------
# Checkpoints
# --------------------------------------------------------------------------------------

LOCAL_CHECKPOINTS = {
    "ppo-10k": ("candidate-10k", "step-10000.zip"),
    "ppo-10k-core": ("candidate-10k-core", "step-10000.zip"),
    "shaped-10k": ("candidate-10k-shaped", "step-10000.zip"),
    "shaped-50k": ("candidate-100k-shaped", "step-50000.zip"),
    "shaped-100k": ("candidate-100k-shaped", "step-100000.zip"),
    "shaped-500k": ("candidate-500k-shaped", "step-500000.zip"),
    "imitation": ("candidate-10k-imitation", "imitation.zip"),
    "imitation-ppo-10k": ("candidate-10k-imitation", "step-10000.zip"),
}


def audit_checkpoints(local_runs: Path | None):
    manifest = load_json(P38C / "model-manifest.json")
    for name, entry in manifest["models"].items():
        path = P38C / entry["path"]
        rec = sha256_file(path) if path.exists() else None
        claim(f"38c.checkpoint.{name}.sha256", entry["sha256"], rec, "docs/phase38c/model-manifest.json",
              f"docs/phase38c/{entry['path']}")
        if local_runs and name in LOCAL_CHECKPOINTS:
            run, fname = LOCAL_CHECKPOINTS[name]
            lp = local_runs / run / fname
            claim(f"local.checkpoint.{name}.sha256", entry["sha256"], sha256_file(lp) if lp.exists() else None,
                  "docs/phase38c/model-manifest.json", f"runs/{run}/{fname}")
    pilot = load_json(P38B / "pilot-results.json")
    found = [p for p in (P38B, P38C) for p in p.rglob("*.zip") if sha256_file(p) == pilot["checkpointSha256"]]
    claim("38b.pilot.checkpoint_available", pilot["checkpointSha256"], [str(p) for p in found] or None,
          "docs/phase38b/README.md#L42", "docs/phase38b/pilot-results.json", match=bool(found),
          note="pilot checkpoint is intentionally not distributed; hash can only be checked by retraining")


# --------------------------------------------------------------------------------------
# Phase 38B pilot (53001-53004)
# --------------------------------------------------------------------------------------


def audit_pilot():
    res = load_json(P38B / "pilot-results.json")
    src = "docs/phase38b/README.md"
    art = "docs/phase38b/pilot-results.json"
    plan = load_json(P38B / "pilot-plan.json")
    out = {}
    for policy, line, pub in (("ppo", 35, [0, 0, 64, "0.00", "160.20", "0.714"]),
                              ("uniform-masked", 36, [0, 0, 64, "2.94", "61.77", "0.044"])):
        rs = [m for m in res["matches"] if m["policy"] == policy]
        n = len(rs)
        w, d = wins(rs), draws(rs)
        own = sum(focal(m, "control") for m in rs) / n
        opp = sum(sum(m["control"].values()) - focal(m, "control") for m in rs) / n
        lat_ratio = sum(m["latencyMs"] for m in rs) / sum(m["decisions"] for m in rs)
        lat_mean = float(np.mean([m["latencyMs"] / m["decisions"] for m in rs]))
        claim(f"38b.pilot.{policy}.row", pub, [w, d, n - w - d, f2(own), f2(opp), f"{lat_ratio:.3f}"],
              f"{src}#L{line}", art, note=f"unrounded own={own!r} opp={opp!r} latency(sum/sum)={lat_ratio!r} latency(mean of per-match)={lat_mean!r}")
        per_opp = {o: [wins([m for m in rs if m["scenario"]["opponent"] == o]), len([m for m in rs if m["scenario"]["opponent"] == o])] for o in HANDCRAFTED}
        per_map = {mp: [wins([m for m in rs if m["scenario"]["map"] == mp]), len([m for m in rs if m["scenario"]["map"] == mp])] for mp in ("crossroads", "forest")}
        claim(f"38b.pilot.{policy}.per_opponent_wins_of_16", {o: [0, 16] for o in HANDCRAFTED}, per_opp, src + "#L38", art)
        claim(f"38b.pilot.{policy}.per_map_wins_of_32", {mp: [0, 32] for mp in per_map}, per_map, src + "#L38", art)
        out[policy] = rs
    ppo = out["ppo"]
    accepted = sum(focal(m, "accepted") for m in ppo)
    issued = sum(sum(v for k, v in m["commandsByType"].items() if k.startswith(side(m) + ":")) for m in ppo)
    claim("38b.pilot.accepted_commands", 3780, accepted, src + "#L38", art)
    claim("38c.readme.pilot_accepted_all_3780", [3780, 3780, 0, 0],
          [accepted, issued, sum(m["masked"] for m in ppo), sum(focal(m, "rejected") for m in ppo)],
          "docs/phase38c/README.md#L9", art, note="[accepted, issued focal commands, masked, rejected]")
    holds = sum(m["commandsByType"].get(side(m) + ":hold", 0) for m in ppo)
    claim("38c.readme.pilot_moves_and_holds", [2947, 833], [issued - holds, holds], "docs/phase38c/README.md#L9", art)
    claim("38c.readme.pilot_lost_64_zero_ticks", [0, 64, 0],
          [wins(ppo), len(ppo), sum(focal(m, "control") for m in ppo)], "docs/phase38c/README.md#L9", art)
    claim("progress.m0.pilot_0_of_64", [0, 64], [wins(ppo), len(ppo)], "docs/PROGRESS.md#L29", art)
    tr = res["training"]
    won_eps = sum(e["result"]["winner"] == e["scenario"]["side"] for e in tr["completed"])
    claim("38b.pilot.training_episodes_won", [38, 1], [len(tr["completed"]), won_eps], src + "#L38", art)
    claim("38b.pilot.training_decisions", [2048, 2048], [tr["decisions"], plan["training"]["steps"]], src + "#L31", art)
    claim("38b.pilot.network_seed", 38, plan["training"]["networkSeed"], src + "#L31", "docs/phase38b/pilot-plan.json")
    claim("38b.pilot.training_seconds", "4.20", f2(tr["seconds"]), src + "#L38", art)
    claim("38b.pilot.decisions_per_second", 488, round(tr["decisions"] / tr["seconds"]), src + "#L38", art,
          note=f"unrounded {tr['decisions'] / tr['seconds']!r}")
    claim("38b.pilot.evaluation_seconds", "16.02", f2(res["evaluationSeconds"]), src + "#L38", art)
    claim("38b.pilot.evaluation_matches", 128, len(res["matches"]), src + "#L38", art)
    claim("38b.pilot.eval_seeds", plan["evaluation"]["seeds"], sorted({m["scenario"]["seed"] for m in res["matches"]}), src + "#L31", art)
    claim("38b.pilot.plan_sha256", res["planSha256"], hashlib.sha256((P38B / "pilot-plan.json").read_bytes().replace(b"\r\n", b"\n")).hexdigest(),
          src + "#L31", "docs/phase38b/pilot-plan.json (LF-normalised)",
          match=res["planSha256"] in (hashlib.sha256((P38B / "pilot-plan.json").read_bytes()).hexdigest(),
                                      hashlib.sha256((P38B / "pilot-plan.json").read_bytes().replace(b"\r\n", b"\n")).hexdigest()))

    # Archived replay + diagnosis (phase38c README line 9)
    diag = load_json(P38C / "pilot-diagnosis.json")
    replay = load_json(P38B / "pilot-replay.json")
    first = res["matches"][0]
    claim("38c.readme.pilot_replay_digest_links", [diag["digest"], diag["digest"]], [replay["digest"], first["digest"]],
          "docs/phase38c/README.md#L9", "docs/phase38b/pilot-replay.json, pilot-diagnosis.json")
    pub = {"commands": 58, "inFlightReplacements": 23, "directionReversals": 13, "holds": 14, "retreatMoves": 7,
           "control": {"blue": 0, "red": 187}, "side": "blue"}
    claim("38c.readme.pilot_diagnosis_values", pub, {k: diag[k] for k in pub}, "docs/phase38c/README.md#L9",
          "docs/phase38c/pilot-diagnosis.json")
    claim("38c.readme.pilot_replay_matches_eval_row",
          [58, {"blue": 0, "red": 187}],
          [first["accepted"]["blue"], first["control"]], "docs/phase38c/README.md#L9", art,
          note=f"replay commands list length={len(replay.get('commands', []))} (both sides)")


# --------------------------------------------------------------------------------------
# Command v4 reserved final test (pool reserved-final-v1 is OPENED; never tune on it)
# --------------------------------------------------------------------------------------

REPORT_CI = {  # docs/command_final_test_report_v1.md lines 17-19
    "fixed": {"balanced": ["17.7", "49.8"], "aggressive": ["31.5", "60.9"], "defensive": ["7.1", "35.8"]},
    "mixed": {"balanced": ["2.0", "45.4"], "aggressive": ["42.1", "76.9"], "defensive": ["8.2", "33.7"]},
    "cem": {"balanced": ["14.7", "21.1"], "aggressive": ["25.0", "47.8"], "defensive": ["9.7", "21.3"]},
}

README_V4 = {  # group: (README line, balanced, aggressive, defensive)
    "fixed": (31, "31.1", "46.6", "22.1"),
    "mixed": (32, "29.6", "63.2", "22.0"),
    "cem": (33, "17.9", "39.2", "14.5"),
}


def audit_command_v4(command_runs: Path | None):
    battles_doc = load_json(DOCS / "command_final_battles_v1.json")
    summary = load_json(DOCS / "command_final_summary_v1.json")
    freeze = load_json(DOCS / "command_final_freeze_v1.json")
    battles = battles_doc["battles"]
    art = "docs/command_final_battles_v1.json"
    claim("v4.total_battles", 8640, len(battles), "README.md#L25", art)
    claim("v4.summary_total_battles", 8640, summary["total_battles"], "README.md#L25", "docs/command_final_summary_v1.json")
    per_model_idx = defaultdict(list)
    for b in battles:
        per_model_idx[b["model_id"]].append(b["index"])
    claim("v4.indices_contiguous_per_checkpoint", True,
          all(v == list(range(len(v))) for v in per_model_idx.values()), "docs/command_final_test_report_v1.md#L13", art,
          note="index restarts at 0 for each of the nine checkpoints (0..959)")
    claim("v4.scenario_pool", "reserved-final-v1", battles_doc["scenario_pool"], "docs/command_final_test_report_v1.md#L3", art)
    fb = (DOCS / "command_final_freeze_v1.json").read_bytes()
    fz_hashes = {"checkout": hashlib.sha256(fb).hexdigest(), "lf": hashlib.sha256(fb.replace(b"\r\n", b"\n")).hexdigest()}
    claim("v4.freeze_sha256", summary["freeze_sha256"], fz_hashes,
          "docs/command_final_summary_v1.json", "docs/command_final_freeze_v1.json",
          match=summary["freeze_sha256"] in fz_hashes.values())
    claim("v4.battles_freeze_sha256", summary["freeze_sha256"], battles_doc["freeze_sha256"], "docs/command_final_summary_v1.json", art)

    # Score consistency: win=1, draw=0.5, loss=0
    bad = 0
    for b in battles:
        agent = b["scenario"]["agent_army"]
        expect = 1.0 if b["winner"] == agent else (0.5 if b["winner"] in (None, "Draw", "draw") else 0.0)
        bad += expect != b["score"]
    claim("v4.score_field_consistent_with_winner", 0, bad, "README.md#L27", art)
    winners = sorted({str(b["winner"]) for b in battles})

    model_group = {m["id"]: m["group"] for m in freeze["models"]}
    freeze_sha = {m["id"]: m["sha256"] for m in freeze["models"]}
    by = defaultdict(list)
    for b in battles:
        by[(b["model_id"], b["scenario"]["opponent"])].append(b)
    sha_mismatch = sum(b["checkpoint_sha256"] != freeze_sha.get(b["model_id"]) for b in battles)
    claim("v4.battle_rows_sha_match_freeze", 0, sha_mismatch, "docs/command_final_test_report_v1.md#L3", art)
    claim("v4.summary_sha_match_freeze", freeze_sha, {m["id"]: m["checkpoint_sha256"] for m in summary["models"]},
          "docs/command_final_summary_v1.json", "docs/command_final_freeze_v1.json")
    per_model_counts = {mid: sum(len(v) for (m, _), v in by.items() if m == mid) for mid in model_group}
    claim("v4.battles_per_checkpoint", {mid: 960 for mid in model_group}, per_model_counts, "docs/command_final_test_report_v1.md#L7", art)

    # Configuration grid per checkpoint: 20 seeds x 2 maps x 2 x 2 rosters x 2 sides x 3 opponents
    grid = {mid: len({json.dumps(b["scenario"], sort_keys=True) for b in battles if b["model_id"] == mid}) for mid in model_group}
    claim("v4.unique_scenarios_per_checkpoint", {mid: 960 for mid in model_group}, grid, "docs/command_final_test_report_v1.md#L7", art)
    seeds = sorted({b["scenario"]["simulator_seed"] for b in battles})
    claim("v4.simulator_seeds", [200000, 200019, 20], [seeds[0], seeds[-1], len(seeds)], "docs/command_final_freeze_v1.json", art)

    run_scores = defaultdict(dict)
    for (mid, opp), rs in by.items():
        run_scores[model_group[mid]].setdefault(opp, []).append((mid, sum(b["score"] for b in rs) / len(rs), rs))
    for group, (line, pb, pa, pd) in README_V4.items():
        rec = []
        unrounded = []
        for opp in ("balanced", "aggressive", "defensive"):
            runs = run_scores[group][opp]
            pooled = sum(sum(b["score"] for b in rs) for _, _, rs in runs) / sum(len(rs) for _, _, rs in runs)
            mean_of_runs = float(np.mean([s for _, s, _ in runs]))
            rec.append(f"{100 * pooled:.1f}")
            unrounded.append(pooled)
            assert abs(pooled - mean_of_runs) < 1e-12
            comp = next(c for c in summary["comparisons"] if c["group"] == group and c["opponent"] == opp)
            claim(f"v4.summary_mean_score.{group}.{opp}", comp["mean_score"], pooled,
                  "docs/command_final_summary_v1.json", art, match=abs(comp["mean_score"] - pooled) < 1e-12)
            claim(f"v4.summary_scores_by_run.{group}.{opp}", comp["scores_by_run"],
                  [s for _, s, _ in sorted(runs, key=lambda r: r[0])], "docs/command_final_summary_v1.json", art,
                  match=np.allclose(comp["scores_by_run"], [s for _, s, _ in sorted(runs, key=lambda r: r[0])]))
            nd = sum(b["winner"] is None for _, _, rs in runs for b in rs)
            nw = sum(b["score"] == 1.0 for _, _, rs in runs for b in rs)
            claim(f"v4.wins_draws.{group}.{opp}", "informational", {"wins": nw, "draws": nd,
                  "wins_only_pct": f"{100 * nw / 960:.1f}"}, "README.md#L27", art, match=True,
                  note="draws scored 0.5; wins_only_pct shows the effect of the half-point rule")
            claim(f"v4.summary_battles.{group}.{opp}", 960, sum(len(rs) for _, _, rs in runs),
                  "docs/command_final_test_report_v1.md#L13", art)
            lo, hi = comp["score_ci95_hierarchical"]
            pub_ci = REPORT_CI[group][opp]
            rec_ci = [f"{100 * lo:.1f}", f"{100 * hi:.1f}"]
            claim(f"v4.report_ci_vs_summary.{group}.{opp}", pub_ci, rec_ci,
                  "docs/command_final_test_report_v1.md#L17-L19", "docs/command_final_summary_v1.json",
                  match=all(abs(float(p) - r) <= 0.05 + 1e-9 for p, r in zip(pub_ci, (100 * lo, 100 * hi))),
                  note=f"raw summary interval={[100 * lo, 100 * hi]!r} (match = within half-up rounding of 0.05 pp); bootstrap itself not recomputed (resample count/RNG seed not published)")
        claim(f"v4.readme.{group}", [pb, pa, pd], rec, f"README.md#L{line}", art,
              note=f"unrounded={unrounded!r}; draws count 0.5")
        claim(f"v4.report.{group}", [pb, pa, pd], rec, "docs/command_final_test_report_v1.md#L17-L19", art)

    # per-seed balanced scores (report line 23)
    for group, pub in (("fixed", ["17.5", "50.3", "25.6"]), ("mixed", ["1.9", "42.5", "44.5"])):
        runs = sorted(run_scores[group]["balanced"], key=lambda r: r[0])
        claim(f"v4.report.{group}.balanced_by_seed", pub, [f"{100 * s:.1f}" for _, s, _ in runs],
              "docs/command_final_test_report_v1.md#L21", art, note=repr([s for _, s, _ in runs]))
    cem = {opp: sorted(run_scores["cem"][opp], key=lambda r: r[0]) for opp in ("balanced", "aggressive", "defensive")}
    same = all(abs(v[0][1] - v[2][1]) < 1e-12 for v in cem.values())
    claim("v4.report.cem_seed0_equals_seed2", True, same, "docs/command_final_test_report_v1.md#L21", art,
          note=repr({o: [s for _, s, _ in v] for o, v in cem.items()}))
    cem0 = {(json.dumps(b["scenario"], sort_keys=True)): (b["winner"], b["ticks"]) for b in battles if b["model_id"] == "command-cem-v2-seed0-gen8"}
    cem2 = {(json.dumps(b["scenario"], sort_keys=True)): (b["winner"], b["ticks"]) for b in battles if b["model_id"] == "command-cem-v2-seed2-gen8"}
    claim("v4.cem_seed0_seed2_identical_battles", "not claimed", sum(cem0[k] == cem2.get(k) for k in cem0),
          "docs/command_final_test_report_v1.md#L21", art, match=True,
          note="count of 960 scenarios with identical (winner, ticks); informational")

    # group-level secondary numbers (report line 27)
    for group, ticks, lat in (("fixed", 958, "1.117"), ("mixed", 969, "1.227"), ("cem", 909, "0.238")):
        rs = [b for b in battles if model_group[b["model_id"]] == group]
        inv = sum(b["invalid_actions"] for b in rs)
        mt = float(np.mean([b["ticks"] for b in rs]))
        lat_battle = float(np.mean([b["inference_ms_per_decision"] for b in rs]))
        dec = sum(b["decisions"] for b in rs)
        lat_decision = sum(b["inference_ms_per_decision"] * b["decisions"] for b in rs) / dec
        per_model = [m["mean_inference_ms_per_decision"] for m in summary["models"] if m["group"] == group]
        claim(f"v4.report.{group}.battles_invalid_ticks", [2880, 0, ticks], [len(rs), inv, round(mt)],
              "docs/command_final_test_report_v1.md#L23", art, note=f"unrounded mean ticks={mt!r}")
        candidates = {"mean_of_battle_means": f"{lat_battle:.3f}", "decision_weighted": f"{lat_decision:.3f}",
                      "mean_of_model_summaries": f"{float(np.mean(per_model)):.3f}"}
        claim(f"v4.report.{group}.latency_ms", lat, candidates, "docs/command_final_test_report_v1.md#L23", art,
              match=lat in candidates.values())
    claim("v4.report.runner_wall_seconds", "670.5", f"{summary['runner_wall_seconds']:.1f}",
          "docs/command_final_test_report_v1.md#L9", "docs/command_final_summary_v1.json")
    claim("v4.report.battles_per_second", "12.9", f"{8640 / summary['runner_wall_seconds']:.1f}",
          "docs/command_final_test_report_v1.md#L9", "docs/command_final_summary_v1.json")
    claim("v4.winner_values_seen", "informational", winners, "README.md#L27", art, match=True)

    # Freeze committed before results (report line 3: freeze = 182bc1f)
    try:
        def first_commit(path):
            out = subprocess.run(["git", "log", "--diff-filter=A", "--format=%h %cI", "--", path], cwd=ROOT,
                                 capture_output=True, text=True, check=True).stdout.strip().splitlines()
            return out[-1] if out else None
        fz = first_commit("docs/command_final_freeze_v1.json")
        sm = first_commit("docs/command_final_summary_v1.json")
        claim("v4.freeze_commit_precedes_results", ["182bc1f", "before summary"], [fz, sm],
              "docs/command_final_test_report_v1.md#L3", "git history",
              match=bool(fz and sm and fz.startswith("182bc1f") and fz.split()[1] < sm.split()[1]))
    except Exception as exc:  # pragma: no cover - git unavailable
        claim("v4.freeze_commit_precedes_results", "182bc1f", f"git error: {exc}", "docs/command_final_test_report_v1.md#L3", "git", match=False)

    if command_runs:
        for m in freeze["models"]:
            p = command_runs.parent / m["artifact"]
            claim(f"local.v4.checkpoint.{m['id']}.sha256", m["sha256"], sha256_file(p) if p.exists() else None,
                  "docs/command_final_freeze_v1.json", str(p))


# --------------------------------------------------------------------------------------
# Cross-check committed artifacts against original local outputs
# --------------------------------------------------------------------------------------

DEV_SOURCES = {
    "uniform-and-heuristic": ("candidate-dev-references", "evaluation.json"),
    "untrained": ("candidate-dev-untrained", "evaluation.json"),
    "ppo-10k": ("candidate-10k", "development-10000.json"),
    "ppo-10k-sampled": ("candidate-dev-sampled", "evaluation.json"),
    "ppo-10k-core": ("candidate-10k-core", "development-10000.json"),
    "shaped-10k": ("candidate-10k-shaped", "development-10000.json"),
    "imitation": ("candidate-10k-imitation", "development-imitation.json"),
    "imitation-ppo-10k": ("candidate-10k-imitation", "development-10000.json"),
    "shaped-50k": ("candidate-100k-shaped", "development-50000.json"),
    "shaped-100k": ("candidate-100k-shaped", "development-100000.json"),
    "shaped-200k": ("candidate-500k-shaped", "development-200000.json"),
    "shaped-350k": ("candidate-500k-shaped", "development-350000.json"),
    "shaped-500k": ("candidate-500k-shaped", "development-500000.json"),
}
HELD_SOURCES = {
    "legacy-uniform": ("candidate-held-legacy", "evaluation.json"),
    "uniform-and-heuristic": ("candidate-held-references", "evaluation.json"),
    "imitation": ("candidate-held-imitation", "evaluation.json"),
    "imitation-ppo-10k": ("candidate-held-imitation-ppo", "evaluation.json"),
    "shaped-100k": ("candidate-held-shaped", "evaluation.json"),
    "shaped-500k": ("candidate-held-500k", "evaluation.json"),
}
REPLAYS = {
    "docs/phase38c/held-out-replay.json": "candidate-held-imitation-ppo/replay.json",
    "docs/phase38c/material-replay.json": "candidate-held-shaped/replay.json",
    "docs/phase38c/showcase.json": "candidate-10k-imitation/replay.json",
    "docs/phase38b/pilot-replay.json": "phase38b-pilot-recheck/pilot-replay.json",
}


def audit_local(local_runs: Path, held, dev):
    for split, sources, rows in (("dev", DEV_SOURCES, dev), ("held", HELD_SOURCES, held)):
        for exp, (run, fname) in sources.items():
            p = local_runs / run / fname
            if not p.exists():
                claim(f"local.{split}.{exp}", "present", None, "scripts/assemble_candidate_report.py", f"runs/{run}/{fname}", match=False)
                continue
            original = load_json(p)
            committed = [{k: v for k, v in m.items() if k != "experiment"} for m in rows if m["experiment"] == exp]
            claim(f"local.{split}.{exp}.records_identical", len(original),
                  sum(a == b for a, b in zip(original, committed)) if len(original) == len(committed) else f"len {len(committed)}",
                  "scripts/assemble_candidate_report.py", f"runs/{run}/{fname}")
    for doc, local in REPLAYS.items():
        a, b = ROOT / doc, local_runs / local
        claim(f"local.replay.{Path(doc).name}", sha256_file(b) if b.exists() else None, sha256_file(a),
              doc, f"runs/{local}")
    # 126-digest recheck: candidate-held-imitation-ppo-recheck vs original
    orig = load_json(local_runs / "candidate-held-imitation-ppo" / "evaluation.json")
    rec = load_json(local_runs / "candidate-held-imitation-ppo-recheck" / "evaluation.json")
    same = sum(x["digest"] == y["digest"] for x, y in zip(orig, rec))
    claim("local.held.recheck_126_digests", [126, 126], [len(rec), same], "docs/phase38c/README.md#L70",
          "runs/candidate-held-imitation-ppo-recheck/evaluation.json",
          note="the only local recheck run is for imitation-ppo-10k; there is no recheck run for shaped-100k")
    rechecks = sorted(p.name for p in local_runs.iterdir() if p.is_dir() and "recheck" in p.name)
    claim("local.held.recheck_runs_present", ["(selected checkpoint)"], rechecks, "docs/phase38c/README.md#L70",
          str(local_runs), match=True, note="informational")
    # Pilot recheck: committed pilot-results vs separate evaluation of the saved checkpoint
    pr = load_json(P38B / "pilot-results.json")
    pc = load_json(local_runs / "phase38b-pilot-recheck" / "pilot-results.json")
    same = sum(x["digest"] == y["digest"] for x, y in zip(pr["matches"], pc["matches"]))
    claim("local.pilot.recheck_128_digests", [128, 128], [len(pc["matches"]), same], "docs/phase38b/README.md#L38",
          "runs/phase38b-pilot-recheck/pilot-results.json")
    claim("local.pilot.recheck_checkpoint_sha", pr["checkpointSha256"], pc["checkpointSha256"], "docs/phase38b/README.md#L42",
          "runs/phase38b-pilot-recheck/pilot-results.json")
    claim("local.pilot.fresh_training_rerun_artifact", "present", None, "docs/phase38b/README.md#L38", str(local_runs),
          match=False, note="'a fresh training run reproduced all 128 digests': no fresh-training output found under runs/")
    # Training logs: committed training-curves vs local training.json scalars
    tc = load_json(P38C / "training-curves.json")
    for run in sorted({r for r, _ in LOCAL_CHECKPOINTS.values()}):
        p = local_runs / run / "training.json"
        if p.exists():
            t = load_json(p)
            keys = ("steps", "planSha256", "shaping", "coreFeatures")
            claim(f"local.training.{run}", {k: t.get(k) for k in keys}, {k: tc.get(run, {}).get(k) for k in keys},
                  "docs/phase38c/training-curves.json", f"runs/{run}/training.json")


def _dedupe(rs):
    groups = defaultdict(list)
    for m in rs:
        groups[m["digest"]].append(m)
    return groups


def audit_duplicates(held, dev):
    """Identical replay digests inside one selector's grid = the same game counted more than once.

    Crossroads is a fixed map: the seed only drives commander RNG. Deterministic selectors facing
    deterministic handcrafted generals can therefore replay the identical game on different seeds.
    """
    fields = ("tick", "control", "result", "blue", "red", "accepted", "decisions")
    for label, (exp, actor, line, _per, total) in HELD_ROWS.items():
        rs = [m for m in held if m["experiment"] == exp and m["actor"] == actor and m["opponent"] in HANDCRAFTED]
        groups = _dedupe(rs)
        dups = [g for g in groups.values() if len(g) > 1]
        consistent = all(all({k: m[k] for k in fields} == {k: g[0][k] for k in fields} for m in g) for g in dups)
        uniq_wins = sum(won(g[0]) for g in groups.values())
        seeds = sorted({tuple(sorted(m["scenario"]["seed"] for m in g)) for g in dups})
        maps = sorted({m["scenario"]["map"] for g in dups for m in g})
        claim(f"38c.held.{label}.distinct_games_vs_handcrafted", [total, 72], [uniq_wins, len(groups)],
              f"docs/phase38c/README.md#L{line}", "docs/phase38c/held-out.jsonl (digest field)",
              match=len(groups) == 72,
              note=f"[wins, games] counting each distinct replay digest once; {len(dups)} digest groups repeat across seeds "
                   f"{seeds} on maps {maps}; duplicate rows identical in outcome fields: {consistent}")
        cross = [m for m in rs if m["scenario"]["map"] == "crossroads"]
        claim(f"38c.held.{label}.crossroads_distinct", [24, 24], [len(cross), len(_dedupe(cross))],
              "docs/phase38c/README.md#L52", "docs/phase38c/held-out.jsonl", match=len(_dedupe(cross)) == 24,
              note=f"crossroads wins (all rows)={wins(cross)}, (distinct games)={sum(won(g[0]) for g in _dedupe(cross).values())}")
    for exp, actor, line, _w, _c in DEV_ROWS:
        rs = [m for m in dev if m["experiment"] == exp and m["actor"] == actor]
        claim(f"38c.dev.{exp}.{actor}.distinct_games", 32, len(_dedupe(rs)), f"docs/phase38c/README.md#L{line}",
              "docs/phase38c/development.jsonl")
    pilot = load_json(P38B / "pilot-results.json")
    for policy in ("ppo", "uniform-masked"):
        rs = [m for m in pilot["matches"] if m["policy"] == policy]
        groups = _dedupe(rs)
        maps = sorted({m["scenario"]["map"] for g in groups.values() if len(g) > 1 for m in g})
        claim(f"38b.pilot.{policy}.distinct_games", 64, len(groups), "docs/phase38b/README.md#L35-L38",
              "docs/phase38b/pilot-results.json", note=f"duplicate digests on maps {maps}")


def audit_command_ledgers(command_runs: Path):
    root = command_runs / "command_final_v1"
    battles = load_json(DOCS / "command_final_battles_v1.json")["battles"]
    freeze = load_json(DOCS / "command_final_freeze_v1.json")
    after = {h.strip().lower() for h in (root / "ledger_hashes_after.txt").read_text(encoding="utf-8-sig").split() if h.strip()}
    before = {h.strip().lower() for h in (root / "ledger_hashes_before.txt").read_text(encoding="utf-8-sig").split() if h.strip()}
    ledger_rows, ledger_hashes = [], set()
    for m in freeze["models"]:
        p = root / (m["id"] + ".jsonl")
        ledger_hashes.add(sha256_file(p))
        ledger_rows += load_jsonl(p)
    claim("local.v4.ledger_hashes_unchanged_by_replay", True, before == after, "docs/command_final_test_report_v1.md#L9",
          "runs/command_final_v1/ledger_hashes_{before,after}.txt")
    claim("local.v4.ledger_files_match_recorded_hashes", sorted(after), sorted(ledger_hashes),
          "docs/command_final_test_report_v1.md#L9", "runs/command_final_v1/*.jsonl", match=ledger_hashes == after)
    claim("local.v4.ledger_rows_equal_battle_rows", len(battles),
          sum(a == b for a, b in zip(ledger_rows, battles)) if len(ledger_rows) == len(battles) else f"len {len(ledger_rows)}",
          "docs/command_final_battles_v1.json", "runs/command_final_v1/*.jsonl")
    claim("local.v4.freeze_sha256_txt", load_json(DOCS / "command_final_summary_v1.json")["freeze_sha256"],
          (root / "freeze_sha256.txt").read_text(encoding="utf-8-sig").strip(), "docs/command_final_summary_v1.json",
          "runs/command_final_v1/freeze_sha256.txt")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--local-runs", type=Path, default=Path("C:/Users/aksha/Desktop/Echelon-arena-candidates/runs"))
    parser.add_argument("--command-runs", type=Path, default=Path("C:/Users/aksha/Desktop/Echelon/runs"))
    parser.add_argument("--no-local", action="store_true")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    local = None if args.no_local or not args.local_runs.exists() else args.local_runs
    command = None if args.no_local or not args.command_runs.exists() else args.command_runs

    held = audit_held_out()
    dev = audit_development()
    # Replay files link to evaluation rows (digest stored in the replay must be a row digest)
    for fname, rows, exp, extra in (("material-replay.json", held, "shaped-100k", {"opponent": "balanced", "seed": 81001}),
                                    ("held-out-replay.json", held, "imitation-ppo-10k", {}),
                                    ("showcase.json", dev, "imitation-ppo-10k", {"opponent": "defensive"})):
        digest = load_json(P38C / fname)["digest"]
        hit = [m for m in rows if m["digest"] == digest]
        rec = [{"experiment": m["experiment"], "opponent": m["opponent"], "seed": m["scenario"]["seed"],
                "map": m["scenario"]["map"], "side": side(m), "winner": m["result"]["winner"]} for m in hit]
        def fits(m):
            return m["experiment"] == exp and all(
                (m["opponent"] if k == "opponent" else m["scenario"][k]) == v for k, v in extra.items())
        ok = len(hit) >= 1 and all(m["experiment"] == exp for m in hit) and any(fits(m) for m in hit)
        claim(f"38c.replay_row_link.{fname}", {"experiment": exp, **extra}, rec, "docs/phase38c/README.md#L68-L70",
              f"docs/phase38c/{fname}", match=ok,
              note="node web/field-arena/learning-worker.mjs --verify reproduces this digest (see c-ai-claims.md)")
    audit_plan_and_training(local)
    audit_checkpoints(local)
    audit_pilot()
    audit_command_v4(command)
    audit_duplicates(held, dev)
    if local:
        audit_local(local, held, dev)
    if command:
        audit_command_ledgers(command)

    mismatches = sorted(k for k, v in CLAIMS.items() if not v["match"])
    report = {"claims": CLAIMS,
              "summary": {"total": len(CLAIMS), "matched": len(CLAIMS) - len(mismatches), "mismatches": mismatches,
                          "local_runs": str(local) if local else None, "command_runs": str(command) if command else None}}
    text = json.dumps(report, indent=1, default=str)
    if args.out:
        args.out.write_text(text + "\n", encoding="utf-8")
    sys.stdout.write(text + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
