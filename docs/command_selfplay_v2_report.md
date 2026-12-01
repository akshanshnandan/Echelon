# Command self-play v2: staged continuation

This is a **development experiment**, not a final-test ranking or a live-play release. The [versioned plan](command_selfplay_v2_experiments.json) pinned three independent 50,048-decision mixed-opponent PPO source checkpoints and one fixed-opponent independent comparator. Each source continued through two 8,192-decision stages on Command v4, observation/action v1, and sparse reward. Each training episode recorded its actual simulator seed, map, roster, side, and opponent in an append-only local ledger. Training seed indices 30,000 and 40,000 are distinct from the source runs and from development/final pools. The reserved final pool stayed sealed.

The curriculum selected scripted personalities for 50% of episodes, frozen source/history policies for 30%, and the independent PPO for 20%. The historical pool was bounded to three checkpoints. Development evaluation after each stage used 20 deployment seeds with both maps, two rosters, mirrored sides, and three scripted personalities. Candidate head-to-head evaluation used 10 matched deployment seeds and simultaneous one-command decisions for both armies. The [curves and grouped comparisons](command_selfplay_v2_curves_v1.json) include all rollout metrics; [battle rows](command_selfplay_v2_battles_v1.json) contain all 3,840 verified outcomes and scenario assignments.

| Opponent | Source 50K | Self-play stage 1 | Self-play stage 2 |
| --- | ---: | ---: | ---: |
| Balanced scripted | 22.3% | 14.4% | 18.3% |
| Aggressive scripted | 68.4% | 43.3% | 52.4% |
| Defensive scripted | 9.6% | 7.5% | 7.5% |
| Frozen source PPO, equal commands | — | 66.7% | 66.7% |
| Independent fixed PPO, equal commands | — | 12.5% | 25.8% |

Scores are average win/draw scores across three network seeds. Stage 2 balanced scores by run were 6.9%, 14.4%, and 33.8%; the 95% hierarchical bootstrap interval was 6.9–32.7%. Stage 2 independent-PPO scores were 0%, 65%, and 12.5%; interval 0–63.8%. These broad intervals and the source-relative regression do not support a claim of general improvement. Seed 1 illustrates specialization: it scored 100% against its frozen source at both stages, while its balanced-scripted score fell from 26.3% at source to 2.5% at stage 1 and recovered only to 14.4% at stage 2. Seed 2 largely retained its source performance. Scripted generals can issue multiple commands per interval; candidate matches equalize that budget. These are separate comparisons.

The six continuation stages added **49,152 decisions** and completed **1,531 training episodes** in **322.9 summed training seconds**. All recorded training invalid-action counts were zero. Peak observed per-process memory was 366.3 MiB. The stage checkpoints passed reload prediction checks. The two-stage exporter verified checkpoint hashes, per-battle scores, mirrored scenario counts, and equal candidate decision opportunities. An idempotent orchestrator rerun left all 36 episode/evaluation file hashes unchanged. The local checkpoints remain ignored and are not distributed; all six registry entries are experimental and unavailable for public live inference.

An earlier local pilot under `runs/command_selfplay_v2` stopped after stage 1 because its scenario index overlapped the source checkpoint's early training stream. Those pilot artifacts were excluded; this report uses only `runs/command_selfplay_v2_fresh`. The source experiment's previously published scores and hashes were preserved. A separate correction to the older curve exporter now reports resumed-stage throughput relative to the start of each stage; it does not change decisions, scores, or checkpoints.

## Reproduce and inspect

```powershell
.venv\Scripts\python.exe -m echelon.command_research.selfplay_v2_orchestrate --plan docs/command_selfplay_v2_experiments.json --output-root runs/command_selfplay_v2_fresh --max-total-minutes 45 --max-run-minutes 12 --max-stage-minutes 6 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --headtohead-seeds 10 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.selfplay_v2_export --run-root runs/command_selfplay_v2_fresh --summary-output docs/command_selfplay_v2_curves_v1.json --battles-output docs/command_selfplay_v2_battles_v1.json
```

Further self-play work should increase the curriculum and development sample sizes before freezing any candidate. No checkpoint from this study has been selected for final testing, larger battles, ONNX export, or public play.
