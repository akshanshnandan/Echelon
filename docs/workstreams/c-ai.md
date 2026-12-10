# Workstream C · Learned generals (Operation Imperial)

Owner: ai-generals. Branch `feat/ws-c-live-ai`. This report covers milestone M-C1:

1. A claims audit.
2. ONNX export of the selected policy.
3. Live inference.
4. The Play-flow opponent.
5. The policy registry.

Every number here comes with the command that reproduces it and the artifact it was read from.

> **M-C2 follow-ups are in [c-ai-mc2.md](c-ai-mc2.md).** They cover:
> - the lazy runtime;
> - the Arena spectator contract;
> - why the 100k general fails with Bulwark and at larger sizes;
> - a bounded mixed-roster training run whose frozen-test result passed its pre-registered rule, now in the
>   registry as `field-candidates-mixed-200k`;
> - the rally commander `coordinated-v2`.

## 1. Claims audit

The full audit is in [c-ai-claims.md](c-ai-claims.md). It contains 278 automated checks and the per-claim table with source, artifact, rerun command, result and status. Rerun it with:

```
py -3 scripts/audit_ai_claims.py --out audit.json          # all checks; --no-local skips Echelon-arena-candidates/runs
```

No published number disagreed with its committed artifact. The discrepancies are about interpretation:

| Id | Finding | Correction applied |
| --- | --- | --- |
| D1 | On fixed Crossroads, held-out seeds 81001 and 81003 produce identical games for every deterministic selector. Counted as distinct games: 100k **62/64** (published 70/72), 500k **53/64** (61/72), imitation+PPO 10k **55/66** (60/72), imitation **44/66** (48/72), heuristic **46/66** (48/72). | Distinct counts added next to the original figures in docs/phase38c/README.md, docs/PROGRESS.md, docs/PARALLEL_DEVELOPMENT.md and docs/phase40b. Dated correction notes added to phase39a/39b. Website strings are routed to imperial-ui (board #180). |
| D2 | The Phase 38B pilot's 64 games contain 56 distinct games, so 0/64 is 0/56. | Note added to docs/phase38b/README.md. |
| D3 | "Reproduced all 126 held-out digests for the selected checkpoint" refers to the imitation+PPO 10k recheck. No full recheck exists for the 100k checkpoint. | Phase 38C README reworded. Section 2 now adds a 32/32 development-digest reproduction for the 100k checkpoint through ONNX. |
| D4 | The claim that a fresh pilot training run reproduced 128 digests has no surviving artifact. The saved-checkpoint recheck does reproduce 128/128. | Note added to docs/phase38b/README.md. |
| D5 | Command v4 latencies are means of per-battle means. Weighted by decisions they are 1.100, 1.205 and 0.233 ms. | Note added to docs/command_final_test_report_v1.md. |
| D6 | CEM seeds 0 and 2 have 960/960 identical battles, so they are effectively 2 distinct CEM policies, not 3. | Note added to the README and the final-test report. |
| D7 | 21.25 is published as 21.3. | Note added to the final-test report (cosmetic). |
| D8 | plan.json SHA differs only because of a CRLF checkout. | None needed. |

I recounted D1 independently from `docs/phase38c/held-out.jsonl`. For shaped-100k against the four handcrafted generals there are 72 rows and 70 wins; deduplicated by replay digest that is 64 games and 62 wins. **New evaluations in this workstream count distinct games by replay digest.**

## 2. ONNX export of the selected checkpoint

```
python -m echelon.field_learning.export_candidate_onnx --checkpoint docs/phase38c/checkpoints/shaped-100k.zip \
  --output web/src/live-ai/models/field-candidates-shaped-100k.onnx --report docs/workstreams/c-ai-onnx-export-shaped-100k.json \
  --fixture web/src/live-ai/fixtures/shaped-100k-parity.json --experiment shaped-100k
```

Report: [c-ai-onnx-export-shaped-100k.json](c-ai-onnx-export-shaped-100k.json).

| Property | Value |
| --- | --- |
| Source checkpoint | `6f3dfed4…ce3b` (matches docs/phase38c/model-manifest.json) |
| ONNX | `06258553…01a4af`, 197,583 bytes |
| Tool versions | onnx 1.23.2, onnxruntime 1.32.0, torch 2.15.0 CPU |
| Parity | 32 development battles (seeds 71001–71002, Crossroads and Orchard), 1,478 decisions, **0** action mismatches against SB3, max \|logit error\| 2.4e-6 |
| Development wins through ONNX | 29/32, the same as published |
| Replay digests | **32/32** identical to `docs/phase38c/development.jsonl` |

The export graph is the policy network's action logits only. The legality mask is applied outside the graph as `argmax(where(mask, logits, -inf))`, exactly as MaskablePPO does in deterministic mode.

## 3. Live inference

### Architecture

```mermaid
flowchart LR
  Game["Game.tsx (preview)"] -->|createBattleSession| PS["PolicySession (extends Session)"]
  PS --> PB["PolicyBattle: tick driver"]
  PB -->|every 10 ticks| PC["PolicyCommander"]
  PC --> OBS["observeCandidates: field-v5-candidates-v1, 580 floats + 121-way mask"]
  PC --> NET["PolicyNetwork: onnxruntime-web wasm, 1 thread"]
  PB -->|load error, model error, 2 s timeout| FB["scripted commandV5 from that tick on"]
  PS -->|replayFor| REC["field-v5-policy-v1 replay"]
```

All of it lives in `web/src/live-ai/`. Simulation, commander, recording and presentation stay separate, and none of the engine files (`field*.ts`, `commander-v5.ts`, `recording.ts`, `session.ts`) change.

| Module | Role |
| --- | --- |
| `observation.ts` | Browser-safe copy of the `field-v5-candidates-v1` encoding. A test checks it value-for-value against the training-time `CandidateMatch.observe` on every decision of four battles (blue/red, 4/8 regiments, classic/multiple/elimination, Crossroads/Orchard). |
| `network.ts` | `createOnnxNetwork`: `import("onnxruntime-web/wasm")` on demand, a single thread, no proxy worker, serialized runs. `maskedArgmax` takes the first maximum, as numpy does. |
| `commander.ts` | `PolicyCommander`: observe → logits → masked argmax → candidate command. Records decisions, passes, commands, illegal selections, engine rejections and per-decision latency (observation + inference + argmax). |
| `battle.ts` | `PolicyBattle`: the single-player `advance()` with the red scripted commander replaced by policy decisions at cadence 10. It never throws. If the model fails to load, errors, or exceeds 2 s, the side switches to `commandV5` from that tick on and records the tick. |
| `session.ts` | `PolicySession`: a drop-in `Session` for Battle.tsx. At a decision tick it holds the simulation clock (at most one tick) until the asynchronous decision resolves. The model load is capped at 20 s. |
| `recording.ts` | `field-v5-policy-v1` replays. The classic `Recording` re-runs the scripted red commander and stores actions without a side, so it cannot describe these battles and is left unchanged. The new format stores every command with its side plus `fallbackFromTick`, so verification needs no model. |
| `browser.ts` | Loader: model asset URL (`import.meta.glob ?url`), fetch, size and SHA-256 check against the registry, then the ORT session with a Vite-emitted wasm URL. Any mismatch rejects and the battle falls back. |
| `play.ts`, `OpponentPicker.tsx` | Play-flow seam: session choice, opponent info, replay download and upload. |
| `evaluate.ts`, `field-arena/eval-live-policy.mjs` | Offline evaluation through the same PolicyBattle/PolicyCommander path with Node + onnxruntime-web. Games are deduplicated by a digest of spec, command log and final frame. |

Determinism: with the same network, `PolicyBattle` reproduces the training-time research match frame-for-frame (test *reproduces the research match exactly*). Replays verify model-free, and tampering is rejected.

## 4. Human vs learned general (Play flow)

This is a local preview only (`?v2preview=1` on localhost or the unified preview), the same gate as the rest of the field-v5 single-player work. Production Play is unchanged.

- **Choosing the opponent.** Pick "Opposing general → Learned General (100k)" in battle setup, or open `field-command.html?v2preview=1&opponent=field-candidates-shaped-100k`. `&quick=1` starts a quick 4v4 directly.
- **What the player sees.** The review panel's *Opponent* entry shows the registry's description verbatim: what it was trained on, its held-out result with distinct counts, that it is untested against humans and out of distribution elsewhere, and that a scripted general takes over if it fails. The after-action report states the opponent and any scripted takeover tick.
- **When the scripted general commands instead.** The tutorial, non-v5 rules, and any army size other than 4 regiments (`supportedSizes`) use the scripted Session. The picker states the reason. The live evaluation (§6) motivated the size limit: the policy won 5/24 games at 8 regiments and 0/24 at 15, where the scripted general wins 12/24 in the same seat.
- **Its army.** Play normally drafts the enemy as Bulwark. The policy lost all 60 Bulwark-vs-Bulwark games, so a learned general fields the preset it was trained with (`army: "Vanguard"`) at the same budget and faction (`opponentSetup` in `play.ts`). The review screen lists that army. Scripted battles are unchanged.
- **Replays.** Download Replay saves `field-v5-policy-v1` for learned battles. Open Replay accepts both formats in preview.
- **Styling.** The picker (`OpponentPicker.tsx`) is unstyled semantics. imperial-ui owns its look; the component contract is posted on the board (#203).

## 5. Policy registry

The registry is [`web/src/live-ai/policy-registry.json`](../../web/src/live-ai/policy-registry.json) (schema 1), typed and validated by `registry.ts` (`registryProblems`). Each entry records:

- id, label and honest description
- encoding (`field-v5-candidates-v1`, 580 → 121, cadence 10)
- checkpoint path and SHA-256
- ONNX path, SHA-256, bytes and export report
- training: algorithm, reward, steps, network seed, seed ranges, map, size, rosters, opponents, plan
- `supportedSizes` and `army` (the preset it fields in Play)
- evaluations: split, seeds, opponent, wins/games, distinct games/wins, artifact, command

The AI picker reads `opponentPolicies`; the Arena can read `policies` and `evaluations`. Tests check that the files exist, both SHA-256s match the committed checkpoint and ONNX, the encoding constants match the runtime, and the counts are possible.

## 6. Results (M-C1)

The policy is `field-candidates-shaped-100k` (ONNX sha256 `06258553…01a4af`, encoding `field-v5-candidates-v1`). Every number below has an artifact in `docs/workstreams/` and a command in the reproduction list. All games are complete battles through the same `PolicyBattle`/`PolicyCommander` code the browser runs. Distinct counts deduplicate by a SHA-256 of spec, command log and final frame. No reserved final-test seed is used anywhere (Command v4 ≥ 200000, field arena 1,000,000–1,999,999).

### Seed pools

| Pool | Seeds | Use |
| --- | --- | --- |
| Phase 38C development | 71001–71002 | Parity check against the published rows (used for checkpoint selection back then) |
| Live grid | 90001–90008 | Fresh. First live evaluation, and it informed the Play restrictions below |
| Play grid | 90101–90108 | Fresh, never opened before the restrictions were fixed. Confirms the Play configuration |

### Parity with the published research rows

The development grid (32 games) through the live ONNX path matches the published Phase 38C rows game by game: 29/32 wins, 32 distinct, **0 mismatches** in tick, winner, reason, control, accepted commands and decisions. Artifact: `c-ai-eval-development.json`, grid digest `5ddc6cf6…76bf`.

### Win rates on fresh seeds

Live grid (`c-ai-eval-live.json`, 536 games, grid digest `c0ee82cc…7fd7f`, 123 s wall):

| Opponent | Configuration | Policy wins | Scripted general in the same seat (baseline) |
| --- | --- | --- | --- |
| Four Arena generals | 4 Vanguard v 4 Vanguard, 10 terrains, both seats | **73/80** (80 distinct) | n/a |
| Play's scripted general | 4 Vanguard mirror | **59/60** | 21/60, 18 draws |
| Play's scripted general | 4 Outriders mirror | 47/60 | 26/60, 8 draws |
| Play's scripted general | 4 Bulwark mirror | **0/60** | 10/60, 40 draws |
| Play's scripted general | 8 Vanguard mirror | 5/24 | 12/24 |
| Play's scripted general | 15 Vanguard mirror | **0/24** | 12/24 |

Against the Arena generals by opponent: balanced 19/20, aggressive 14/20, defensive 20/20, maneuver 20/20. By seat: blue 35/40, red 38/40.

**What changed in Play because of this.** Commanding Bulwark and commanding 8 or 15 regiments are outside training, and the policy fails there. Play therefore:

- offers the learned general for 4-regiment battles only (`supportedSizes: [4]`)
- has it field its trained Vanguard army (`army`) instead of Play's default Bulwark draft

These decisions were made on the 90001–90008 results. So they were then confirmed on a second fresh pool that had not been opened yet.

Play grid (`c-ai-eval-play.json`, 180 games, grid digest `6a3346f1…c9974`). The policy plays red with Vanguard, exactly as Play runs it. The scripted general sits in the human's seat with each preset roster and each doctrine:

| Human-seat roster | Policy wins | Scripted general with the same Vanguard army |
| --- | --- | --- |
| Vanguard | 29/30 | 11/30, 10 draws |
| Bulwark | 25/30 | 17/30 |
| Outriders | 26/30 | 15/30 |
| **Total** | **80/90** (90 distinct) | 43/90, 10 draws |

By the opponent's doctrine: aggressive 29/30, balanced 28/30, defensive 23/30.

> [!IMPORTANT]
> A scripted general stands in for the human. No games against people have been played or measured. The policy greedily picks one of 121 candidate orders every 10 ticks, and how a human might exploit it is unknown.

### Per-decision latency

Latency is measured per decision as observation encoding + ONNX inference + masked argmax.

| Runtime | Decisions | p50 | p95 | max | Artifact |
| --- | --- | --- | --- | --- | --- |
| Node 26, onnxruntime-web 1.31.1 wasm, 1 thread: live grid, vs Arena | 3,975 | 0.32 ms | 1.90 ms | 50.7 ms | `c-ai-eval-live.json` |
| Same, live grid vs scripted (incl. 8/15) | 16,002 | 0.26 ms | 0.76 ms | 163 ms | `c-ai-eval-live.json` |
| Same, Play grid | 4,504 | 0.07 ms | 0.17 ms | 9.7 ms | `c-ai-eval-play.json` |
| Headless Chromium 159, production loader, Vite dev server | 234 | 0.30 ms | 0.70 ms | 18.8 ms | `c-ai-browser-latency.json` |

Browser timer resolution is coarsened to about 0.1 ms. The first decision includes wasm warm-up, which accounts for the max values. Model load in the browser (fetch, SHA-256 check, wasm compile, session) took **2.3 s** on the dev server. The decision budget before the scripted fallback takes over is 2 s per decision and 20 s for the load. The machine was a 22-thread Windows laptop shared with other agents, so the numbers are indicative, not a controlled benchmark.

### Invalid actions and fallbacks

- **Illegal selections: 0** across all 26,193 policy decisions (development + live + Play grids + browser). This is structural: the masked argmax can only pick legal candidates, and candidate 0 (pass) is always legal.
- **Engine-rejected commands: 0** of 17,104 issued commands (`rejected / commands`, all grids). The meaningful invalid-action rate is therefore **0 %**.
- **Scripted fallbacks: 0** in every grid and in the browser run. The fallback path itself is tested (`play.test.ts` *falls back to the scripted general when the model cannot load*; `battle.test.ts` covers model errors and timeouts).

### Bundle impact

Artifact: `c-ai-bundle.json`. This compares `vite build` at 2c50db9 (before onnxruntime-web) with 9a166ed.

> **Measured commits (added in M-C2, after verifier-2's review #287).** The figures below are 9a166ed vs 2c50db9. verifier-2 re-measured the delivered M-C1 commit, b94d43f, against integration b843db1. That gives a field-command initial JS of **+18,507 B raw / +7,071 B gzip**. M-C2 moved the runtime behind a dynamic import and recovered 4,668 B raw / 639 B gzip of it ([c-ai-mc2.md §5](c-ai-mc2.md#5-bundle-measurement)).

| What | Raw | Gzip | When loaded |
| --- | --- | --- | --- |
| Field Command initial JS (`field-command.html` entry + modulepreloads) | +17.7 KB (413.7 → 431.4 KB) | +6.8 KB | Every Play visit (picker, registry, session seam) |
| Home / multiplayer initial JS | +0.3 / +0.4 KB | +0.4 / +0.3 KB | Chunking noise |
| `ort.wasm.bundle.min` (ORT JS glue) | 74 KB | 24 KB | Only when a learned general is chosen |
| `ort-wasm-simd-threaded.wasm` | 14.85 MB | 3.83 MB | Only when a learned general is chosen |
| `field-candidates-shaped-100k.onnx` | 198 KB | 183 KB | Only when a learned general is chosen |
| `browser` loader chunk | 1 KB | 0.6 KB | Only when a learned general is chosen |

Only the plain `ort-wasm-simd-threaded.wasm` variant is emitted. The JSEP/WebGPU, asyncify and JSPI variants are not. The deploy grows by about 15 MB of static files. Lazy loading was checked in the browser: the normal preview quick battle requested **no** model or ORT file, and `&opponent=field-candidates-shaped-100k` requested the model, the ORT module and the wasm (`c-ai-browser-latency.json` → `lazyLoading`). A possible follow-up is to move the 17.7 KB seam behind a dynamic import as well, since it only matters in preview builds today.

### Limitations

- **Training scope.** The policy was trained on 4 Vanguard v 4 Vanguard on fixed Crossroads against the four Arena generals, 100k decisions. It loses with Bulwark and at 8 or 15 regiments, so Play restricts it to where it was evaluated well. Generated terrains and the Outriders/Bulwark opponents are outside training, but the policy held up there in the Play grid.
- **Factions.** Faction specials (preview-only) can change the enemy roster's regiments and stats. They are outside training and not evaluated.
- **Ruleset.** It plays the `field-v5` rules only. ruleset v6 (tactics-network) changes rally rules, so the policy would need re-evaluation, and probably retraining, before it is offered there.
- **Preview only.** It is gated with the rest of the field-v5 single-player preview, and production Play is unchanged.
- **Replays.** Learned battles save `field-v5-policy-v1` replays, which verify without the model. Classic `Recording` files are unchanged.

### Reproduction

All commands run from `web/` unless noted.

```text
node field-arena/eval-live-policy.mjs --grid development --out ../docs/workstreams/c-ai-eval-development.json
node field-arena/eval-live-policy.mjs --grid live --out ../docs/workstreams/c-ai-eval-live.json
node field-arena/eval-live-policy.mjs --grid play --out ../docs/workstreams/c-ai-eval-play.json
node scripts/benchmark-live-policy.mjs --out ../docs/workstreams/c-ai-browser-latency.json   # vite on 5185 + Playwright Chromium
npx vite build --outDir <dir>   # at 2c50db9 and at the reported commit
node scripts/compare-bundles.mjs <baseline dir> <current dir> --out ../docs/workstreams/c-ai-bundle.json
npx vitest run src/live-ai --maxWorkers=2
py -3 -m pytest -q tests/test_field_candidate_onnx.py          # repository root: ONNX export parity
```
