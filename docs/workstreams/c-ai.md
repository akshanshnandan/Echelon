# Workstream C · Learned generals (Operation Imperial)

Owner: ai-generals. Branch `feat/ws-c-live-ai`. This report covers milestone M-C1:

1. A claims audit.
2. ONNX export of the selected policy.
3. Live inference.
4. The Play-flow opponent.
5. The policy registry.

Every number here comes with the command that reproduces it and the artifact it was read from.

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
