# Advanced AI Arena: research and release status

This report covers the Phase 19–21 research branch `feat/advanced-ai-arena`. Command v4 combat rules, observation/action v1, historical Classic/Expanded behavior, and replay formats were preserved. The branch has **not** been merged or deployed. Human gameplay and any new ruleset are owned elsewhere. The public neural-inference flag remains off.

## Verified research

The [historical seed audit](command_historical_seed_audit_v1.json) found that earlier Stable-Baselines3 resets overrode the intended training seed and partially overlapped development deployments. Those published results remain historical with contamination clearly labeled. New experiments allocate simulator scenarios independently of neural initialization, log every episode's actual scenario, and use disjoint versioned training, development, and reserved pools. Resumable orchestrators reject incompatible checkpoints and avoid rerunning completed evaluations.

| Study | Measured budget | Development finding |
| --- | --- | --- |
| Sparse PPO, fixed and mixed | Six independent 100,032-decision runs; 600,192 cumulative decisions and 22,171 episodes; 4,037.2 summed training seconds | Additional 50K→100K training did not consistently improve score. [Curves and results](command_advanced_100k_report_v1.md). |
| Outcome-trained CEM | Three seeds, eight generations each; 4,608 training battles, 384 objective evaluations, 140,507 decisions; 290.6 summed optimizer seconds | Mean 23.3% against balanced on development. [Methods](command_cem_v2_report.md). |
| Potential-based reward | Three new mixed 50K runs, 150,144 decisions, 7,270 episodes, 993.0 training seconds | Underperformed matched sparse reward in all six reported development comparisons. [Report](command_reward_shaping_report_v1.md). |
| Staged self-play | Three continuations, 49,152 added decisions, 1,531 episodes, 3,840 development battles | Stage 2 scored 18.3% versus balanced, below source models' 22.3%. [Report](command_selfplay_v2_report.md). |
| Shared entity encoder | Three 25K runs, 75,072 decisions, 2,880 matched development battles | Smaller encoder scored 6.0% versus balanced against MLP's 23.3%; no demonstrated capability gain. [Report](command_entity_advanced_25k_report.md). |
| Size transfer | 480 matched development battles | Two 4v4 PPO actors deteriorated sharply at 8v8; no 8v8 or 15v15 trained support claimed. [Report](command_size_transfer_v1.md). |

Candidate PPO and CEM agents receive one high-level command every 30 ticks. Scripted generals can issue several orders at an opportunity. Existing baseline results are complete-system comparisons; separate equal-command-budget checks use compatible candidate controllers and matched observations. Action v2 can issue more formation orders in one choice and is therefore **not** ranked alongside action v1 as an equal order budget.

## Precommitted reserved final test

The [freeze](command_final_freeze_v1.md) was pushed as `182bc1f` before opening a new 20-seed reserved pool. It pinned all three 50K fixed PPO, three 50K mixed PPO, and three generation-8 CEM checkpoints by SHA-256. Each played 960 mirrored 4v4 battles across both maps, two independent friendly/enemy rosters, and three scripted personalities: **8,640 battles in 670.5 local wall seconds**. All nine first-scenario outcomes reproduced exactly; a completed rerun changed no battle-ledger hashes. The [summary](command_final_summary_v1.json) and [battle rows](command_final_battles_v1.json) are versioned and checked by CI.

| Group | Balanced score, 95% interval | Aggressive | Defensive |
| --- | ---: | ---: | ---: |
| Fixed PPO 50K | 31.1% (17.7–49.8) | 46.6% (31.5–60.9) | 22.1% (7.1–35.8) |
| Mixed PPO 50K | 29.6% (2.0–45.4) | 63.2% (42.1–76.9) | 22.0% (8.2–33.7) |
| CEM generation 8 | 17.9% (14.7–21.1) | 39.2% (25.0–47.8) | 14.5% (9.7–21.3) |

Intervals resample three independent training runs and simulator deployment seeds, retaining each seed's map/roster/side configurations together. The broad PPO intervals do not establish a fixed-versus-mixed winner. All 8,640 battles had zero invalid actions. These scores describe 4v4 Command v4 systems, not a universal leaderboard. **The opened final pool must never be used for further tuning or checkpoint selection.** See the [full final-test report](command_final_test_report_v1.md).

## Product and local deployment

The branch includes a server-authoritative live Arena for compatible programmed and, with explicit local ONNX opt-in, three hash-pinned trained PPO actors. Both armies receive decision opportunities. Completed v5 recordings are verified from commands and authoritative states without model files. The Laboratory loads the compact frozen comparison lazily in Leaderboard, exposes all battle rows only as a direct download, and shows checkpoint-level final provenance in the [44-entry model registry](command_model_registry_v3.json). [Model cards](model_card_ppo_fixed_seed1_50k.md), [local inference instructions](phase21_live_arena.md), and the [frozen-result screenshot](phase21_frozen_final.png) describe availability accurately.

The [original capture set](gameplay_captures.md) now includes a [live local trained duel](phase21_trained_live_arena.webm), [final-result Laboratory walkthrough](phase21_final_laboratory.webm), and [14-second silent trailer](phase21_trained_research_trailer.webm), all from genuine browser footage. Existing archived clips remain labeled as replays.

The production-style local ONNX container uses no PyTorch or Gymnasium. A twelve-session [shared-address probe](command_http_sustained_v1.md) observed six 429s because Docker NAT merged clients. A bounded [exact-peer trusted-proxy probe](command_http_proxy_trusted_v1.md) then completed 854 mixed HTTP requests in 111.9 seconds with zero errors, 60.4–69.1 MiB sampled memory, and a 55.84% sampled peak of one CPU. A [replay follow-up](command_http_replay_v1.md) completed 496 requests in 39.3 seconds, including two first-time verified Arena recordings (largest 73,220 bytes, replay request p95 91.2 ms), with zero errors. Latency outliers reached 8.88 seconds in the longer probe.

Read-only inspection of the existing Render `echelon-browser` service on 2026-12-01 showed **one free-plan instance with a 0.15 CPU limit and approximately 512 MiB memory limit**, automatically deploying `main`; the latest observed live commit was `0019aca`. Sparse idle memory samples were 40.7–44.3 MiB. The local probe had one full CPU available and therefore **does not validate learned inference on the current free CPU tier**. A bounded operator-controlled staging test should have at least one full CPU and 512 MiB, with exact trusted proxy addresses, proxy-only ingress, and sanitized forwarded headers. This is a test configuration recommendation, not a plan change. External client concurrency, production proxy behavior, and worst-case larger recording cost remain unmeasured. Do not enable public neural inference yet.

## Reproduce and verify

Use the pinned dependency files. The exact plans and resource limits for each training family are in the linked study reports. Core commands on Windows PowerShell:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --output-root runs/command_advanced_v1 --through 100032 --max-total-minutes 65 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.evolution_v2 --output runs/command_cem_v2_seed0 --seed 0 --generations 8 --population 16 --elite-count 4 --seed-groups 3 --scenario-seed 73 --max-minutes 30 --max-memory-mb 2048 --max-disk-mb 80
.venv\Scripts\python.exe -m echelon.command_research.final_test --freeze docs/command_final_freeze_v1.json --output-root runs/command_final_v1 --max-minutes 60 --max-memory-mb 4096 --max-disk-mb 160
.venv\Scripts\python.exe -m echelon.command_research.final_export --run-root runs/command_final_v1 --summary-output docs/command_final_summary_v1.json --battles-output docs/command_final_battles_v1.json
.venv\Scripts\python.exe -m pytest -q
cd web; npm test; npm run build; npm run test:e2e
```

Repeat the CEM command with seeds/output directories 1 and 2. Training ZIPs, full episode logs, and unexported ledgers remain ignored local artifacts; the published JSON files include checkpoint hashes and outcome provenance. The final runner requires those trusted local checkpoints and refuses changed hashes. Replay captures are reproducible with the commands in [gameplay captures](gameplay_captures.md).

The [bounded local scripted replay sample](command_arena_replay_cost_v1.md) verified six completed 4v4-15v15 recordings with three concurrent sessions. Two 15v15 first verifications took 0.331-0.337 seconds on an unrestricted host; this is not a production capacity result.

## Validation and remaining gates

The latest research code passed **192 pytest, 87 unittest, 17 frontend unit, 22 standard browser, and two separate opt-in ONNX browser tests**. Both default and ONNX Docker builds, health endpoints, and trusted model imports passed. The six GitHub Actions jobs passed for the final-test, proxy, and replay-load commits; the capture-only commit's jobs were checked separately. The branch has been pushed regularly. No PR was merged and no production configuration was changed.

Remaining work requiring independent evidence: verify the actual public proxy and security boundary, run an external multi-client staging test on a suitable CPU tier, measure worst-case replay verification and session contention, and have the operator explicitly enable public learned inference. The observed 8v8 regression does not justify a 15v15 learned-policy claim. A new reserved pool and new precommit freeze are required for any future tuned policy comparison.
