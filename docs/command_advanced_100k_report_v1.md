# Explicit-scenario PPO at 100K decisions

All six action-v1 sparse-reward MaskablePPO policies completed 100,032 decisions each: 600,192 training decisions and 22,171 completed episodes in total. Training used separate neural initialization and explicit simulator-scenario streams, varied both maps, both army sides, two independent legal rosters, and either fixed balanced or mixed scripted opponents. The corrected ledger preserved every actual episode allocation and completion. Total summed training time was 4,037.2 seconds (67.3 minutes), including earlier 25K/50K stages; the additional 50K-to-100K stages account for about 2,093 seconds. This excludes development evaluation and artifact processing. All six reported zero invalid actions and passed checkpoint reload prediction checks.

The [versioned curve artifact](command_advanced_curves_v1.json) contains all 9,378 recorded 64-decision rollout points, hashes for the 25,024, 50,048, and 100,032 checkpoints, and every development score. The exporter verifies checkpoint bytes and all 20 deployment seeds × two maps × two rosters × two mirrored sides for each checkpoint/opponent. Each score below is based on 160 battles per network seed and scripted opponent. The 95% intervals resample three independent training runs and deployment seeds hierarchically; three runs still give limited uncertainty resolution.

**Throughput correction:** earlier continuation callbacks divided the cumulative checkpoint step count by time spent in the current segment, inflating per-rollout decisions per second after 25K and 50K. The exported artifact now recomputes that field from the recorded segment start and elapsed time (`throughput_method: segment_relative_v2`). Checkpoint hashes, episode outcomes, losses, and development scores did not change. Original local metadata retains the raw callback values for audit.

| Training distribution / decisions | Balanced | Aggressive | Defensive |
| --- | ---: | ---: | ---: |
| Fixed 25K | 14.8% (3.5–26.3) | 37.4% (17.8–49.3) | 9.4% (5.0–13.3) |
| Fixed 50K | 41.7% (26.8–59.6) | 48.2% (31.3–64.4) | 26.6% (12.5–36.4) |
| Fixed 100K | 36.3% (25.2–50.6) | 40.4% (28.8–49.0) | 19.4% (9.4–35.2) |
| Mixed 25K | 23.3% (7.1–35.0) | 68.6% (41.8–84.4) | 11.3% (8.3–14.6) |
| Mixed 50K | 22.3% (7.5–34.0) | 68.4% (41.5–84.2) | 9.6% (7.1–12.1) |
| Mixed 100K | 13.4% (5.2–25.4) | 67.2% (41.0–83.3) | 8.8% (2.5–14.2) |

More sparse-reward training did not consistently improve development outcomes. Fixed seed 1 retained 52.5% versus balanced at 100K after 60.9% at 50K, while fixed seeds 0 and 2 remained below 30%. Mixed seed 2 fell from 33.8% to 6.6% versus balanced, and mixed seed 0 stayed at 6.9%. The aggressive matchup remained relatively favorable for mixed training. These are observed development regressions, not a final algorithm ranking; uncertainty intervals overlap for many comparisons. No reserved final-test scenario was opened and no 100K checkpoint has been promoted to public inference.

The observed plateau and regressions justify the separately versioned [potential-based reward study](command_reward_shaping_v1.md). The original sparse reward, action v1, and all published checkpoints remain unchanged. A 250K continuation is still possible with the same resumable orchestrator, but no measured 100K gain justifies claiming that a larger sparse budget alone will improve performance.

Reproduce and verify:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --output-root runs/command_advanced_v1 --through 100032 --max-total-minutes 65 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.export_curves --run-root runs/command_advanced_v1 --output docs/command_advanced_curves_v1.json
```

Re-running the orchestrator on an intact directory detects completed milestones and development evaluations; it must not duplicate training episodes or overwrite checkpoint hashes. Local ZIP checkpoints and detailed episode logs stay in ignored `runs/` because they are large, Python-dependent training artifacts. The browser receives only the compact versioned curve JSON.
