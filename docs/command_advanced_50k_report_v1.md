# Explicit-scenario PPO: 50K continuation and action v2 pilot

All six action v1 policies completed 50,048 decisions (300,288 cumulative training decisions; 11,518 completed training episodes). The separate action v2 study completed three mixed-opponent policies at 25,024 decisions each (75,072 decisions; 3,960 episodes). The v2 run stopped after all training but before its third development evaluation when the orchestrator reached its 45-minute cap; an idempotent continuation completed that evaluation. No reserved final-test scenarios were opened.

The compact browser artifact `command_advanced_curves_v1.json` contains every recorded 64-decision rollout for the six v1 runs, all 25K and 50K checkpoint hashes, and development comparisons. `command_action_v2_curves_v1.json` contains the same for the three v2 runs. The exporter checks checkpoint bytes, evaluation provenance, action version, and all eight unique map/roster/side configurations per deployment seed before publishing. Local ZIP checkpoints and detailed episode ledgers remain ignored under `runs/`.

## Development scores

Each checkpoint faced 20 development deployment seeds × two maps × two rosters × two mirrored sides = 160 battles per scripted opponent. Scores are wins plus half draws, divided by battles. The intervals below resample independent training runs and deployment seeds hierarchically (2,000 draws); three training seeds limit precision.

| Policy / decisions | Balanced | Aggressive | Defensive |
| --- | ---: | ---: | ---: |
| V1 fixed, 25K | 14.8% (3.5–26.3) | 37.4% (17.8–49.3) | 9.4% (5.0–13.3) |
| V1 fixed, 50K | 41.7% (26.8–59.6) | 48.2% (31.3–64.4) | 26.6% (12.5–36.4) |
| V1 mixed, 25K | 23.3% (7.1–35.0) | 68.6% (41.8–84.4) | 11.3% (8.3–14.6) |
| V1 mixed, 50K | 22.3% (7.5–34.0) | 68.4% (41.5–84.2) | 9.6% (7.1–12.1) |
| V2 mixed, 25K | 49.7% (28.8–71.9) | 55.6% (45.4–71.9) | 39.0% (11.3–62.1) |

Fixed-opponent v1 training improved on average between 25K and 50K; mixed-opponent v1 training did not show a comparable gain and was especially weak against the defensive general. Individual seeds behaved differently, including regressions. V2's larger candidate set and group commands may be beneficial against balanced and defensive opponents, but its group action can order several formations at once, so it has a different **formation-order budget** from v1. These observations do not establish algorithmic superiority or generalization beyond 4v4. No model has been selected or evaluated on the reserved pool.

The six v1 runs used 1,944 seconds (32.4 minutes) of cumulative measured training time; v2 used 428 seconds (7.1 minutes). This excludes evaluation, startup, and artifact handling. Some v1 continuation and v2 training overlapped, so their wall times should not be used as a controlled throughput comparison. All checkpoints reported zero invalid actions. The new Laboratory plot reads the full rollout artifact only when the Experiments view opens; `phase20_experiments_50k.png` is an authentic browser capture.

## Reproduce

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --output-root runs/command_advanced_v1 --through 50048 --max-total-minutes 65 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 80 --eval-seeds 20 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.export_curves --run-root runs/command_advanced_v1 --output docs/command_advanced_curves_v1.json
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --plan docs/command_action_v2_experiments_v1.json --output-root runs/command_action_v2_v1 --through 25024 --max-total-minutes 45 --max-stage-minutes 12 --max-memory-mb 2048 --max-disk-mb 80 --eval-seeds 20 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.export_curves --run-root runs/command_action_v2_v1 --output docs/command_action_v2_curves_v1.json
```

The orchestrators resume completed work and refuse a changed plan or scenario manifest. The v2 comparison uses the same network seeds, scenario selection seed, architecture, and development cases as the v1 mixed 25K study. Its training episode counts differ because policies terminate battles at different rates. The next stage should quantify group-order usage, test paired scenario differences, and run longer or shaped-reward training before freezing candidates.
