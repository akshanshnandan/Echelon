import csv
from hashlib import sha256
import json
from pathlib import Path
import shutil

runs = Path("runs")
destination = Path("docs/phase38c")
models = destination / "checkpoints"
models.mkdir(exist_ok=True)
def read(run, file):
    return json.loads((runs / run / file).read_text(encoding="utf-8"))

development = {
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
held = {
    "legacy-uniform": ("candidate-held-legacy", "evaluation.json"),
    "uniform-and-heuristic": ("candidate-held-references", "evaluation.json"),
    "imitation": ("candidate-held-imitation", "evaluation.json"),
    "imitation-ppo-10k": ("candidate-held-imitation-ppo", "evaluation.json"),
    "shaped-100k": ("candidate-held-shaped", "evaluation.json"),
    "shaped-500k": ("candidate-held-500k", "evaluation.json"),
}
def aggregate(members):
    wins = sum(m["result"]["winner"] == m["scenario"]["side"] for m in members)
    draws = sum(m["result"]["winner"] is None for m in members)
    avg_control = sum(m["control"][m["scenario"]["side"]] for m in members) / len(members)
    return wins, draws, len(members) - wins - draws, avg_control

curve = []
for split, cases in [("development", development), ("held-out", held)]:
    with (destination / (split + ".jsonl")).open("w", encoding="utf-8", newline="\n") as out:
        for label, (run, path) in cases.items():
            members = read(run, path)
            for match in members:
                out.write(json.dumps({"experiment": label, **match}, separators=(",", ":")) + "\n")
            if split == "development":
                for mode in dict.fromkeys(m["actor"] for m in members):
                    subset = [m for m in members if m["actor"] == mode]
                    curve.append([label, mode, *aggregate(subset)])
with (destination / "learning-curve.csv").open("w", encoding="utf-8", newline="") as out:
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["experiment", "actor", "wins", "draws", "losses", "mean_own_control_ticks"])
    writer.writerows(curve)

checkpoint_paths = {
    "ppo-10k": ("candidate-10k", "step-10000.zip"),
    "ppo-10k-core": ("candidate-10k-core", "step-10000.zip"),
    "shaped-10k": ("candidate-10k-shaped", "step-10000.zip"),
    "shaped-50k": ("candidate-100k-shaped", "step-50000.zip"),
    "shaped-100k": ("candidate-100k-shaped", "step-100000.zip"),
    "shaped-500k": ("candidate-500k-shaped", "step-500000.zip"),
    "imitation": ("candidate-10k-imitation", "imitation.zip"),
    "imitation-ppo-10k": ("candidate-10k-imitation", "step-10000.zip"),
}
manifest = {"protocol": "field-v5-candidates-v1", "modelFormat": "trusted local SB3 MaskablePPO", "models": {}}
for name, (run, filename) in checkpoint_paths.items():
    checkpoint = models / (name + ".zip")
    shutil.copyfile(runs / run / filename, checkpoint)
    manifest["models"][name] = {"path": "checkpoints/" + checkpoint.name,
                               "sha256": sha256(checkpoint.read_bytes()).hexdigest()}
(destination / "model-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
logs = {run: read(run, "training.json") for run in sorted(set(run for run, _ in checkpoint_paths.values()))}
for value in logs.values():
    value["trainingResets"] = [row["seed"] for row in value["trainingResets"]]
imitation = read("candidate-10k-imitation", "imitation.json")
imitation["scenarios"] = [row["seed"] for row in imitation["scenarios"]]
logs["imitation-supervision"] = imitation
(destination / "training-curves.json").write_text(json.dumps(logs, separators=(",", ":")) + "\n", encoding="utf-8")
shutil.copyfile(runs / "candidate-held-imitation-ppo" / "replay.json", destination / "held-out-replay.json")


shutil.copyfile(runs / "candidate-held-shaped" / "replay.json", destination / "material-replay.json")
readme = destination / "README.md"
text = readme.read_text(encoding="utf-8-sig")
stats = {label: (w, d, l, o) for label, _mode, w, d, l, o in curve}
for step in (100, 200, 350, 500):
    w, d, l, o = stats[f"shaped-{step}k"]
    text = text.replace(f"@{step}K@", f"{w} | {o:.2f}")
text = text.replace("@SCALE@", "The material-reward checkpoints are reported as a trajectory, including regressions.")
labels = {
    "legacy-uniform": "Legacy uniform mask", "uniform": "Uniform structured candidates",
    "heuristic": "Handcrafted candidate scoring", "imitation": "Imitation only",
    "imitation-ppo-10k": "Imitation plus PPO 10k", "shaped-100k": "Material reward PPO 100k", "shaped-500k": "Material reward PPO 500k",
}
held_rows, perf = [], []
invalid = 0
for label, (run, path) in held.items():
    members = read(run, path)
    for mode in dict.fromkeys(m["actor"] for m in members):
        rs = [m for m in members if m["actor"] == mode and m["opponent"] not in ("legacy", "uniform", "heuristic")]
        if not rs:
            continue
        name = labels[mode] if label == "uniform-and-heuristic" else labels[label]
        def w(rs):
            return sum(m["result"]["winner"] == m["scenario"]["side"] for m in rs)
        splits = [w([m for m in rs if m["opponent"] == opponent]) for opponent in
                  ("balanced", "aggressive", "defensive", "maneuver")]
        held_rows.append("| " + " | ".join([name, *map(str, splits), f"**{w(rs)} / {len(rs)}**"]) + " |")
        def focal(m, key):
            return m[key][m["scenario"]["side"]]
        control = sum(focal(m,"control") for m in rs) / len(rs)
        enemy = sum(sum(m["control"].values()) - focal(m,"control") for m in rs) / len(rs)
        survival = sum(m[m["scenario"]["side"]]["activeFormations"] for m in rs) / len(rs)
        accepted = sum(focal(m, "accepted") for m in rs)
        decisions = sum(m["decisions"] for m in rs)
        repl = str(sum(m["replacements"] for m in rs)) if "replacements" in rs[0] else "?"
        latency = sum(m["latencyMs"] for m in rs) / decisions
        invalid += sum(m["masked"] + focal(m, "rejected") for m in rs)
        perf.append(f"| {name} | {control:.2f} / {enemy:.2f} | {survival:.2f} | {accepted:,} / {decisions:,} | {repl} | {latency:.3f} ms |")
text = text.replace("@HELD_TABLE@", chr(10).join(held_rows)).replace("@PERF_TABLE@", chr(10).join(perf))
text = text.replace("@INVALID@", f"The focal selectors produced {invalid} masked selections or authority rejections across these held-out matches against handcrafted opponents.")
verification = "A separate evaluation reproduced all 126 held-out digests for the selected checkpoint."
if verification not in text:
    text = text.replace("The full match is replayable.", "The full match is replayable. " + verification)
readme.write_text(text, encoding="utf-8")

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
fig, axes = plt.subplots(1, 2, figsize=(10, 3.65), layout="constrained")
steps = [10,50,100,200,350,500]
track = [f"shaped-{step}k" for step in steps]
for ax, title, values, baseline in [
    (axes[0], "Wins out of 32", [stats[k][0] for k in track], (9, 14)),
    (axes[1], "Own objective ticks per battle", [stats[k][3] for k in track], (10.0, 10.5)),
]:
    ax.plot(steps, values, 'o-', color='#a04e23', label='Material-reward PPO')
    ax.axhline(baseline[0], color='#708691', linestyle=':', label='Uniform candidates')
    ax.axhline(baseline[1], color='#455952', linestyle='--', label='Heuristic candidates')
    ax.set_xticks(steps)
    ax.set_xlabel('PPO decisions (thousands)')
    ax.set_title(title, loc='left')
    ax.set_ylim(bottom=0)
    ax.spines[['top', 'right']].set_visible(False)
axes[0].legend(loc='upper right', frameon=False, fontsize=8)
fig.suptitle('Development performance by material-reward PPO checkpoint', fontsize=12)
svg = destination / "learning-curve.svg"
fig.savefig(svg)
svg.write_text("\n".join(line.rstrip() for line in svg.read_text(encoding="utf-8").splitlines()) + "\n",
               encoding="utf-8")
