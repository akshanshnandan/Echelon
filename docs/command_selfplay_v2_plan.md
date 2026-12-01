# Staged, explicit-scenario self-play v2

This is a new Command v4 / observation v1 / action v1 / sparse-reward experiment. The [historical self-play report](command_selfplay_report.md) remains unchanged. Three distinct 50,048-decision mixed-opponent PPO checkpoints (network seeds 0, 1, 2) each continue for two 8,192-decision stages. The independent comparator is the fixed-opponent PPO seed-1 50K checkpoint. Every source hash is pinned in the [versioned plan](command_selfplay_v2_experiments.json).

For each stage, the opponent category is selected deterministically from an independent opponent seed: 50% scripted (balanced, aggressive, defensive), 30% bounded frozen history (the source and previous completed stages), and 20% independent PPO. Stage history is capped at three checkpoints. The deployment map, legal rosters, army side, simulator seed, and actual opponent identifier are recorded in an append-only stage ledger. Self-play simulator seeds start at index 30,000 of training-v2 (seed 130,000), with stage 2 starting at index 40,000. The source checkpoints used fewer than 3,000 allocations each, so this avoids reusing their training seeds. Development and reserved-final pools remain separate. A runtime stop saves a hash-pinned checkpoint and rollout progress; resume skips any interrupted allocation. The 64-decision two-stage smoke and forced-stop resume tests passed.

Development evaluation after each stage uses 20 deployment reset seeds, both maps, two rosters, mirrored sides, and each of three scripted personalities (160 battles per personality). Equal-command-budget head-to-head checks use 10 matched reset seeds, both maps, two rosters, mirrored sides, and simultaneous one-candidate decisions against the frozen source and independently trained PPO. Scores and seed-grouped uncertainty come from actual simulated outcomes. These are development results; no reserved-final scenario is used for selection or tuning.

Run or resume the complete pinned sequence:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.selfplay_v2_orchestrate --plan docs/command_selfplay_v2_experiments.json --output-root runs/command_selfplay_v2_fresh --max-total-minutes 45 --max-run-minutes 12 --max-stage-minutes 6 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --headtohead-seeds 10 --torch-threads 1
```

The three runs completed 49,152 added decisions. The orchestrator verifies existing hashes and evaluation seed lists and does not repeat completed work. An idempotent rerun left all 36 episode/evaluation file hashes unchanged. The [measured report](command_selfplay_v2_report.md) includes the negative development result. Training ZIP checkpoints and complete episode logs remain ignored local artifacts. Public live inference and the reserved final pool remain disabled until a later freeze and resource gate.

An initial local `runs/command_selfplay_v2` attempt was stopped after stage 1 because it reused the source checkpoint's early training seed range. Those ignored artifacts remain an aborted pilot and are excluded from the study. The `v2_fresh` output root uses the dedicated offset above.
