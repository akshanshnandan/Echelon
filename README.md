# Echelon

**Command an army, watch autonomous generals compete, and inspect their actual training data.** The public browser build offers Command, Classic, and Expanded play, archived AI Arena battles, and an artifact-driven Laboratory. Live trained-agent inference is currently a **local opt-in** feature; it is disabled on the public site.

![Measured 100K-decision Command PPO training curves in the Laboratory](docs/phase20_experiments_100k.png)

The [frozen Command v4 final test](docs/command_final_test_report_v1.md) compared nine hash-pinned 4v4 checkpoints in 8,640 reserved battles after the selection freeze was committed. Against balanced scripted play, fixed PPO scored 31.1% (95% interval 17.7–49.8), mixed PPO 29.6% (2.0–45.4), and evolved CEM 17.9% (14.7–21.2). Three training seeds per group show substantial variation. [Full results and methods](docs/command_final_summary_v1.json) are public research artifacts; live neural inference remains a local opt-in feature.

The ongoing [advanced AI research report](docs/research_platform_report.md) also covers six corrected 100K-decision PPO runs, a three-seed evolutionary experiment, action-v2 research, historical seed contamination, three hash-pinned local ONNX actors, and [bounded Docker HTTP probes](docs/command_http_proxy_trusted_v1.md). The [100K report](docs/command_advanced_100k_report_v1.md) documents regressions as well as gains. Those earlier studies are development results.

The [Phase 19–21 release report](docs/advanced_ai_arena_release_report.md) collects verified results, exact reproduction commands, local resource measurements, model availability, and remaining public-hosting gates.

The development branch also has a [live AI Arena](docs/phase21_live_arena.md): two programmed generals can compete through the browser, with a verified recording at the end. Three experimental learned agents are available for local opt-in 4v4 matches when ONNX Runtime is enabled. This new live experience has not been deployed.

A controlled [three-seed potential reward study](docs/command_reward_shaping_report_v1.md) completed 150,144 additional training decisions. Its shaped policies scored below the matched sparse-reward means on all six 25K/50K development comparisons; the original reward remains the default.

A new [three-seed staged self-play study](docs/command_selfplay_v2_report.md) added 49,152 decisions and evaluated 3,840 matched development battles. After continuation, mean score against the balanced scripted general was 18.3%, below the 22.3% source score. The Laboratory shows its actual curves and uncertainty; these checkpoints remain local, experimental, and unavailable for public live play.

A [sustained local HTTP probe](docs/command_http_sustained_v1.md) ran twelve mixed sessions for up to 126 seconds in a constrained ONNX container. Trained Command sessions completed without HTTP errors, while shared-peer POST limits produced six 429s; this does not justify public live inference yet.

A [matched 25K entity-encoder study](docs/command_entity_advanced_25k_report.md) found the smaller shared encoder underperformed the MLP across three training seeds: 6.0% versus 23.3% against balanced scripted generals, and 19.6% versus 68.6% against aggressive. All outcomes, curves, and paired uncertainty are published; the entity checkpoints remain experimental and local.

An [experimental 8v8 transfer check](docs/command_size_transfer_v1.md) evaluated two 4v4-trained PPO checkpoints in 480 matched battles. Their scores fell sharply against balanced and defensive opponents, so the learned actors remain restricted to 4v4. The [battle-level data](docs/command_size_transfer_v1.json) and paired intervals are available; no reserved-final scenarios were used.

Echelon is a Python research project and browser-playable tactical strategy game in which human and AI generals command simplified Napoleonic armies. A deterministic 8×8 battle engine supports rule-based commanders and a Gymnasium environment for masked reinforcement learning. The project includes reproducible evaluations, Classic and Expanded human gameplay, and verified battle replays.

![Echelon battle replay viewer](docs/phase7_result.png)

## What works today

- **Battle simulation:** Blue and Red each command infantry, cavalry, and artillery. The engine enforces legal movement, range, damage, morale, routing, alternating turns, and a documented 30-round tiebreak.
- **Baselines:** `RandomGeneral` and `HeuristicGeneral` use the same legal-order interface as the learning agent.
- **RL environment:** Gymnasium observations contain 63 numeric values; the stable 396-action encoding has a legal-action mask for `sb3-contrib` MaskablePPO. The engine remains independent of Gymnasium.
- **Research workflow:** Seeded mirrored deployments, separate training/development/final-test pools, checkpoint continuation, per-deployment evaluation, and verified JSON battle recording/replay.
- **Visual replay:** A pygame-ce viewer shows formations, health, morale, movement, attacks, event logs, outcomes, and tactical counts. It reads saved records and does not simulate combat.
- **Human vs AI:** A separate Pygame game lets you command Blue or Red against RandomGeneral, HeuristicGeneral, or a compatible saved MaskablePPO checkpoint. Only engine-legal destinations and targets are highlighted.
- **Expanded army builder:** Draft one to four formations under gold and manpower limits, face a seeded AI doctrine, and save versioned battles that open in the replay viewer. Classic remains available unchanged.
- **Browser edition:** React and TypeScript render a responsive battlefield and army builder. FastAPI calls the existing Python battle controllers, serves the built site and API from one origin, and holds bounded, expiring game sessions.
- **Command Mode:** The recommended browser mode now offers 4v4, 8v8, or 15v15 battles, resource-limited independent army drafts, programmed real-time opponents, morale withdrawal and limited rallying, and deterministic version 4 replays. Existing version 3 recordings still play and verify. See the [Phase 14 guide](docs/phase14_command_expansion.md).
- **Command AI research:** A separate deterministic Gymnasium environment offers versioned army-relative observations and masked high-level commands for 4v4. Six baseline generals were compared in 960 matched development battles. Six short MaskablePPO runs across two training configurations and three seeds each were evaluated on both maps and sides; results vary substantially by seed. See the [benchmark](docs/command_baselines.md), [PPO report](docs/command_ppo_report.md), and [research plan](docs/research_platform_plan.md). These local checkpoints are not public live-play models.
- **Research integrity correction:** The original Command PPO trainer's intended training reset seed was overridden by SB3. A [reconstructed seed audit](docs/command_historical_seed_audit_v1.json) found first-episode deployment-seed overlap with the development pool, though no identical full battle configuration was found. Published scores remain historical observations and are not a strictly seed-disjoint model ranking.
- **Evolutionary general:** A nine-weight candidate policy was optimized by CEM using 960 real simulated training battles, then scored 26.3% against balanced CommandGeneral in 160 development battles. The numeric checkpoint and [experiment report](docs/command_evolution_report.md) are published; this is one short run, not a final algorithm ranking.
- **Self-play experiment:** A bounded PPO continuation sampled scripted, frozen, and independently trained opponents. It scored 28.1% against balanced on the development pool, down from its 38.8% starting checkpoint. The [report](docs/command_selfplay_report.md) documents the regression and the matched head-to-head results.
- **Architecture comparison:** A shared formation encoder reduced parameter count from 134,800 to 37,456, but its 29.2% mean development score did not improve on the MLP's 29.6% across three matched short runs. See the [controlled comparison](docs/command_architecture_report.md).
- **Held-out generalization:** Three PPO-B runs scored 35.2% across 720 battles on unseen deployment seeds, both maps and rosters, and three scripted personalities. Performance ranged from 60.6% against aggressive to 13.3% against defensive. See the [full report and battle data](docs/command_generalization_report.md); this is development evidence, not reserved final testing.
- **Lightweight policy artifact:** A 305 KB [ONNX actor](models/command-ppo-b-seed1-8k.onnx) for one experimental PPO-B run reproduced 935/935 masked decisions across 24 complete battles. The [model card](docs/command_onnx_model_card.md) documents the input contract, hashes, latency, memory measurement, and limits. Local human versus PPO-B play is opt-in with `ECHELON_ENABLE_COMMAND_ONNX=1` and `requirements-onnx-runtime.txt`, limited to standard Command 4v4; the public site still serves archived trained-policy replays only.
- **AI Arena and Laboratory:** Independently controlled agents can play matched Command v4 battles with model-free verified v5 recordings. A reproducible [round robin](docs/command_arena_tournament.md) exports battle-level JSON/CSV. The browser Lab shows archived AI duels, a matchup matrix, actual checkpoint curves, and model cards from versioned data. [Arena screenshot](docs/phase18_arena.png) · [experiment screenshot](docs/phase18_experiments.png). Live trained-model inference is not enabled.
- **Shareable Command challenges and results:** A legal setup link recreates the initial scenario. Finished sessions can share a locally labeled outcome, verified on the server against its recording, with a recording SHA-256 for independent checking when the file is shared separately. Imported fields and budgets are validated; these links are not global leaderboard submissions.
- **Field command interface:** Original vector formations and terrain, drag selection, camera pan and zoom, a recorded Command battle on the landing page, and browser playback of version 3 recordings. See the [Phase 12 visual guide](docs/phase12_visual.md).
- **Homepage:** An authentic Command recording introduces the battle, with direct paths to Play, archived AI Arena battles, and experiment data. [Current landing screenshot](docs/phase18_landing.png).
- **Public beta preparation:** Optional consent-based PostHog events, account-free rating feedback, request limits, and session-expiration recovery. See the [Phase 13 guide](docs/phase13_public_beta.md).

The [research platform report](docs/research_platform_report.md) gathers the Command AI methods, measured comparisons, reproduction commands, and remaining limits in one place.

[Original gameplay clips](docs/gameplay_captures.md) include a live 15v15 Command battle, verified archived replays, and a [new silent trailer](docs/phase21_trained_research_trailer.webm) of two trusted 50K PPO generals competing through local ONNX inference alongside the frozen-result Laboratory. Public neural inference remains disabled.

The [20-second silent trailer](docs/phase18_original_trailer.webm) uses only those captured clips.

**Stack:** Python 3.14 (tested on Windows), Gymnasium, NumPy, Stable-Baselines3, sb3-contrib, PyTorch, and pygame-ce. Versions are pinned in [requirements.txt](requirements.txt). The battle engine and text simulator use only the Python standard library.

## Windows setup

From PowerShell in the project directory:

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -q
```

If Python 3.14 is already the `py` default, `py -m venv .venv` also works. Using `.\.venv\Scripts\python.exe` avoids PowerShell activation policy issues.

## Play in a browser locally

The lightweight web install excludes the ML and Pygame packages. Build once, then run the API and site from the same origin:

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
cd web
npm ci
npm run build
cd ..
.\.venv\Scripts\python.exe -m uvicorn echelon.web_api:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000** and choose a Command battle size, map, and army. Click or tap formations or use the bottom selection bar to issue orders. Classic and Expanded remain available. The public web build does not include a PPO checkpoint. See the [Phase 14 Command guide](docs/phase14_command_expansion.md) and [browser edition guide](docs/phase10_web.md). The public deployment includes the artifact-driven Laboratory and archived AI Arena; the optional ONNX models remain local-only.

Command also has [keyboard shortcuts and five local control groups](docs/command_keyboard_controls.md): Shift+1–5 saves selected formations, 1–5 recalls them, Space pauses, and M/A/D chooses an order mode.

![Command tactical HUD and saved control group](docs/phase18_command_hud.png)

The Replays page opens Classic, Expanded, and Command recordings. Command playback reads recorded checkpoints and events; it does not run combat. The landing page previews an original recorded Command battle. The public build retains the Phase 13 consent and session protections.

![Echelon browser landing page](docs/phase10_landing.png)

![Expanded web army builder](docs/phase10_draft.png)

![Classic browser battlefield](docs/phase10_classic_battle.png)

## Simulate a battle

```powershell
.\.venv\Scripts\python.exe -m echelon --seed 42 --first Red
.\.venv\Scripts\python.exe -m echelon --battles 100 --seed 42
.\.venv\Scripts\python.exe -m echelon.benchmark --battles 500 --seed 42
```

The first command prints the board and every order. The benchmark pairs side and first-turn assignments across random and heuristic matchups. [Battle rules](docs/design.md) and [benchmark notes](docs/evaluation.md) explain the mechanics and tiebreak.

## Open the replay viewer immediately

The repository includes a small, verified [sample battle](examples/sample_battle.json). **No model checkpoint or training run is needed** to view it:

```powershell
.\.venv\Scripts\python.exe -m echelon.viewer --file examples/sample_battle.json
```

Press **Space** to play/pause, **Left/Right** to step, **Home** to restart, **Up/Down** to change speed, and **L** for recorded legal-order details. To compare four generals after reproducing their checkpoints:

```powershell
.\.venv\Scripts\python.exe -m echelon.export_comparison --output runs/phase7_comparison.json
.\.venv\Scripts\python.exe -m echelon.viewer --file runs/phase7_comparison.json
```

Press **1–4** to switch among untrained, Phase 5, selected Phase 6, and HeuristicGeneral. The [Phase 7 guide](docs/phase7.md) documents the file picker, controls, screenshots, and older Phase 6 recording format.

## Play Human vs AI

The default game needs no trained model:

```powershell
.\.venv\Scripts\python.exe -m echelon.play
.\.venv\Scripts\python.exe -m echelon.play --human Red --opponent heuristic --first Blue --deployment random --seed 42
```

To face the locally saved selected Phase 6 MaskablePPO checkpoint:

```powershell
.\.venv\Scripts\python.exe -m echelon.play --human Red --opponent ppo --checkpoint runs/phase6_mixed_50000/checkpoints/model_76624_steps.zip --first Blue --deployment random --seed 54
```

Click a friendly unit, choose an order with **1–4** or the buttons, and click a highlighted square or enemy. **M** opens the in-game setup screen to change army, opponent, deployment, first move, seed, or PPO file. **R** restarts the same seed, **N** starts the next seed, and **S** saves a completed replay under `runs/human_games/`. A missing checkpoint is an error; no other general is substituted. See the [Phase 8 guide](docs/phase8.md) for controls and validation.

![Live Human vs AI board with legal advance squares](docs/phase8_live.png)

## Draft an Expanded army

```powershell
.\.venv\Scripts\python.exe -m echelon.army_builder
.\.venv\Scripts\python.exe -m echelon.expanded_tournament --battles-per-pair 100 --seed 9000 --output runs/phase9_tournament.json
```

Choose **Classic** or **Expanded** in the builder. Expanded lets you recruit duplicate infantry, cavalry, or artillery under a **13,000 gold / 50 manpower / four formation** cap, choose your side and first move, and preview a Balanced, Cavalry, Artillery, or Infantry AI doctrine. Click **Start Battle** and use the same mouse controls as Phase 8. Press **M** to return to the builder after a battle. Classic PPO checkpoints work **only in Classic**, because their fixed observation and action encoding do not represent custom rosters. See the [Phase 9 guide](docs/phase9.md) for example builds, results, replay commands, and balance limitations.

![Expanded army builder](docs/phase9_builder.png)

![Expanded battle with duplicate cavalry formations](docs/phase9_battle.png)

## Train and evaluate

The first experiment trains against `RandomGeneral` with sparse terminal rewards (+1 win, −1 loss, 0 draw). Actions are masked during training and inference.

```powershell
.\.venv\Scripts\python.exe -m echelon.train --total-timesteps 25000 --seed 42 --output-dir runs/first_25000 --opponent random --deployment random
.\.venv\Scripts\python.exe -m echelon.evaluate --models runs/first_25000/untrained.zip runs/first_25000/train_final.zip --deployment-seeds 100 --split dev --seed 2027 --deployment random --output runs/development_evaluation.json
```

The Phase 6 continuation loaded the Phase 5 checkpoint and trained with a seeded 30% random / 70% heuristic opponent mix:

```powershell
.\.venv\Scripts\python.exe -m echelon.train --continue-from runs/first_25000/train_final.zip --total-timesteps 50000 --seed 606 --output-dir runs/phase6_mixed_50000 --random-fraction 0.30 --deployment random
```

Training files under `runs/` are intentionally excluded from Git. The original Phase 5 run requested 25,000 and completed **26,624** timesteps; the Phase 6 continuation completed **51,200 additional** timesteps. The selected checkpoint was `model_76624_steps.zip`, saved after 50,000 additional steps. See [training instructions](docs/training.md) and [Phase 6 analysis](docs/phase6_analysis.md) for the full settings, seed method, and reproduction commands. Checkpoints could later be attached to a versioned **GitHub Release** with their hashes and run metadata; they are not part of this source repository.

## Measured results

Score is `(wins + 0.5 × draws) / battles`. Rows use different scenario pools and should be compared **within** each pool.

| Evaluation | Policy | vs RandomGeneral | vs HeuristicGeneral |
| --- | --- | ---: | ---: |
| Phase 5 held-out, 25 deployments × 4 assignments | Untrained | 14.0% | 5.5% |
| Phase 5 held-out, same scenarios | Phase 5 trained | 95.0% | 38.0% |
| Phase 6 development, 100 deployments × 4 | Phase 5 trained | 93.6% | 31.5% |
| Phase 6 development, same scenarios | Selected continuation | 96.0% | 41.1% |
| Phase 7 frozen final test, 100 new deployments × 4 | Phase 5 trained | 91.0% | 36.1% |
| Phase 7 frozen final test, same scenarios | Selected continuation | 97.4% | 40.9% |

The selected policy improved its final-test score against RandomGeneral by **6.4 percentage points**. Against HeuristicGeneral the observed gain was **4.8 points**, but the paired 95% deployment-group interval was **−2.0 to +11.4 points**. **Improvement against HeuristicGeneral is not yet statistically conclusive**, and the policy still scores below 50% against it. The [frozen selection](docs/phase7_selection.json) and [archived final-test report](docs/phase7_final_test.json) preserve the choice and per-deployment results. The final-test pool is not used for further checkpoint selection.

## Project layout and roadmap

```mermaid
flowchart LR
  A[Command v4 engine] --> B[Command research environment]
  A --> C[Two-agent Arena runner]
  B --> D[Masked PPO training]
  B --> E[CEM outcome search]
  D --> C
  E --> C
  C --> F[Version 5 authoritative recording]
  F --> G[Lightweight replay verifier]
  F --> H[Browser spectator]
  I[Versioned research artifacts] --> J[AI Laboratory]
  C --> I
```

Classic and Expanded keep their separate engines, checkpoint contracts, and replay paths. The public browser reads archived research artifacts and verified recordings; training dependencies remain outside `requirements-web.txt`.

| Path | Responsibility |
| --- | --- |
| `echelon/model.py`, `engine.py`, `deployment.py` | Battle data, deterministic rules, seeded mirrored setup |
| `echelon/generals.py`, `simulation.py`, `benchmark.py` | Baseline commanders and text simulation |
| `echelon/env.py`, `train.py`, `evaluate.py` | Gymnasium wrapper, masked PPO, paired evaluation |
| `echelon/recording.py`, `replay_data.py`, `viewer.py` | Battle recording, validation, and visual playback |
| `echelon/encoding.py`, `ppo_general.py`, `live_game.py`, `play.py` | Shared RL encoding, trained opponent adapter, live controller, and Human vs AI screen |
| `echelon/drafting.py`, `doctrines.py`, `expanded*.py`, `army_builder.py` | Expanded roster rules, doctrine drafts, battles, tournaments, replay verification, and builder UI |
| `echelon/web_api.py`, `web/` | Lightweight FastAPI sessions and React/TypeScript browser interface |
| `echelon/command_engine.py`, `command_general.py`, `command_game.py`, `command_recording.py` | Separate Command simulation, heuristic AI, server clock, and version 3 replay verifier |
| `web/src/CommandBattlefield.tsx`, `CommandReplayView.tsx`, `commandReplay.ts`, `phase12.css` | Shared field artwork, checkpoint playback, validation, and visual design |
| `Dockerfile`, `render.yaml`, `.github/workflows/web.yml` | Single-service build, Render example, and automated web checks |
| `echelon/export_comparison.py`, `final_test.py` | Matched replays and frozen final comparison |
| `tests/`, `docs/`, `examples/` | Regression tests, research reports, sample replay |

Possible future research and gameplay work includes terrain, additional unit types, learned drafting, self-play, and comparisons with other AI algorithms. These features are not implemented yet.
