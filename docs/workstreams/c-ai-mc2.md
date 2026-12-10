# Workstream C · M-C2: learned general follow-ups

Branch `feat/ws-c-live-ai`. This continues [c-ai.md](c-ai.md), which covers M-C1. Every number here has a
command and an artifact.

## 1. Live runtime behind a dynamic import

**Before:** `session.ts` statically imported the commander, the observation encoder, the candidate menu and the
Arena general, and `registry.ts` imported the observation module. All of this landed in the initial Field
Command JS (+17.7 KB raw / +6.8 KB gzip, c-ai.md §6).

**Now:**
- `session.ts` loads the network and `./runtime` together with `Promise.all([loadNetwork(), import("./runtime")])`.
- `runtime.ts` holds `createPolicyCommander`, which imports `PolicyCommander` and `candidateContext`.
- `registryProblems` moved to `registry-check.ts`, which only tests import.
- `split.test.ts` walks the static import graph from `gameplay/Game.tsx`. It fails if `runtime`, `commander`,
  `observation`, `network`, `browser`, `registry-check`, `arena-v2/candidate-menu` or `onnxruntime-web` become
  statically reachable, and it checks that `play.ts` and `session.ts` still are.

Bundle delta: see §5. The behaviour is unchanged, because the play, battle and observation tests pass unmodified.

## 2. Learned general in the AI Arena (spectator contract)

The Arena page (`web/experimental/battlefield/`, `?arena=v2`) now lists the registry's learned generals as
picks for either side.

| Piece | Where | Loaded |
| --- | --- | --- |
| Menu data and request validation | `web/src/live-ai/arena-menu.ts` | static (light: registry JSON only) |
| Match runner | `web/src/live-ai/arena.ts` | dynamic import, only when a learned general plays |
| Browser-safe command decoder | `web/src/live-ai/online-command.ts` | with the runner |

**Constraints.** These are evaluated conditions only; anything else is rejected with a reason:
- exactly one learned side, facing a handcrafted general;
- 4 regiments, the Vanguard mirror, Crossroads or Orchard;
- Arena practice seeds 1000–1999.

**How a match runs:**
1. It plays in the browser under the same rules as `OnlineMatch` (FieldV5 begun, 4000-command cap).
2. Both seats decide on the same frame, and the policy's command lands first. This is the research-match order.
3. It returns a `field-v5-online-v1` recording, which the existing `POST /arena-local/verify` re-simulates
   without the model.
4. If the model cannot load, the match fails visibly. The Arena never substitutes a scripted general.

`arena.test.ts` checks:
- the recording passes `verifyOnline`;
- winner, ticks and command count are identical to `evaluate.playGame`;
- the decoder equals `OnlineMatch.decode` on match commands and on malformed inputs.

The DOM contract for imperial-ui was posted on the board. See §6.

**Browser smoke.** Artifact [c-ai-arena-smoke.json](c-ai-arena-smoke.json). Command, from `web/`, with the
Arena server running (`$env:ECHELON_ARENA_PORT=5185; node experimental/battlefield/serve.mjs`):
`node field-arena/smoke-arena-learned.mjs --out ../docs/workstreams/c-ai-arena-smoke.json`.
- Headless Chromium picked "Learned General (100k) · preview" for blue against the balanced general: 4
  regiments, Crossroads, Arena seed 1000.
- The match ran in 2.1 s. The server verified the recording ("Verified battle replay · 73ecfd628081"), and
  the history lists "Verified Field V5 replay". There were no page errors.
- **Lazy loading holds.** No onnxruntime or `.onnx` request on page load. The model, the ORT module and the
  wasm binary were requested only after the pick. The dev server shows the model and wasm requested twice (a
  preload plus a fetch), so production caching is worth checking.
- The smoke ran at f9ebc2e. Afterwards the registry description's fallback sentence was made accurate for
  both surfaces: in Play the scripted general takes over, and in the Arena the match stops.

## 3. Why it loses with Bulwark and at 8 or 15 regiments

### Evidence

**1. Static weights.** Artifact `c-ai-weights-mc2.json`. Command, from the repo root:
`python scripts/inspect_policy_weights.py`.

The network is SB3's default MLP: 580 → 64 → 64 → 121 for the policy head.

| Weights | Regiments 1–4 (slots 0–3) | Regiments 5–15 (slots 4–14) |
| --- | --- | --- |
| Action-head column norm (mean) | **0.247** | **0.0072** |
| First-layer input norm, own unit block | 1.71–1.83 | 1.57–1.67 |

The slot 4–14 head columns stay at the orthogonal-init scale (gain 0.01). Training only ever used 4
regiments, so candidates 33–120 were always masked. A masked logit receives no gradient, and a zero input
feature gives its first-layer weights no gradient. Those weights are untrained initialisation.

**2. Decision diagnosis.** Artifact `c-ai-diagnosis-mc2.json`. Command, from `web/`:
`node field-arena/diagnose-live-policy.mjs --out ../docs/workstreams/c-ai-diagnosis-mc2.json`.

- Seed 90001 on Crossroads and the plains archetype, both seats, against Play's scripted general on the
  balanced doctrine.
- This seed is already opened. The run is analysis only, not a reported result, and it selects nothing.
- It records every decision without changing it.

| Configuration | Games won | Decisions | Pass rate | Orders to regiments 5+ | Mean max logit: pass / slots 0–3 / slots 4+ |
| --- | --- | --- | --- | --- | --- |
| 4 Vanguard (trained) | 4/4 | 152 | 19 % | n/a | −0.79 / 3.83 / 0.02 |
| 4 Bulwark | 0/4 | 320 | **78 %** | n/a | −0.83 / 3.86 / 0.01 |
| 8 Vanguard | 0/4 | 406 | 47 % | 65 (chosen in 65 of 207 decisions where one was legal) | −0.74 / 3.78 / 0.02 |
| 15 Vanguard | 0/4 | 428 | 2 % | **308 of 418 orders** | −0.78 / 3.81 / 0.01 |

### Diagnosis

**Larger armies: a training-distribution problem, not an encoding limit.**
- `field-v5-candidates-v1` already has 15 unit slots and 8 candidates per slot, so 15 regiments fit.
- The weights that would read and command regiments 5–15 were never trained.
- Their logits sit near 0.01. That is above the pass logit (about −0.8) but below every attractive candidate
  for regiments 1–4. So whenever regiments 1–4 have nothing attractive, an arbitrary order for a regiment 5+
  wins on noise-level differences.
- At 15 regiments this happens on most decisions (308 of 418 orders). The army is then mostly commanded at
  random: for example, 107 of the orders go to the slot-7 field gun.
- The untrained input weights also add unstructured activations to the hidden layer once slots 5–15 hold
  real units.
- Every 8 and 15 game ended with the enemy securing Crossroads, or on time.

**Bulwark: slot-specific habits learned on one roster.**
- At 4 regiments, Vanguard drafts line, pike, archer and heavy cavalry (budget 460). Bulwark drafts pike,
  line, elite and field artillery.
- The head is per slot. With only one roster in training, the network learned "slot 3 = heavy cavalry" and
  the like, and never had to use the unit-kind feature.
- With Bulwark it passes on 78 % of decisions and never orders the field gun (0 of 320 decisions).
- All four games stop after 18 orders, and the enemy secures Crossroads at tick 796.
- The policy still wins *against* Bulwark (25/30 in the Play grid) because it commands its own trained
  roster. The failure is about the army it commands, not the army it faces.

**Not the cause:**
- Illegal or rejected commands: 0.
- Latency: under 1 ms p95.
- Terrain: with Vanguard here it won both plains games, and generated maps were fine in the Play grid.

## 4. Proposed bounded training plan (local, free compute)

**Goal.** One controlled comparison that tests whether the diagnosis is right. The question: does the same
added training budget on a mixed roster and size distribution fix Bulwark and 8 regiments, without losing
the 4-Vanguard strength?

**Compatibility.**
- Same encoding (`field-v5-candidates-v1`), the same 121-candidate menu, the same reward (`--shaping`, the
  100k recipe) and the same PPO hyperparameters (`docs/phase38c/plan.json`).
- New code goes in a new script. `candidate_experiment.py` and its plan stay untouched.
- The 100k checkpoint and its registry entry stay as they are. Any new policy gets a new registry id.

**Arms.** Both resume from `shaped-100k.zip`, with the same +100k decisions and the same seeds.

| Arm | Training scenario per episode |
| --- | --- |
| **A, control** | 4 Vanguard v 4 Vanguard, Crossroads. This is the original distribution. |
| **B, mixed** | Own roster sampled from {Vanguard, Bulwark, Outriders}; opponent roster sampled likewise; size sampled from {4: 50 %, 8: 50 %}; Crossroads; the same four Arena generals. |

Size 15 is left out of this round. It roughly triples per-decision simulation cost, and if size 8 does not
improve, size 15 will not either.

**Seed policy.** These ranges are unused anywhere in the repo (checked with git grep).

| Pool | Seeds | Use |
| --- | --- | --- |
| Training | 140000–149999 | Both arms, the same RNG seed |
| Development | 150001–150004 | Monitoring and the single checkpoint choice; Crossroads and Orchard |
| Frozen test | 150101–150108 | Opened once, after both arms' final checkpoints are frozen and committed by hash |

- Reserved pools are never touched: ≥200000, and 1M–2M.
- The opened M-C1 pools (90001–90008 and 90101–90108) are not used for selection.

**Budget.**
- Training: 100k decisions took about 510 s for the original run (`docs/phase38c/training-curves.json`).
  Size-8 episodes cost more, so allow about 15 min per arm.
- Evaluation: the development grid per arm plus one frozen-test pass, about 15 min.
- Total: **≤ 60 min**, at below-normal priority, single-threaded torch, inside one `[heavy-start]` slot.

**Frozen test grid.**
- Seeds 150101–150108 × {Crossroads, Orchard, one generated archetype per seed} × both seats.
- Opponents: the 4 Arena generals, at 4 Vanguard, 4 Bulwark and 8 Vanguard.
- Report wins, distinct wins and invalid actions for A, B and the unchanged 100k checkpoint.

**Decision rule, frozen now.** B becomes a new registry entry if all three hold:
1. B beats A on frozen-test wins with 4 Bulwark;
2. B beats A on frozen-test wins with 8 Vanguard;
3. B loses no more than 10 % of A's 4-Vanguard wins.

Otherwise both are reported and nothing ships. Size 15 and architecture changes are the next step either way.

**Architecture follow-up, not in this round.** A slot-shared, permutation-equivariant head would generalise
across army sizes by construction: one per-unit network scores every slot's 8 candidates. It reads the same
encoding, so it is a new model on the old encoding, not a new encoding.

### Results (run 2026-12-09/10)

**What ran.** `echelon/field_learning/mixed_experiment.py`, with the seeds, PPO settings and grid above
(tests: `tests/test_mixed_experiment.py`). Summary: [c-ai-mc2-experiment.json](c-ai-mc2-experiment.json).

```
python -m echelon.field_learning.mixed_experiment train --arm control --output runs/mc2-control
python -m echelon.field_learning.mixed_experiment train --arm mixed --output runs/mc2-mixed
python -m echelon.field_learning.mixed_experiment development --checkpoint runs/mc2-<arm>/final.zip --output runs/mc2-<arm>/dev
python -m echelon.field_learning.mixed_experiment test --freeze docs/workstreams/c-ai-mc2-freeze.json --output runs/mc2-test
```

**Deviations from the plan, all disclosed:**
- Priority. After a host suspend, below-normal processes got no CPU at all, so both arms ran at
  Normal priority with single-threaded torch (coordinator approved this in #350). This affects only wall time.
- Restart. The first mixed run spanned the suspend and stalled. It was killed and deleted, then rerun
  from scratch with the same seeds. Only the clean rerun is reported. The control run finished before the suspend.
- Checkpoint choice. Each arm's final checkpoint was used. The development grid chose nothing.

**Training.** Each arm added +100,000 decisions to `shaped-100k.zip`.
- Control: 347 s, 1,974 episodes (1,697 wins).
- Mixed: 990 s, 1,337 episodes (597 wins). Size-8 and Bulwark episodes are slower and harder.
- Final checkpoints and training logs: [c-ai-mc2-checkpoints/](c-ai-mc2-checkpoints/).

**Freeze.** [c-ai-mc2-freeze.json](c-ai-mc2-freeze.json) pins the three checkpoint hashes:
- shaped-100k `6f3dfed4…`;
- control `ab0297a5…`;
- mixed `0295cbf1…`.

It was committed and pushed (9e88dba) before the test command first ran. The test command refuses to run
unless every checkpoint matches its pinned hash.

**Development grid (monitoring only).** Seeds 150001–150004, wins out of 48 per cell:

| Arm | 4 Vanguard | 4 Bulwark | 8 Vanguard |
| --- | --- | --- | --- |
| control | 23 | 0 | 2 |
| mixed | 42 | 19 | 32 |

**Frozen test.** Seeds 150101–150108, opened once:
- Grid: 10 terrains × 4 Arena generals × 2 seats = 80 games per cell.
- Every game is distinct and none was drawn.
- [c-ai-mc2-results/test.json](c-ai-mc2-results/test.json) holds every game with its digest.

| Model | 4 Vanguard | 4 Bulwark | 8 Vanguard | All |
| --- | --- | --- | --- | --- |
| shaped-100k (unchanged) | 68/80 | 14/80 | 35/80 | 117/240 |
| A, control (+100k Vanguard only) | 31/80 | 0/80 | 1/80 | 32/240 |
| **B, mixed (+100k mixed)** | **74/80** | **46/80** | **47/80** | **167/240** |

**Decision rule: passes.**
- 46 > 0 with 4 Bulwark.
- 47 > 1 with 8 Vanguard.
- 74 ≥ 0.9 × 31 with 4 Vanguard.

B also beats the unchanged 100k general in every cell. B's wins by opponent, across all three cells:
balanced 49/60, aggressive 35/60, defensive 29/60, maneuver 54/60.

**Caveats:**
- **n = 1 per arm.** One training seed per arm, so this result does not separate the effect of the mixed
  distribution from run-to-run PPO variance.
- **The control arm degraded, even on its own distribution.** It fell from 68 to 31 with 4 Vanguard, and
  from 8/8 to 4/8 on Crossroads. Its training outcomes look strong (86 % wins), which points to overfitting
  to the narrow distribution or late PPO instability. The cause is **not established**, and this run cannot
  tell those apart.
- So the rule's comparison against A is weaker than intended. B's comparison against the unchanged 100k
  general is the more informative one.
- Invalid actions. The Python harness applies the legal-action mask, so the policy cannot pick an illegal
  candidate. Rejected commands are measured on the live ONNX path instead (below).
- Size 15 and mixed sizes in Play remain untested. Until a live evaluation supports more, the registry still
  offers the new policy for 4 regiments with the Vanguard army.

**Shipped.** B is registered as `field-candidates-mixed-200k`, labelled "Learned General (mixed 200k) ·
preview" ([policy-registry.json](../../web/src/live-ai/policy-registry.json)). It has a new id, and the 100k
entry is unchanged.
- ONNX export with parity: [c-ai-onnx-export-mixed-200k.json](c-ai-onnx-export-mixed-200k.json). It covers
  32 development battles and 1,695 decisions, with 0 action mismatches against SB3 and a maximum logit
  error of 2.4e-6. Command:
  `python -m echelon.field_learning.export_candidate_onnx --checkpoint docs/workstreams/c-ai-mc2-checkpoints/mc2-mixed-final.zip --output web/src/live-ai/models/field-candidates-mixed-200k.onnx --report docs/workstreams/c-ai-onnx-export-mixed-200k.json`.
- Lower on Phase 38C development (opened earlier, reporting only). It won 26/32 on that grid (seeds
  71001–71002, Crossroads and Orchard), against 29/32 for the 100k general.

### Live evaluation of `field-candidates-mixed-200k` (browser inference path)

The live pools were already opened (90001–90008 and 90101–90108; reporting only, never selection). The
games are the same as the 100k entry's, so the two compare game for game. The scripted baselines are
identical across both runs, which serves as a sanity check.
- Command: `cd web; node field-arena/eval-live-policy.mjs --policy field-candidates-mixed-200k --grid live|play --out ...`.
- Artifacts: [c-ai-eval-live-mixed.json](c-ai-eval-live-mixed.json) and
  [c-ai-eval-play-mixed.json](c-ai-eval-play-mixed.json). Each artifact checks the registry hash before playing.

| Opponent and configuration | mixed-200k | 100k | Scripted general in the same seat |
| --- | --- | --- | --- |
| Arena generals, 4 Vanguard | 74/80 | 73/80 | n/a |
| Scripted, 4 Vanguard | **48/60** | 59/60 | 21 wins, 18 draws |
| Scripted, 4 Outriders | **41/60** | 47/60 | 26 wins, 8 draws |
| Scripted, 4 Bulwark | **19/60** | 0/60 | 10 wins, 40 draws |
| Scripted, 8 Vanguard | **8/24** | 5/24 | 12/24 |
| Scripted, 15 Vanguard | **0/24** | 0/24 | 12/24 |
| Play configuration (policy fields Vanguard) | **81/90** | 80/90 | 43 wins, 10 draws |

**How to read it:**
- **Losses.** Against Play's scripted general, mixed-200k is **worse** than the 100k general with 4 Vanguard
  (48 vs 59) and with 4 Outriders (41 vs 47). At 8 and 15 regiments it still loses to the scripted general,
  which wins 12/24 in the same seat.
- **Gains.** Bulwark rises from 0/60 to 19/60, and size 8 from 5/24 to 8/24. Both are far smaller gains than on
  the frozen test against the Arena generals.
- So the mixed training improved play against the opponents it trained against, the four Arena generals.
  Against Play's coordinated scripted general, an opponent it never trained against, it traded Vanguard
  strength for partial Bulwark competence.
- **Play configuration.** In the configuration Play actually uses, the two policies are effectively tied
  (81 vs 80 of 90). By opposing roster: against Vanguard 25/30 (100k 29), against Bulwark 26/30 (25),
  against Outriders 30/30 (26).
- **Registry.** The registry keeps `supportedSizes: [4]` and the Vanguard army. The 8- and 15-regiment results
  do not justify offering more.

**Runtime health:**
- 0 rejected commands, 0 illegal selections and 0 fallbacks, across 4,048 Arena decisions, 16,618
  live-grid scripted decisions and 5,084 Play-grid decisions.
- Per-decision latency (onnxruntime-web wasm, 1 thread):

| Games | p50 | p95 |
| --- | --- | --- |
| Arena | 0.53 ms | 7.1 ms |
| Scripted | 0.32 ms | 1.6 ms |
| Play | 0.36 ms | 2.1 ms |

- Both runs overlapped battlefield-3d's browser benchmark job on the same host. These latencies are therefore
  upper-bound measurements. They do not compare with M-C1's quiet-host figures, and they say nothing about
  the 100k model.

## 5. Bundle measurement

**Method.** Both builds use `npx vite build --mode unified-preview`. That mode is a superset of the default build and adds the Arena entry. They come from the same tree.
- Baseline: `web/src/live-ai` and `web/experimental/battlefield/main.js` checked out at b94d43f (M-C1). Nothing else under `web/` changed between b94d43f and b13f0c4 (`git diff --stat b94d43f b13f0c4 -- web`).
- Current: b13f0c4.
- Report: [c-ai-bundle-mc2.json](c-ai-bundle-mc2.json), from
  `cd web; node scripts/compare-bundles.mjs <mc1 dist> <mc2 dist> --out ../docs/workstreams/c-ai-bundle-mc2.json`.
  The script now also measures nested HTML entries (the Arena) and lists each entry's chunks.
- "Initial JS" means the entry `<script>` plus every `<link rel="modulepreload">`.

| Entry (initial JS) | M-C1 raw / gzip | M-C2 raw / gzip | Delta raw / gzip |
| --- | --- | --- | --- |
| field-command.html (Play) | 434,610 / 140,666 | 429,942 / 140,027 | **−4,668 / −639** |
| index.html | 374,791 / 113,660 | 374,922 / 114,020 | +131 / +360 |
| multiplayer.html | 380,251 / 123,798 | 380,529 / 124,926 | +278 / +1,128 |
| experimental/battlefield/index.html (Arena) | 1,112,929 / 179,410 | 1,125,546 / 184,650 | **+12,617 / +5,240** |

**Reading it honestly:**
- **Play.** The Play entry only shrinks by 4.7 KB raw. M-C1 added +17.7 KB (9a166ed vs 2c50db9), or +18.5 KB measured at b94d43f vs b843db1 (verifier-2, #287). So Play still carries about 13–14 KB raw over the pre-live-AI build. What stays eager:
  - `registry.js`: 5.7 KB raw / 2.1 KB gzip. This is the manifest the picker needs.
  - `play.js`: 6.9 KB raw / 2.7 KB gzip. This is `PolicySession` and the picker glue that Game.tsx imports.
  - `fieldCommand.js` itself shrank by 17.5 KB.
  - Rolldown also split `recording.js` (43 KB) out of `recruitment.js`. It is preloaded either way, so that is a move, not a cost.
- **Only on choosing the learned general.** `runtime.js` and `network.js` (6.2 KB raw together: policy commander, observation encoder, candidate menu) load lazily. So do onnxruntime-web (`ort.wasm.bundle.min.js`, 74 KB, plus the wasm binary) and the 198 KB ONNX model, which were already lazy in M-C1.
- **Index and multiplayer** grow by about 0.1–0.3 KB raw, because of the new shared `rolldown-runtime.js` chunk (1.1 KB). The gzip increase is bigger because one more small file is counted.
- **Arena.** The Arena grows by 12.6 KB raw / 5.2 KB gzip. It now statically imports `arena-menu.ts`, so it can list learned generals, along with the registry and the handcrafted-general module (now a shared chunk). Running a learned match imports `live-ai/arena.ts` lazily.
- **All assets** grew by 11.3 KB raw in total (45,628,245 → 45,639,591).
- **Second model (after this measurement).** `field-candidates-mixed-200k.onnx` adds one 197,583-byte asset.
  The browser loader picks models up through `import.meta.glob(..., { query: "?url" })`, so the file is
  fetched only when that general is chosen. The second registry entry adds about 4 KB of JSON to the eager
  `registry.js`. This was not re-measured with a build.

## 6. Public Arena copy

[c-ai-arena-copy.md](c-ai-arena-copy.md) contains the stats panel, the always-visible weaknesses, the
"do not say" list and a source table.

## 7. Rally commander: `coordinated-v2`

**Why.** tactics-network found that the scripted commander never issues a rally. `coordinated-v2` is a new
commander revision that rallies routed regiments. `coordinated-v1` is unchanged and remains the default.

**Design (de96922, f9ebc2e).**
- `rules-v5.ts` adds `rallyCommander = "coordinated-v2"` and `type CommanderRevision`. `Setup.commander` is a
  `CommanderRevision`, and `validSetupV5` accepts v2 on rulesets v5 and v6. Unknown revisions are rejected.
- `FieldV5.commandRally(side, ids)` applies the same rule as a player's rally, through the shared
  `Field.rallyable(units)`. It is not logged as a player action.
- `commandV5(field, side, doctrine?, revision = field.setup.commander)` calls `rallyRouted()` on decision ticks
  only when the revision is v2. Rout clears orders, so the coordinated logic re-tasks a rallied regiment.
- **v1 is pinned.** `commander-v5-rally.test.ts` checks a coordinated-v1 recording digest
  (`5955f540…6497`) taken before the change. Old replays and every prior comparison are unaffected.

**Disclosure for ruleset v6.** v6 already has an automatic regroup, which uses up a regiment's single rally:
morale 35, after 75 clear ticks, and the regiment is set to holding. A rally by v2 (or a player) gives morale
45, needs no wait and leaves the activity alone. So part of v2's gain on v6 comes from the stronger, earlier
rally, not only from rallying more often.

**Stats rule.** v1 and v2 results are never pooled. Any stats, leaderboard or replay summary must key on
`setup.commander`.

**Comparison games cannot be replayed.** `compare-commanders.mjs` passes a per-side revision to `commandV5`, but a
`Setup` records only one `commander`. So the v2-vs-v1 games are not valid recordings and are not saved as
recordings. They are reproducible from the seeds, the script and the code SHA only. (verifier-2, #326)

**Comparison.** Artifact [c-ai-rally-commander.json](c-ai-rally-commander.json). Command, from `web/`:
`node field-arena/compare-commanders.mjs --out ../docs/workstreams/c-ai-rally-commander.json` (12 s).
- Seeds 160001–160008. This is a fresh WS-C pool used only here: below every reserved range, and outside
  the training, development, held-out and opened pools. It selects no model.
- Grid: rulesets v5 and v6 × sizes 4 and 8 × Vanguard, Bulwark and Outriders mirrors × 8 seeds × v2 in
  each seat = 192 games. Officer difficulty, balanced doctrine, one generated archetype per seed.
- All 192 games are distinct (digest of frames and events). There were no draws.

| Ruleset | Size | v2 wins | v1 wins | Rallies v2 / v1 |
| --- | --- | --- | --- | --- |
| v5 | 4 | 48 / 48 | 0 | 115 / 0 |
| v5 | 8 | 48 / 48 | 0 | 207 / 0 |
| v6 | 4 | 45 / 48 | 3 | 123 / 162 |
| v6 | 8 | 41 / 48 | 7 | 227 / 311 |

| Ruleset | Vanguard | Bulwark | Outriders |
| --- | --- | --- | --- |
| v5, v2 wins | 32 / 32 | 32 / 32 | 32 / 32 |
| v6, v2 wins | 29 / 32 | 29 / 32 | 28 / 32 |

**Reading it.**
- On v5 nothing rallies a regiment except an order, so v1 never rallies (0) and v2 wins every game. In an
  otherwise mirrored battle, getting routed regiments back into line is decisive.
- On v6, v1's rallies are the automatic regroup, and they are *more* numerous than v2's (473 vs 350 over 96
  games). v2 still wins 86 of 96. Per the disclosure above, the v6 gain comes from rallying early at morale
  45 rather than waiting 75 ticks for a morale-35 regroup, not from rallying more often.
- These are scripted-vs-scripted results. They say nothing about human players, and they are not pooled
  with any v1 statistic. Making v2 the default would be a separate, explicit rule decision; this change only
  adds it as an option.
