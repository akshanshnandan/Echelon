# Structured candidate SDK

Install Node 24 and the Python dependencies in [requirements.txt](../../requirements.txt). Run from the repository root. [Phase 38B's protocol](../phase38b/SDK.md) and checkpoints still work with the original worker flags.

```powershell
npm ci --prefix web
python -m pip install -r requirements.txt
node web/field-arena/learning-worker.mjs --diagnose docs/phase38b/pilot-replay.json blue
python -m echelon.field_learning.candidate_experiment evaluate --actors uniform heuristic --output runs/candidate-dev-references
python -m echelon.field_learning.candidate_experiment evaluate --actors untrained --output runs/candidate-dev-untrained
python -m echelon.field_learning.candidate_experiment train --output runs/candidate-10k
python -m echelon.field_learning.candidate_experiment train --core-features --output runs/candidate-10k-core
python -m echelon.field_learning.candidate_experiment train --shaping --output runs/candidate-10k-shaped
python -m echelon.field_learning.candidate_experiment train --imitate --output runs/candidate-10k-imitation
python -m echelon.field_learning.candidate_experiment evaluate --actors ppo-sampled --checkpoint runs/candidate-10k/step-10000.zip --output runs/candidate-dev-sampled
python -m echelon.field_learning.candidate_experiment train --shaping --budget 100000 --resume runs/candidate-10k-shaped/step-10000.zip --output runs/candidate-100k-shaped
python -m echelon.field_learning.candidate_experiment train --shaping --budget 500000 --resume runs/candidate-100k-shaped/step-100000.zip --output runs/candidate-500k-shaped
node web/field-arena/learning-worker.mjs --verify runs/candidate-100k-shaped/replay.json
```

The reporting grid runs separately from model development. The staged archive paths below are also available in [the checkpoint manifest](model-manifest.json).

```powershell
python -m echelon.field_learning.candidate_experiment evaluate --split heldOut --actors legacy-uniform --output runs/candidate-held-legacy
python -m echelon.field_learning.candidate_experiment evaluate --split heldOut --actors uniform heuristic --output runs/candidate-held-references
python -m echelon.field_learning.candidate_experiment evaluate --split heldOut --checkpoint runs/candidate-10k-imitation/imitation.zip --output runs/candidate-held-imitation
python -m echelon.field_learning.candidate_experiment evaluate --split heldOut --checkpoint runs/candidate-10k-imitation/step-10000.zip --output runs/candidate-held-imitation-ppo
python -m echelon.field_learning.candidate_experiment evaluate --split heldOut --checkpoint runs/candidate-100k-shaped/step-100000.zip --output runs/candidate-held-shaped
python -m echelon.field_learning.candidate_experiment evaluate --split heldOut --checkpoint runs/candidate-500k-shaped/step-500000.zip --output runs/candidate-held-500k
npm ci --prefix web/experimental/battlefield
node web/experimental/battlefield/serve.mjs
```

Open `http://127.0.0.1:5184/experimental/battlefield/?arena=v2` for replay playback. In a second terminal, run `node web/scripts/smoke-candidate-showcase.mjs` to verify the viewer loads the recorded candidate match. To recapture the short excerpt with the same camera and timing, set `FFMPEG_EXE` to the encoder path if needed and run `node web/field-arena/capture-gameplay.mjs --candidates`.

Use fresh output directories. Each stage writes a local checkpoint, training measurements and independent development evaluations at the documented milestones. During evaluation the worker verifies each replay without running a neural policy. The online replay contains accepted commands, outcome and digest. It does not contain model code or unsubmitted policy proposals. Live Arena matches still use its handcrafted roster. The local viewer can open verified Field V5 online-format recordings. An eventual local-only inference adapter should load a pinned format, check observation and action protocol compatibility and keep inference external to the match authority.

## Candidate protocol

Start `node web/field-arena/learning-worker.mjs --candidates` for the `field-v5-candidates-v1` JSONL protocol. Use the same `hello`, `reset`, `step` and `replay` operations as Phase 38B. A reset accepts optional boolean `shaping` and an optional reference opponent, `legacy`, `uniform` or `heuristic`. The reference override only selects compiled local policies. Python checkpoints require trusted local files and corresponding feature flags. The protocol does not accept uploaded models, plugins or arbitrary command strings.

- **121 actions.** Index zero lets orders continue. For roster slot `i`, the eight indexes starting at `1 + 8*i` are objective advance, engage, allied support, hold, controlled withdrawal, formation change, assault and cavalry flank. Dead or routed formations and unused slots are masked. Several options are also removed during charges, withdrawal or entrenching, while a formation is changing, when the same point or target is already ordered, or when a candidate's tactical conditions do not apply. The pass action always remains available.
- **580 observation values.** The first 370 follow the Phase 38B ordering. Enemy order-presence and ability-restriction flags are zeroed. The following 210 are seven features per roster slot, own formations first. They encode perspective-normalized facing cosine and sine, terrain under the formation, two relative order coordinates, own cavalry readiness and own attack readiness. Enemy order coordinates and readiness are zeroed. Position, unit type, formation and visible combat state are read from the same battle the player can inspect. Seeds, scores, opponent policy labels and future state are absent from the tensor. The core ablation keeps the dimensions fixed and zeros the appended block.
- **Handcrafted shortlist.** Targets and destination coordinates come from current geometry, formation role, allies, opponents and ability availability. Objective movement uses the existing game pathing. The anchor spreads formations laterally and keeps guns behind the objective. The engage option offers a position inside approximate catalogue range for ranged units and an enemy target for melee. Support uses a trailing position near an allied formation. Hold is offered near the point or within firing distance. Withdrawal uses the real game ability. Formation candidates react to nearby cavalry and combat distance. Assault candidates expose the real cavalry charge and bayonet actions. These rules propose alternatives and suppress redundant actions. They do not issue commands on their own.
- **Selection.** Uniform selection samples the mask, including pass. Heuristic selection uses the explicit scores in [candidates.ts](../../web/src/arena-v2/candidates.ts). PPO selects an index from the same mask and observation, without receiving the heuristic ranking. The imitation variant uses the heuristic index as a training label on 6,000 separate states, with 20% random behavior actions during collection. It drops that supervision at inference. Reinforcement learning then adjusts policy weights using battle outcomes and control.
- **Rewards.** All variants retain the Phase 38B terminal result and the scaled change in objective-control differential. The material variant adds `0.35 * delta(own personnel - opposing personnel) / (120 * army size)`. It uses actual surviving personnel and no score for selecting a particular tactic. Tests confirm that identical commands produce the same digest with shaping enabled and disabled.

The engine still owns every command, formation ID, terrain rule, casualty, objective tick and result. Both seats see the same pre-command tick and receive one command opportunity per cadence. If the candidate mask misses a legality restriction, the authority rejects the order and the episode records that rejection. The V2 viewer and the published game do not execute Python inference.
