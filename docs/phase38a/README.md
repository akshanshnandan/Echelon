# Phase 38A · Competitive AI Arena V2

## Run the Arena

From the repository root with Node 24 and Playwright Chromium installed:

```powershell
npm ci --prefix web
npm ci --prefix web/experimental/battlefield
node web/experimental/battlefield/serve.mjs
```

Open [the local V2 Arena](http://127.0.0.1:5184/experimental/battlefield/?arena=v2). Select two generals, a map, army size and development seed, then generate a match. The server finishes the simulation before sending the verified replay for display. Playback, scrubbing, formation inspection and speed controls use the existing Arena viewer. The browser keeps six recent matches for the current session. Export one to save it and use Replay import to watch it later. The leaderboard uses the committed tournament output, independently of matches generated in the viewer.

[Unedited gameplay clip](arena-v2-gameplay.mp4) · [Verified showcase replay](showcase.json) · [Full benchmark and match history](benchmark.json)

## Architecture audit

| Existing component | V2 Arena use |
| --- | --- |
| Python Command v4 PPO and CEM evaluations | Archived for their original simulator. The ONNX actor described in the model card expects 849 features and emits 271 action logits under its original mask. Field Command V5 formations, movement, commands and tick semantics require a new observation encoder, action space and training or evaluation. |
| V3 Arena, Elo and mirrored evaluation | Reused the paired competition methodology and viewer. The older policies, V3 action-menu protocol and archived scores remain separate. |
| V5 coordinated commander | Used as design reference for roles, objective lanes and order persistence. It can write engine orders directly, so it is outside this tournament's one-command allowance. |
| V5 tactical engine from V2 consolidation | Shared authority for movement, formations, abilities, generated maps, damage, morale and victory. All matches pin stable-v1 movement. |
| Phase 37A multiplayer | Reused OnlineMatch, its side-aware command validator, and its two-seat replay digest. The Arena steps the same engine and never operates a second combat implementation. |
| Replay and visualization | V2 records are wrapped with the agent scenario. Import verifies the human-compatible command stream and then reruns the seeded policies. The browser consumes reproduced snapshots through the existing Arena adapter. |

The [historical evaluation report](../command_final_test_report_v1.md), [ONNX model card](../command_onnx_model_card.md), [V3 Arena protocol](../field-arena/README.md) and [private multiplayer architecture](../phase37a/README.md) describe the original compatibility boundaries.

## Generals and SDK contract

The four revision-1 policies are handcrafted. Balanced holds objective lanes and supports nearby formations. Aggressive pursues local enemies and prioritizes assault and longer cavalry approaches. Defensive holds a line behind the objective and builds earthworks. Maneuver distributes formations across strategic points, prioritizes cavalry flanks and uses marching columns to close distance.

A compatible general declares `field-v5-general-v1`, a pinned build ID and its compatible rules revision. The built-in factory receives a seed and creates one isolated instance per entrant, with private deterministic random state and per-formation command history. Each call receives a detached snapshot at the current tick, its assigned seat, map bounds, objective locations and full unit information. Both observations are created before orders are applied. The interface returns a single multiplayer command or null to pass. The authority validates the formation IDs, enemy target, coordinates and ability eligibility before applying the action. Decision cadence is set per match from 5 to 30 ticks. The published grid uses 10 ticks, or two simulated seconds, for both seats.

A future external controller should run separately, accept transient IDs, retain private state per reset and emit a length-bounded command envelope with a tick. The host should map that controller to its seat, reject stale commands, enforce a deterministic candidate budget and terminate the isolated worker on a wall deadline or memory violation. The built-ins scan a bounded roster once with at most 15 opponents per unit and a constant number of candidates per formation. The local watchdog rejects a run if a completed decision exceeds two seconds. It cannot interrupt an in-process callback. No user code, model upload or public policy execution is exposed in this phase.

## Benchmark

Each unordered pair played three development seeds, both 4v4 and 15v15, on Crossroads, Orchard Vale and generated countryside, with two legs per setup. The return leg swaps entrants, rosters and action application order while preserving each entrant's seed. Countryside uses three-point control. The classic maps use one objective. The aggregate ratings describe this exact mix. Map geometry and engine resolution can still create side effects.

| General | Wins | Draws | Losses | Provisional Elo | Mean decision |
| --- | ---: | ---: | ---: | ---: | ---: |
| Aggressive | 97 | 0 | 11 | 1702 | 0.016 ms |
| Balanced | 54 | 0 | 54 | 1519 | 0.013 ms |
| Defensive | 39 | 0 | 69 | 1414 | 0.013 ms |
| Maneuver | 26 | 0 | 82 | 1365 | 0.014 ms |

Blue won 112 and Red won 104. Elo starts at 1500 and updates once per side-swapped pair with K=24 and the mean of the two leg scores. It depends on pair order. This is a development sample of three seeds and four policies, so it does not establish a general ranking. The authority rejected 113 of 11,992 non-pass proposals. These are failed proposals and produce no command. The headless run took about 24 seconds for 191,663 ticks, roughly 7,989 ticks/s on the development machine. Policy latency excludes observation cloning, rendering, I/O and replay reconstruction; elapsed match throughput includes cloning and core simulation.

To regenerate the benchmark and all 216 detailed replays, verify the selected match, and recreate the uninterrupted 1080p/30 FPS clip:

```powershell
node web/field-arena/run-v2.mjs
node web/field-arena/run-v2.mjs --verify docs/phase38a/showcase.json
node web/field-arena/capture-gameplay.mjs --v2
```

Set `FFMPEG_EXE` if FFmpeg is outside PATH. The capture script first tests browser match creation, standings, replay export/import and scrubbing. The clip is silent, at normal simulation speed, and uses a fixed camera without edits. To run a separate custom tournament, pass `--config path.json` with `seeds`, `sizes`, `maps`, and optional `rosters` containing the two legal entrant rosters. Custom results are saved under `runs/arena-v2-custom`. Keep benchmark artifacts separate when changing cadence, maps, policies or rosters.

An independent rerun reproduced all 216 published match digests. The archived V3 Arena recording and the pre-existing V5 tactical showcase also verified.

Next steps are to freeze a broader evaluation grid, profile the viewer with large replays, introduce an isolated external-policy worker, and evaluate asymmetric rosters and held-out maps. Reserved evaluation seeds are excluded from this runner.
