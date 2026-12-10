# Workstream C · M-C4 plan (draft): size 8/15 competence and the Bulwark gap

Owner: ai-generals. Requested by the coordinator (#496). **This is a plan only. No M-C4 code has been written, no
training has run, and nothing here is a result.** The pre-registration in §6 is a draft. It is frozen in a later
commit, before any M-C4 training starts, and it may be revised once M-C3 reports (§1).

## 1. Where we stand

Every number below comes from an existing artifact.

| Configuration, policy fields Vanguard unless noted | shaped-100k | mixed-200k (r1) | Scripted general in the same seat | Source |
| --- | --- | --- | --- | --- |
| Arena generals: 4 V / 4 Bulwark / 8 V (frozen test, 80 games each) | 68 / 14 / 35 | 74 / 46 / 47 | n/a | [c-ai-mc2-results/test.json](c-ai-mc2-results/test.json) |
| Play's scripted general, 4 V (60 games) | 59 | 48 | 21 wins, 18 draws | [c-ai-eval-live-mixed.json](c-ai-eval-live-mixed.json) |
| Play's scripted general, 4 Bulwark (60) | 0 | 19 | 10 wins, 40 draws | same |
| Play's scripted general, 8 V (24) | 5 | 8 | 12 | same |
| Play's scripted general, 15 V (24) | 0 | 0 | 12 | same |

**Pending dependency:** M-C3 ([c-ai-mc3.md](c-ai-mc3.md)) tests whether the mixed-roster gain survives a second
training seed. If it does not replicate, M-C4's baseline arm changes from "mixed recipe" to "unknown", and §6 is
revised before it is frozen.

## 2. Diagnosis so far, and what is still unknown

M-C2 §3 ([c-ai-mc2.md](c-ai-mc2.md#3-why-it-loses-with-bulwark-and-at-8-or-15-regiments)) established two causes
from weights and decision traces:
- **D1. Untrained slots.** Action-head columns for regiments 5–15 stayed at initialisation scale (0.007 vs 0.247).
  M-C2's mixed arm trained sizes 4 and 8 only, so slots 9–15 are expected to still be untrained in mixed-200k
  (step 0 checks this).
- **D2. Slot habits.** With one roster, the policy learned "slot 3 = heavy cavalry" and the like. With Bulwark it
  passed on 78 % of decisions.

M-C2 and M-C3 do not address three more candidate causes. Each is a hypothesis until step 0 (§4) measures it:

- **H3. Opponent mismatch.** Training uses only the four Arena generals (`OPPONENTS` in
  `mixed_experiment.py`). Play uses the coordinated scripted general (`commandV5`, coordinated-v1). mixed-200k
  improved against the generals it trained on (frozen test) far more than against Play's general (live grid).
- **H4. Command bandwidth.** The policy issues at most one command per decision, and a decision comes every 10
  ticks (`cadence: 10`). `commandV5` runs every 10 ticks too, but it orders **every** idle regiment in one pass
  ([commander-v5.ts](../../web/src/gameplay/commander-v5.ts), the `for (const unit of army)` loop). At 15
  regiments the policy can, at best, reach each regiment once every 150 ticks. This asymmetry grows with army size
  and could cap size-15 play whatever the training.
- **H5. Kind is one scalar.** The unit block encodes kind as `(index + 1) / kinds.length`, a single ordinal value
  ([learning.ts](../../web/src/arena-v2/learning.ts) `observe()`). A small MLP finds it hard to separate kinds from
  that scalar, which makes slot habits (D2) the easier solution. This is an encoding limit; changing it means a
  new encoding version (§5, deferred).

## 3. Rules this plan keeps

- `field-v5-candidates-v1` (580 inputs, 121 actions), the reward recipes, the engine, replay formats and every
  existing checkpoint stay unchanged. Anything new is a new versioned option with the old default kept.
- The live runtime reads ONNX `[1, 580] → [1, 121]`. Every M-C4 model keeps that signature, so the browser needs no
  change (the M-C2 parity tooling applies), unless an arm explicitly changes the decision protocol (H4 arm, §5).
- The 100k and mixed-200k registry entries stay byte-identical. Any new policy gets a new id and starts as a preview.
- No paid compute. Heavy-queue etiquette applies, and nothing runs while the host is throttled (#442) except in an
  announced slot. Numbers from a throttled window are labelled as such.

## 4. Step 0: measurements before any training (light, about 10 min of CPU, one slot)

All on already-opened or development seeds, reporting only, selecting nothing:
1. **Cost per decision at size 15.** A 2,000-decision probe of the M-C2 mixed environment at sizes 4, 8 and 15
   (training seeds, discarded). This replaces the "roughly triples" guess in M-C2 §4 with a measured figure.
2. **Bandwidth (H4).** On the diagnosis seed 90001 (opened, M-C2 §3), count orders per regiment per minute for
   mixed-200k and for `commandV5` in the same games at 4, 8 and 15 regiments, with a script modelled on
   `diagnose-live-policy.mjs`. H4 stands if the scripted general's rate per regiment is several times the policy's at 15.
3. **Slot use.** Re-run `scripts/inspect_policy_weights.py` on mixed-200k, to see whether size-8 training trained
   slots 5–8 (D1 says it should) and left slots 9–15 at initialisation.

Artifacts go to `docs/workstreams/c-ai-mc4-step0.json`, with commands.

## 5. Candidate arms

Each arm resumes from `shaped-100k.zip` with the same added budget, the same PPO settings and the M-C3 lessons:
**two training seeds per arm from the start**, and a control arm in the same round.

| Arm | Change | Versioning | Tests |
| --- | --- | --- | --- |
| **R, reference** | The M-C2 mixed recipe (sizes {4, 8}), re-trained on the M-C4 training pool | none, existing code | baseline for this round |
| **S, size curriculum** | Sizes {4, 8, 15}. Weighting to be fixed in the freeze, informed by the step-0 costs | new arm in a new `mc4_experiment.py`; `mixed_experiment.py` untouched | D1 at 15 |
| **O, opponent mix** | S plus `commandV5` coordinated-v1 as a fifth training opponent, with balanced/aggressive/defensive doctrines | new learning-worker opponent id behind a flag; Arena generals unchanged | H3 |
| **B, bandwidth** (only if step 0 supports H4) | O plus up to *k* = ⌈size / 4⌉ decisions per cadence point. The observation is refreshed after each command, so its "has orders" flags change | new protocol option `decisionsPerCadence`, default 1 = today. The live commander needs the same option, so this arm costs browser work and a new registry field | H4 |

**Deferred, not in M-C4:**
- **Slot-shared head.** One per-unit network scores each slot's 8 candidates (M-C2 §4 follow-up). It addresses D1
  and D2 by construction and reads the same encoding. It needs a custom SB3 policy and a matching ONNX export; it is
  the first M-C5 candidate if S and O leave size 15 broken.
- **Encoding v2** (one-hot kind, H5). A new encoding version means new checkpoints and new parity fixtures. Only if
  the slot-shared head also fails on Bulwark.

## 6. Pre-registration draft (frozen later, before training)

**Seed pools (proposed).** At 1321fc6, `git grep -w` finds none of these values in code, tests or docs. The
only match is a number inside a recorded frame file, `web/experimental/battlefield/sample.json`, which has no seeds:

| Pool | Seeds | Use |
| --- | --- | --- |
| Training | 170000–179999 | All arms |
| Development | 180001–180004 | Monitoring only; nothing is selected; each arm's final checkpoint is its only candidate |
| Frozen test, Arena generals | 180101–180108 | Opened once, after the freeze is pushed |
| Frozen test, Play's scripted general | 180301–180308 | Opened once, same freeze. Replaces reuse of the opened live pools 90001–90108 |

Reserved pools (≥ 200000, 1M–2M) stay untouched. M-C1/M-C2/M-C3 pools are never used for selection.

**Grid.** The M-C2 grid (4 V, 4 Bulwark, 8 V) plus 15 V, against the four Arena generals, and the same four
configurations against Play's scripted general on its three doctrines, both seats. The scripted general in the
same seat is played on the identical games as the baseline.

**Primary questions, in order:**
1. **Size 15.** Does S (or O) beat R at 15 V against Play's scripted general, and reach at least half of the
   scripted baseline's wins in the same seat?
2. **Bulwark.** Does O beat R at 4 Bulwark against Play's scripted general?
3. **No regression.** Every arm that "passes" must keep ≥ 90 % of R's 4 V wins against both opponent sets.

A result counts only if both training seeds of an arm pass. One passing seed is reported as inconclusive.
**Registry:** at most one new preview entry, chosen by the frozen rule above, never by looking at test results.
`supportedSizes` grows only for sizes the arm passed.

## 7. Compute estimate (unthrottled host; to be replaced by step-0 numbers)

| Item | Basis | Estimate |
| --- | --- | --- |
| R per run, +100k decisions | M-C2 mixed: 990 s | about 17 min |
| S / O per run | size 15 per decision assumed 2–3× size 8 (step 0 measures it) | 25–40 min |
| B per run | O × about 1.5 (more decisions per battle-minute, so fewer battles per 100k) | 35–60 min |
| Frozen tests | M-C2 test: 720 games (3 configs × 3 models) in about 4 min, per its run-log timestamps. M-C4: about 560 games per model (both opponent sets) for up to 8 models (R, S, O × 2 seeds, plus shaped-100k and mixed-r1), with size-15 games costing more | 20–40 min |

- With 2 seeds × 3 arms (R, S, O), training is about 3–4 h of single-threaded CPU, and B adds about 2 h.
- That splits into ≤ 30-minute heavy slots only if training can resume from a mid-run checkpoint. `mc4_experiment.py`
  would add a `--resume` that is deterministic across the split (tested), or the runs wait for long exclusive
  windows instead. That decision is for the coordinator.
- Under tonight's throttle a 6-minute job took 59 minutes (M-C3 control-r2), so M-C4 training should not start
  until the throttle lifts.

## 8. Order of work

1. Step 0 (one slot) and its write-up.
2. Freeze §6 with the final arms and weights in a pushed commit. Write `mc4_experiment.py` plus tests (light).
3. Train R, S, O × 2 seeds as slots allow. B only if step 0 supports H4 and the coordinator approves the browser work.
4. Freeze the checkpoints by hash, push, then run the frozen tests once.
5. Report against §6 as written, then export and register at most one preview.
