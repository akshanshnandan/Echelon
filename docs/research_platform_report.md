# Echelon Command AI research platform: development report

## Frozen final-test result (2026-12-01)

The [precommitted freeze](command_final_freeze_v1.md) selected all three 50K fixed PPO, three 50K mixed PPO, and three generation-8 CEM runs before opening a new reserved pool. The [final report](command_final_test_report_v1.md) records 8,640 verified 4v4 battles across 20 deployment seeds, both maps and sides, two legal rosters per army, and three scripted opponents. Mean win-plus-half-draw score against balanced was 31.1% fixed PPO, 29.6% mixed PPO, and 17.9% CEM; hierarchical intervals were broad for PPO. [Summary](command_final_summary_v1.json) and [battle rows](command_final_battles_v1.json) preserve all results. The original development studies below were written while this pool was sealed and are retained as historical context. The final pool is now opened and cannot be used for future tuning or checkpoint selection. Public live neural inference remains disabled.

## Phase 19–21 update (development, 2026-11-30)

The original Phase 15–18 results below remain historical. The corrected trainer now assigns simulator scenarios independently of neural network seeds, records actual episode allocations, and rejects incompatible resumes. The [historical seed audit](command_historical_seed_audit_v1.json) identified partial deployment-seed overlap in earlier training; those scores are retained with that limitation. The reserved final-test pool was sealed when this development section was written.

All six sparse-reward action-v1 PPO runs have now reached 100,032 decisions. The [100K report](command_advanced_100k_report_v1.md) documents 600,192 cumulative decisions, 22,171 completed episodes, 9,378 rollout points, complete development evaluations, and regressions from 50K. Fixed training averaged 36.3% against balanced (versus 41.7% at 50K); mixed training averaged 13.4% (versus 22.3%). The corrected runs are development evidence, not a reserved-final result. Longer sparse training motivated the separately versioned [potential reward study](command_reward_shaping_v1.md).

The [controlled potential reward study](command_reward_shaping_report_v1.md) is now complete: three new mixed-opponent seeds reached 50,048 decisions, with 150,144 decisions and 7,270 episodes total. Shaped means were lower than matched sparse means on all six development comparisons; at 50K, balanced was 5.6% versus 22.3%, and aggressive was 35.0% versus 68.4%. These are development observations with broad uncertainty, not a reserved-final causal ranking. Sparse reward v1 remains the default and no shaped checkpoint is available for live play.

The [staged self-play v2 study](command_selfplay_v2_report.md) continued three mixed 50K PPO sources for two stages each: 49,152 added decisions, 1,531 episodes, and 3,840 development battles. The stage-2 mean against balanced scripted opponents was 18.3%, below the sources' 22.3%. Equal-command comparisons against frozen source and independent PPO showed large run-to-run variation. All six stage models are experimental local-only registry entries; none passed a reserved-final or live-inference gate.

The [sustained local HTTP study](command_http_sustained_v1.md) ran twelve mixed game and learned-Arena sessions for 104–126 seconds in a one-CPU, 512 MiB ONNX container. Both trained Command session types returned zero HTTP errors, but the shared peer reached the per-address POST limit six times in each run. Docker port mapping collapsed distinct host loopback addresses, and one first-run transport error remains unexplained. A later [exact-peer trusted-proxy probe](command_http_proxy_trusted_v1.md) completed 854 requests across twelve synthetic clients with zero errors in 111.9 seconds and 60.4–69.1 MiB sampled memory. A [replay-load follow-up](command_http_replay_v1.md) completed 496 requests, including two first-time verified v5 Arena downloads, with zero errors. The real production proxy trust boundary and hosting tier remain unverified; public inference stays off.

The [extended entity-encoder study](command_entity_advanced_25k_report.md) trained three new explicit-scenario, sparse-reward runs to 25,024 decisions each. Paired development scores were lower than MLP at the same budget: 6.0% versus 23.3% against balanced and 19.6% versus 68.6% against aggressive. The published 2,880 battle rows and seed-grouped intervals preserve the negative result. One entity run had anomalous local wall time, and no 50K entity checkpoint or reserved-final result exists.

The development branch now has a [live, server-authoritative Arena](phase21_live_arena.md) for arbitrary pairs of compatible programmed generals and, under local opt-in, three hash-pinned PPO actors. A completed match produces a model-free verified v5 recording. This feature has passed local backend and browser tests but has not been deployed to the public site.

An [experimental size-transfer study](command_size_transfer_v1.md) used 480 real battles on five new simulator seeds, crossing two 50K PPO checkpoints, 4v4 controls versus 8v8 field battles, three scripted opponents, both maps, two rosters, and mirrored sides. The fixed checkpoint scored 50.0% against balanced at 4v4 and 0.0% at 8v8; the mixed checkpoint scored 32.5% and 2.5%. Other matchups also generally declined. The [full battle artifact](command_size_transfer_v1.json) includes paired seed intervals. These models are not enabled for field-sized live play.

Six action-v1 PPO runs reached 50,048 decisions each (300,288 total). Three mixed-opponent action-v2 runs reached 25,024 decisions each (75,072 total). Mean development score against balanced CommandGeneral was 41.7% for fixed-opponent v1 at 50K, 22.3% for mixed-opponent v1 at 50K, and 49.7% for mixed-opponent v2 at 25K. The v2 group commands can issue several formation orders in one choice; this changes its effective order budget. [Full curves, intervals, and methods](command_advanced_50k_report_v1.md) and [versioned rollout data](command_advanced_curves_v1.json) are available. No final ranking follows from these development comparisons.

The [independent CEM v2 study](command_cem_v2_report.md) completed three optimizer seeds, 4,608 training battles, 384 objective evaluations, and 140,507 decisions. Its mean development score against balanced was 23.3% (hierarchical 95% interval 12.9–31.7%). This is a valid outcome-trained evolutionary experiment with limited measured strength. The [CEM artifact](command_cem_v2_development_v1.json) contains weights, hashes, generation summaries, and budget accounting.

Two further development-selected 50K PPO actors were exported as trusted, hash-pinned ONNX files. [Fixed model card](model_card_ppo_fixed_seed1_50k.md) and [mixed model card](model_card_ppo_mixed_seed1_50k.md) document checkpoint provenance and masked inference parity: 785/785 and 645/645 decisions matched PyTorch across 24 full battles per model. Both are local opt-in 4v4 models. The [expanded registry](command_model_registry_v2.json) distinguishes experimental, local, and public availability. The Laboratory reads these artifacts lazily, including full 50K rollout curves; [the browser capture](phase20_experiments_50k.png) shows the rendered view.

Production-style Docker probes with three trusted models completed a mixed six-mode burst of 340 HTTP requests and an eight-session trained-model burst of 496 requests, both with zero errors. A ninth trained session received HTTP 503 at the configured cap. The [capacity note](command_http_capacity_v1.md) includes latency and sampled resource use. These few-second local probes do not validate sustained public concurrency, so public live inference remains disabled. No production hosting settings were changed.

**Scope and status.** This report retains the original Phase 15–18 research methods and results, followed by the ongoing Phase 19–21 update above. Results are measured in the deterministic Command v4 simulator. They are development evidence, **not a reserved final-test comparison**. The existing Classic 63-value observation, 396-action checkpoint format, Expanded mode, and Command v3/v4 replay verification remain separate. Command research adds observation/action v1, version 5 two-agent recordings, and an artifact-driven browser Laboratory.

## System and methods

The Command research environment advances simulation ticks directly. It uses no renderer, HTTP request, browser, or wall-clock delay. A policy receives an 849-value army-relative observation: padded friendly and enemy formation features, presence, terrain, nearby forces, orders, morale, ammunition, objective control, and remaining time. The 271-action space contains a legal no-op and bounded high-level command candidates. A legal mask excludes unavailable commands. The simulator handles movement, combat, and morale after each decision. This architecture keeps neural control at the command level while preserving the game engine.

The main comparisons are **4v4 only**. Candidate agents receive one high-level command opportunity every 30 simulation ticks. Existing scripted CommandGeneral agents receive an opportunity at the same cadence but can issue several orders at once. Scores therefore compare complete agent systems, not isolated learning algorithms under an identical order count. We report decision counts and that limitation with each benchmark.

Historical PPO training did not use the intended simulator seed range starting at 1,000: SB3 reset the environment with network seeds 0 to 2. A local self-play reproduction also showed first-episode deployment-seed overlap with development; the full historical stream remains unlogged; the original development grid uses seeds 0–19, crossed with two maps, two rosters, and both side assignments. A later held-out deployment check uses seeds 100–109 and three opponent personalities. It is now visible development evidence. The reserved final-test pool remains unopened. Model and metric selection must be frozen before creating it. Uncertainty intervals resample deployment seeds; multi-run PPO estimates also resample independent training runs.

```mermaid
flowchart LR
  A[Command v4 deterministic engine] --> B[Gymnasium research environment]
  A --> C[Two-agent Arena runner]
  B --> D[PPO and CEM experiments]
  D --> C
  C --> E[Version 5 authoritative recordings]
  E --> F[Model-free replay verifier]
  E --> G[Browser Arena and Laboratory]
  H[Versioned research JSON and CSV] --> G
```

## Results

| Study | Measured result | Interpretation |
| --- | --- | --- |
| Six baselines, 960 development battles | Masked random 5.6%, weighted random 10.9%, candidate heuristic 13.8%, balanced 50.0%, aggressive 21.9%, defensive 78.8% versus balanced | Strong scripted baseline; candidate and scripted order budgets differ. |
| MaskablePPO A and B | Three 8,192-decision runs each; PPO-A mean 17.7%, PPO-B mean 29.6% versus balanced | Large between-seed variation; budgets are small and no final model is selected. |
| CEM evolutionary policy | Nine learned weights, five generations, 960 training battles, 28,501 decisions, 60 objective evaluations, 127.7 s; development score 26.3% | Genuine outcome-trained optimization; one seed and short search. |
| PPO self-play continuation | 4,096 extra decisions; score versus balanced fell from 38.8% to 28.1% | Negative result despite improvement against its frozen source. |
| Shared entity encoder | 37,456 parameters versus MLP 134,800; mean score 29.2% versus 29.6% across three matched runs | Smaller model did not improve development score at this budget. |
| Held-out deployment check | PPO-B three-run score 35.2% over 720 battles, grouped 95% interval 24.0–44.2%; 60.6% versus aggressive, 13.3% versus defensive | Unseen seeds do not remove major opponent sensitivity. |
| Development tournament | 192 scripted/CEM and 320 mixed battles; PPO-A0 beat PPO-B1 in all 32 direct matches despite PPO-B1's higher separate balanced score | Matchup dependence prevents a universal ranking from this pool. |
| ONNX policy export | 305 KB actor, 935/935 masked decisions matched PyTorch across 24 complete battles; mean local `session.run` 0.054 ms | Opt-in local human versus PPO-B 4v4 adapter and model-free v5 replay verified; public live inference is not enabled. |

The [baseline artifact](command_baselines_dev_v1.json), [PPO rollout and evaluation data](command_ppo_development_v1.json), [CEM checkpoint](command_cem_checkpoint_v1.json), [self-play metadata](command_selfplay_metadata_v1.json), [architecture comparison](command_architecture_dev_v1.json), [held-out battle data](command_generalization_v1.json), [tournament JSON/CSV](command_tournament_mixed_dev_v1.json), and [model registry](command_model_registry_v1.json) are the sources for these figures. The linked study reports explain exact scenarios, intervals, and commands: [baselines](command_baselines.md), [PPO](command_ppo_report.md), [evolution](command_evolution_report.md), [self-play](command_selfplay_report.md), [architecture](command_architecture_report.md), [generalization](command_generalization_report.md), and [tournaments](command_arena_tournament.md).

## Reproduction entry points

Install `requirements.txt` for training and evaluation. The following commands write local runs outside Git:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.baselines --seeds 20 --output runs/baselines_dev.json
.\.venv\Scripts\python.exe -m echelon.command_research.train --output runs/command_ppo_b8k_seed0 --seed 0 --steps 8192 --opponent mixture --checkpoint-steps 2048 --max-minutes 5 --max-memory-mb 4096 --max-disk-mb 40
.\.venv\Scripts\python.exe -m echelon.command_research.evolution --output runs/command_cem_seed0 --seed 0 --generations 5 --population 12 --elite-count 3 --scenario-seeds 2 --max-minutes 5
.\.venv\Scripts\python.exe -m echelon.command_research.tournament --agents balanced aggressive defensive cem --seeds 4 --output runs/tournament_dev.json
```

Repeat PPO training with seeds 1 and 2 and use the report commands for self-play, generalization, and ONNX export. Saved PyTorch checkpoints remain local; the one published [ONNX actor](../models/command-ppo-b-seed1-8k.onnx) has a [model card](command_onnx_model_card.md) and exact source hash. The public web stack in `requirements-web.txt` does not load training packages. There is no public endpoint for training or tournaments.

## Product and limitations

The [AI Arena](phase18_arena.png) plays archived, verified two-agent recordings. The [Leaderboard](phase18_leaderboard.png) displays matchup scores with sample sizes and dataset provenance. [Experiments](phase18_experiments.png) shows real checkpoint curves and architecture results. The [Model Registry](phase18_registry.png) exposes status, limits, and artifact metadata. The [homepage](phase18_landing.png) uses an original Command recording. Shareable Command setup links validate ruleset, map, seed, size, side, budget, roster, and scripted opponent. Finished battles can share a server-verified summary and recording hash; the link is labeled as a local claim, and independent verification requires the recording file.

Several requested release goals remain open: longer independent PPO training, a controlled shaping study if warranted, morale-parameter variation, 8v8/15v15 model support, a frozen reserved final test, public ONNX concurrency checks, arbitrary compatible model pairing in the browser, and expanded gameplay HUD work. Five [original gameplay captures and a silent trailer](gameplay_captures.md) document the current product. No Elo or universal leaderboard is claimed. The artifact-driven Laboratory and archived Arena are deployed; the advanced training and local ONNX work are on a development branch. No new deployment has been performed.
