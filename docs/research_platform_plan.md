# Echelon research platform plan

## Baseline and boundaries

Phase 14 is merged into `origin/main` at `587d468`. Command v4 is the research ruleset; the Classic environment and 396-action checkpoints, Expanded mode, and Command v3/v4 recordings remain separate and compatible. Research advances `CommandBattle.step()` directly. No browser, HTTP, wall clock, or renderer belongs in training. The viewer consumes authoritative recordings.

## Milestone gates

1. **Phase 15 foundation:** repair AI drafting for custom resources; add a versioned, deterministic 4v4 Command environment with bounded legal candidates, relative observations, tests, and documented contracts. Run the full Python suite and web checks before a commit.
2. **Phase 15 baseline and PPO:** matched, mirrored training/development scenarios, six baseline agents, throughput measurement, then bounded MaskablePPO smoke and seeded runs. Record hardware, versions, losses, rewards, timing, and checkpoints. Only claim scales actually trained and evaluated.
3. **Phase 16 algorithms:** shared agent contract; outcome-trained evolutionary weights and resumable checkpoints; frozen-policy self-play; controlled entity-encoder comparison if compute supports it. Keep the reserved final pool unopened until model and metric selection is frozen.
4. **Phase 17 Arena:** deterministic two-agent runner and independent replay format; tournament exports and model registry; verify any lightweight inference against PyTorch before live enablement. Public endpoints must have bounded work and validated inputs.
5. **Phase 18 product:** artifact-driven Arena, leaderboard, experiments, and registry; tactical HUD and landing refinements; validated share links; authentic screenshots and captures. Preserve privacy and API limits.

Each gate requires relevant regression tests, a reviewed diff/status, a meaningful commit, and a push. Final integration requires backend, frontend, browser, and Docker CI, plus a PR. Research claims require actual artifacts; incomplete experiments stay labeled incomplete.

## Scientific design

- Scenarios have versioned, disjoint training, development, and reserved final-test seeds. Match both side assignments and both maps. Group uncertainty by deployment seed and expose independent training-run variation.
- The first model gets sparse terminal rewards. Reward shaping is a controlled later experiment only if baseline evidence warrants it.
- Candidate actions represent one high-level command per decision. Formation movement, combat, and objective control remain deterministic engine behavior. Scripted opponents receive the same decision cadence in comparisons unless a distinct budget is explicitly labeled.
- Training limits are explicit for steps, wall time, memory, and artifact size. Runs under `runs/` are local and excluded from Git. Model distribution requires a separate artifact plan and hashes.

## Current status

| Area | Status | Notes |
| --- | --- | --- |
| Repository audit | Complete | Phase 14 merged; v4 simulation and v3/v4 replay paths inspected. |
| Draft fallback | Complete | Legal pair initialization with tight-resource regression tests. |
| Command research environment | Complete foundation | Versioned v1 contract, fixed ticks, masks, both sides/maps, deterministic tests. No trained model yet. |
| Baseline benchmark | Complete development diagnostic | 960 4v4 battles, six policies, 20 matched seeds, two maps/rosters/sides; see `command_baselines.md`. |
| PPO smoke and development experiment | Complete small study | Six 8,192-decision runs, A/B with three seeds each, checkpoint comparisons, 1,920 development evaluations; see `command_ppo_report.md`. Longer training and final testing remain pending. |
| Evolution | Complete first development run | Five-generation CEM search, outcome fitness, resumable JSON, 160 matched development battles; see `command_evolution_report.md`. More seeds and final testing remain pending. |
| Self-play | Complete first bounded development run | Two-stage PPO continuation with scripted, frozen, and independent opponents. Balanced score regressed; see `command_selfplay_report.md`. More seeds and automatic stage resume remain pending. |
| Neural architecture | Complete small controlled comparison | Shared entity encoder versus MLP, three matched seeds at 8,192 decisions each. No score gain; see `command_architecture_report.md`. Larger-army claims remain untested. |
| Generalization | Complete first held-out check | Three PPO-B runs, 720 battles on unseen deployment seeds and three scripted personalities; 35.2% overall with large opponent differences. See `command_generalization_report.md`. Morale and larger sizes pending. |
| Two-agent runner and tournament | Complete development foundation | v5 independent replay verification, 192 scripted/CEM and 320 mixed tournament battles, JSON/CSV exports; see `command_arena_tournament.md`. |
| Browser Arena and Lab | Partial | Two archived AI duels and four artifact-driven Lab views. Public live inference, free model pairing, and product-wide redesign remain pending. |
| Shareable Command challenges and results | Complete first version | Version 1 links validate Command v4, map, seed, side, size, legal roster, and scripted opponent. Finished sessions can share a server-verified outcome and recording hash; links are labeled local claims, not global leaderboard entries. |
| Lightweight inference | Opt-in local live match | PPO-B seed 1 actor exported to a 305 KB ONNX model; 935/935 masked decisions matched PyTorch across 24 complete 4v4 battles. A fixed-hash ONNX Runtime adapter now plays human-versus-trained-policy 4v4 with model-free v5 recordings when `ECHELON_ENABLE_COMMAND_ONNX=1`; default deployment remains off. Public concurrency/resource verification remains pending; see `command_onnx_model_card.md`. |
| Lightweight encoding boundary | Complete refactor | Observation v1, masks, and action decoding are shared by Gymnasium research and an importable NumPy-only module. Frozen observation hashes matched before and after extraction; a clean optional ONNX runtime install imported no Gymnasium or PyTorch. |
| Landing page | Refined | The original Command replay is the main visual. Play, AI Arena, and experiment routes are direct; inaccurate counters and a decorative fake grid were removed. See `phase18_landing.png`. |
| Consolidated technical report | Complete development edition | `research_platform_report.md` gathers verified measurements, methods, reproducibility entry points, and incomplete work; no reserved final-test result is claimed. |
| Gameplay captures | Five original browser clips and trailer | Live 15v15 Command, trained PPO replay, two AI agents, routing, and research views; a 20-second silent original-footage montage was assembled with a local video binary. See `gameplay_captures.md`. |
| Gameplay HUD | Keyboard and group pass complete | Five per-battle selection groups, pause/order/camera keys, compact group strip, and mobile layout checks; see `command_keyboard_controls.md`. Further full-viewport polish remains open. |

## Decisions and blockers

- Keep `command_engine_v4.py` unchanged for historical v4 replay verification. A drafting-only correction changes newly generated AI rosters under tight custom limits; it cannot retroactively reconstruct a previously recorded fallback roster if one was successfully created under those limits. Existing recordings store both rosters explicitly and therefore remain verifiable.
- No reserved final-test pool has been opened for this release.
- Development scenario seeds 0–19 are fixed in `command_baselines_dev_v1.json`. Phase 19 found historical PPO deployment-seed overlap with development; new training must use explicit disjoint simulator seed manifests. A reserved final pool will be generated only after checkpoint, metric, and configuration selection is frozen.
- PPO development data is archived in `command_ppo_development_v1.json`; its six checkpoints remain local under ignored `runs/`. Registry entries are experimental and unavailable for public inference.
- Version 5 recordings add independent agent control while preserving v3/v4 replay handling. The browser observes archived v5 battles only; no unbounded public simulation endpoint was added.
- Arena/Lab validation: 82 legacy unittest cases, 37 focused pytest cases, 11 frontend tests, 16 browser E2E scenarios, and a production frontend build passed locally. Docker Desktop's Linux daemon was unavailable locally; the GitHub Actions container job is the pending Docker gate. Two original WebM captures and four Lab screenshots were produced from the running browser.
- The Arena/Lab GitHub Actions run completed successfully, including its container job. The architecture comparison then passed 82 legacy unittest cases, 38 focused pytest cases, 11 frontend tests, the production build, and the updated Lab browser scenario locally.
- Two initial entity-encoder training attempts hit anomalous local runtime-limit readings. Clean reruns for those seeds completed uninterrupted and are the only ones used in the archived comparison; the interrupted attempts remain local and are disclosed in `command_architecture_report.md`.
- Challenge-link validation passed 120 pytest cases, 82 unittest cases, 13 frontend tests, 18 browser E2E cases, and the production frontend build. The full pytest run initially exposed legacy test imports that pytest misidentified as tests; those imports were aliased and all 120 cases then passed.
- Held-out seeds 100–109 were evaluated only after fixing the three PPO-B final checkpoints, matchup grid, and scoring rule. This pool is now development evidence, not a reserved final-test set. The latter remains unopened.
- The ONNX policy exports logits only and requires the version 1 legal mask at inference. A standalone ONNX Runtime process used about 58 MB RSS after loading, with about 6 MB attributable to the model session after import; no web service resource claim follows from this measurement.
- A finished Command result is replay-verified once and cached in its bounded session before a summary link is generated. Recipients can recreate its initial challenge; independent outcome verification requires the separately downloaded recording, whose SHA-256 appears in the result. Imported result links have bounded, strict validation and carry no global leaderboard authority.
- The ONNX export milestone's first GitHub research job failed because Windows-style backslashes in the artifact path were interpreted literally on Linux. The exporter now writes portable slash-separated paths; the local artifact hash and tests were rechecked. The result-sharing milestone passed 127 pytest cases, 82 unittest cases, 14 frontend tests, the production build, and all 18 browser cases locally.
- The local live PPO adapter shares one CPU ONNX session, checks the committed model SHA-256, and records both armies' accepted commands in v5. It is restricted to standard 4v4 Command v4 and disabled without an explicit environment flag. The research and lightweight inference CI jobs test the feature; the production Docker image remains heuristic-only. The model was trained for a short budget, so live availability is experimental and does not imply competitive strength.
- An additional active-trained-session cap defaults to eight. A local direct-process capacity probe reached 64.39 MB RSS after 6,400 ticks across eight games, from 21.93 MB before model loading; HTTP concurrency and public-host memory remain unmeasured. The flag remains disabled by default.
- Foundation validation: 82 unittest cases, 24 focused pytest cases, 10 frontend tests, and production frontend build passed locally. Browser E2E and Docker build remain release gates.
