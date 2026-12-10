# Workstream C · Audit of published AI claims

Each AI result cited in `README.md`, `docs/PROGRESS.md` (M0), `docs/phase38c/README.md`, `docs/phase38b/README.md` (pilot) and the Command v4 final-test documents was recomputed from the committed artifacts. Where the original local outputs still exist, the committed artifacts were also compared against them. No training, evaluation sweep or battle-engine rerun was performed. The only reruns were the four replay digest verifications listed below.

- **Script:** [`scripts/audit_ai_claims.py`](../../scripts/audit_ai_claims.py). It uses only the standard library and numpy, and it is read-only. It prints `claim -> {published, recomputed, match, source, artifact, note}` as JSON.
  - Run: `py -3 scripts/audit_ai_claims.py [--out report.json] [--no-local]`.
  - About 1 minute uncontended.
  - Result at the time of writing: **278 checks, 265 match, 13 flagged** (all explained below).
- **Local originals used (read-only):**
  - `C:\Users\aksha\Desktop\Echelon-arena-candidates\runs`: Phase 38C runs and the Phase 38B pilot recheck.
  - `C:\Users\aksha\Desktop\Echelon\runs`: Command v4 checkpoints and the `command_final_v1` ledgers.

> [!WARNING]
> **Pool status.** The Phase 38C held-out pool (seeds **81001–81003**) is **opened**. It may be used for reporting only and must not guide training, tuning or checkpoint selection. The Command v4 pool `reserved-final-v1` (simulator seeds 200000–200019) is also opened, and the remaining Command v4 reserved pools must not be touched. This audit only reads already-published rows. It does not run anything on either pool.

## Summary of discrepancies

| # | Finding | Severity |
| --- | --- | --- |
| D1 | **Duplicate held-out games.** On the fixed Crossroads map, seeds 81001 and 81003 produce byte-identical games (same replay digest, tick, control, casualties and result) for every deterministic selector. The "/72" totals therefore count some games twice. Counting each distinct game once: <br>• 100k: **62/64**, published 70/72 <br>• 500k: **53/64**, published 61/72 <br>• imitation+PPO 10k: **55/66**, published 60/72 <br>• imitation-only: **44/66**, published 48/72 <br>• heuristic: **46/66**, published 48/72 <br>The two uniform selectors are random, so their 72 games are all distinct. At Crossroads, "24/24" for the 100k model is **16/16 distinct games**. | Interpretation. The counts are arithmetically correct, but the effective held-out sample is smaller than stated. |
| D2 | **Duplicate pilot games.** The Phase 38B PPO pilot has 64 rows but only **56 distinct games** (duplicates at Crossroads). 0/64 remains 0/56. | Interpretation, minor |
| D3 | **126-digest recheck attribution.** Phase 38C README L70 says "A separate evaluation reproduced all 126 held-out digests for the selected checkpoint". The only recheck run is `runs/candidate-held-imitation-ppo-recheck`, and it reproduces 126/126 digests for **imitation+PPO 10k**. L78 calls **material-reward 100k** the selected checkpoint, and no 126-digest recheck exists for 100k. Its single archived replay (`material-replay.json`) does reproduce. | Wording / attribution |
| D4 | **Fresh-training pilot rerun has no artifact.** Phase 38B README L38 says "a fresh training run reproduced all 128 evaluation digests". No fresh-training output exists under `runs/`. The separate saved-checkpoint evaluation (`phase38b-pilot-recheck`) does reproduce 128/128. The pilot checkpoint (`34f5b5ad…`) is intentionally not distributed, so the claim cannot be checked without retraining. | Not reproducible locally |
| D5 | **Command v4 latency definition.** The report says "1.117, 1.227, 0.238 milliseconds per decision". These values are the mean of per-battle averages. Weighted by decisions they would be **1.100, 1.205 and 0.233 ms**. | Definition, minor |
| D6 | **CEM seed 0 and seed 2 are identical, not just equal in aggregate.** The report says the two seeds "gave the same aggregate scores". In fact all **960/960** battles have identical (winner, ticks). The CEM group therefore effectively has two distinct policies, not three. | Understatement |
| D7 | **Rounding of one CI bound.** The CEM vs. Defensive upper bound is 21.25 exactly in the summary and is published as 21.3 (round half up). Python's `format` would print 21.2. This is not a data discrepancy. | Cosmetic |
| D8 | **CRLF checkout of plan.json.** The plan SHA recorded in the training logs (`41e0e546…`) matches the LF-normalised `docs/phase38c/plan.json`. The CRLF working-tree checkout hashes to `4b3a1070…`. The original file in `Echelon-arena-candidates` matches directly. | Cosmetic (git autocrlf) |

No published number disagreed with its committed artifact. All win counts, percentages, means, accepted-command counts, SHA-256s and per-opponent, per-side and per-map splits recompute exactly. The `match: false` entries in the script output are D1, D2 and the two D4 items (13 checks in total). D3, D5, D6 and D7 are in each check's notes.

## Replay digest reruns

These four replays were each rerun once, one process at a time. Wall times were measured while the machine was shared with other jobs.

| Replay | Command | Stored digest | Rerun digest | Time | Status |
| --- | --- | --- | --- | --- | --- |
| docs/phase38c/material-replay.json (100k vs Balanced, crossroads, Blue; seed 81001 and identical 81003 row) | `node web/field-arena/learning-worker.mjs --verify docs/phase38c/material-replay.json` | ef30e7b2…472dc5 | ef30e7b2…472dc5 | 46 s | confirmed |
| docs/phase38c/held-out-replay.json (imitation+PPO 10k vs Balanced; seeds 81001/81003) | `… --verify docs/phase38c/held-out-replay.json` | 6fc78b0b…edfd4de | 6fc78b0b…edfd4de | 53 s | confirmed |
| docs/phase38c/showcase.json (imitation+PPO 10k vs Defensive, dev seed 71001) | `… --verify docs/phase38c/showcase.json` | 15ad94f6…01a9d5f4 | 15ad94f6…01a9d5f4 | 65 s | confirmed |
| docs/phase38b/pilot-replay.json (pilot PPO vs Balanced, seed 53001) | `… --verify docs/phase38b/pilot-replay.json` | 0f3bf5a6…24bf838 | 0f3bf5a6…24bf838 | 61 s | confirmed |

Each replay file is byte-identical (same SHA-256) to its original in `Echelon-arena-candidates/runs`, and each digest appears in the matching `held-out.jsonl`, `development.jsonl` or `pilot-results.json` row.

## Claim table

**Rerun command:** `A` = `py -3 scripts/audit_ai_claims.py`. The claim ID is given in brackets.

### Headline and progress log

| Claim | Source | Artifact | Rerun command | Result | Status |
| --- | --- | --- | --- | --- | --- |
| 100k PPO won 70/72 held-out vs handcrafted | [phase38c/README.md#L3](../phase38c/README.md#L3), [#L49](../phase38c/README.md#L49), [PROGRESS.md#L29](../PROGRESS.md#L29) | phase38c/held-out.jsonl | A [`38c.headline.shaped-100k`, `progress.m0.shaped-100k`] | 70/72 rows; **62/64 distinct games** (D1) | confirmed (count); discrepancy (independence, D1) |
| Imitation+PPO 10k 60/72 | [phase38c/README.md#L3](../phase38c/README.md#L3), [#L48](../phase38c/README.md#L48) | held-out.jsonl | A [`38c.headline.imitation-ppo-10k`] | 60/72; 55/66 distinct | confirmed; D1 |
| Heuristic 48/72 | [#L3](../phase38c/README.md#L3), [#L46](../phase38c/README.md#L46) | held-out.jsonl | A [`38c.held.heuristic.total_of_72`] | 48/72; 46/66 distinct | confirmed; D1 |
| 500k 61/72 | [#L50](../phase38c/README.md#L50), [#L78](../phase38c/README.md#L78), [PROGRESS.md#L29](../PROGRESS.md#L29) | held-out.jsonl | A [`progress.m0.shaped-500k`] | 61/72; 53/64 distinct | confirmed; D1 |
| Pilot won 0/64 | [PROGRESS.md#L29](../PROGRESS.md#L29), [phase38b/README.md#L35](../phase38b/README.md#L35) | phase38b/pilot-results.json | A [`progress.m0.pilot_0_of_64`] | 0/64 (56 distinct) | confirmed; D2 |

### Phase 38B pilot

| Claim | Source | Artifact | Rerun command | Result | Status |
| --- | --- | --- | --- | --- | --- |
| PPO 0/0/64, own ctrl 0.00, opp 160.20, 0.714 ms | [phase38b/README.md#L35](../phase38b/README.md#L35) | pilot-results.json | A [`38b.pilot.ppo.row`] | 0/0/64; 0.0; 160.203125; 0.71378 ms (sum latency ÷ sum decisions; per-match mean would be 0.70533) | confirmed |
| Uniform 0/0/64, 2.94, 61.77, 0.044 ms | [#L36](../phase38b/README.md#L36) | pilot-results.json | A [`38b.pilot.uniform-masked.row`] | 2.9375; 61.765625; 0.04448 ms | confirmed |
| 3,780 accepted, no masked or rejected | [#L38](../phase38b/README.md#L38), [phase38c/README.md#L9](../phase38c/README.md#L9) | pilot-results.json | A [`38b.pilot.accepted_commands`, `38c.readme.pilot_accepted_all_3780`] | accepted 3,780 = issued 3,780; masked 0; rejected 0 | confirmed |
| 2,947 move/attack orders + 833 holds | [phase38c/README.md#L9](../phase38c/README.md#L9) | pilot-results.json | A [`38c.readme.pilot_moves_and_holds`] | 2,947 + 833 | confirmed |
| Zero objective ticks across 64 | [phase38c/README.md#L9](../phase38c/README.md#L9) | pilot-results.json | A [`38c.readme.pilot_lost_64_zero_ticks`] | sum own control = 0 | confirmed |
| 0/16 per opponent, 0/32 per map (both policies) | [#L38](../phase38b/README.md#L38) | pilot-results.json | A [`38b.pilot.*.per_opponent_wins_of_16`, `per_map_wins_of_32`] | as published | confirmed |
| 38 training episodes, 1 won; 2,048 decisions; seed 38 | [#L31](../phase38b/README.md#L31), [#L38](../phase38b/README.md#L38) | pilot-results.json, pilot-plan.json | A [`38b.pilot.training_*`, `network_seed`] | 38 / 1; 2048; 38 | confirmed |
| 4.20 s training, about 488 decisions/s, 16.02 s evaluation, 128 matches | [#L38](../phase38b/README.md#L38) | pilot-results.json | A [`38b.pilot.training_seconds`, `decisions_per_second`, `evaluation_seconds`] | 4.200676 s; 487.54/s; 16.0154 s; 128 | confirmed |
| Plan SHA-256 in artifact | [#L42](../phase38b/README.md#L42) | pilot-plan.json | A [`38b.pilot.plan_sha256`] | 061e340a… matches LF-normalised file | confirmed |
| Separate evaluation reproduced 128 digests | [#L38](../phase38b/README.md#L38) | runs/phase38b-pilot-recheck/pilot-results.json | A [`local.pilot.recheck_128_digests`] | 128/128 identical; same checkpoint SHA 34f5b5ad… | confirmed |
| Fresh training run reproduced 128 digests | [#L38](../phase38b/README.md#L38) | none found | requires retraining (ask @ai-generals) | no artifact | not reproducible (D4) |
| Pilot checkpoint SHA 34f5b5ad… | [#L42](../phase38b/README.md#L42) | not distributed | requires retraining | n/a | not reproducible (by design) |
| Archived replay: 58 commands, 23 in-flight replacements, 13 reversals, 14 holds, 7 retreats, control 0/187 | [phase38c/README.md#L9](../phase38c/README.md#L9) | pilot-diagnosis.json, pilot-replay.json | A [`38c.readme.pilot_diagnosis_values`, `pilot_replay_*`] + node verify | values match; replay digest = diagnosis digest = eval row 0 digest; digest rerun reproduces | confirmed |

### Phase 38C development (seeds 71001–71002, crossroads and orchard)

Each row has wins/32 and mean own control. Source: [phase38c/README.md#L21-L34](../phase38c/README.md#L21-L34). Artifact: development.jsonl. Rerun: A [`38c.dev.<exp>.<actor>`, `38c.curve_csv.*`].

| Row | Published | Recomputed (unrounded control) | Status |
| --- | --- | --- | --- |
| Uniform structured | 9, 10.00 | 9, 10.0 | confirmed |
| Heuristic | 14, 10.50 | 14, 10.5 | confirmed |
| Untrained greedy | 0, 20.34 | 0, 20.34375 | confirmed |
| PPO 10k greedy | 0, 0.00 | 0, 0.0 | confirmed |
| PPO 10k sampled | 7, 8.50 | 7, 8.5 | confirmed |
| PPO 10k core | 5, 6.56 | 5, 6.5625 | confirmed |
| Material 10k | 4, 25.62 | 4, 25.625 (rounded half to even) | confirmed |
| Material 50k / 100k / 200k / 350k / 500k | 2/1.59, 29/2.91, 8/1.84, 3/1.69, 26/4.28 | 1.59375, 2.90625, 1.84375, 1.6875, 4.28125 | confirmed |
| Imitation only / Imitation+PPO 10k | 17/10.56, 17/2.75 | 10.5625, 2.75 | confirmed |
| learning-curve.csv equals development.jsonl (14 rows; wins/draws/losses/control) | [learning-curve.csv](../phase38c/learning-curve.csv) | all equal; 0 draws | confirmed |
| Pass 533/1,478 at 100k → 1,693/2,478 at 200k ([#L36](../phase38c/README.md#L36)) | 533/1478, 1693/2478 | as published | confirmed |
| All 32 development games distinct per selector | n/a | 32/32 distinct digests for every row | confirmed |

### Phase 38C held-out (seeds 81001–81003, opened pool)

Source: [phase38c/README.md#L42-L64](../phase38c/README.md#L42-L64). Artifact: held-out.jsonl (828 rows). Rerun: A [`38c.held.<label>.*`].

| Selector | Published B/A/D/M, total | Recomputed | Distinct games (wins/games) | Status |
| --- | --- | --- | --- | --- |
| Legacy uniform | 2/0/0/1, 3/72 | same | 3/72 | confirmed |
| Uniform structured | 3/0/0/4, 7/72 | same | 7/72 | confirmed |
| Heuristic | 13/6/13/16, 48/72 | same | 46/66 | confirmed; D1 |
| Imitation only | 15/6/12/15, 48/72 | same | 44/66 | confirmed; D1 |
| Imitation+PPO 10k | 16/8/18/18, 60/72 | same | 55/66 | confirmed; D1 |
| Material 100k | 18/17/18/17, 70/72 | same | 62/64 | confirmed; D1 |
| Material 500k | 18/13/16/14, 61/72 | same | 53/64 | confirmed; D1 |
| No draws in any held-out row vs handcrafted | implicit | 0 | n/a | confirmed |

| Claim ([#L52](../phase38c/README.md#L52), [#L64](../phase38c/README.md#L64), [#L70](../phase38c/README.md#L70)) | Recomputed | Status |
| --- | --- | --- |
| Imitation+PPO vs legacy, uniform, heuristic: 18/18, 18/18, 13/18 | 18, 18, 13 | confirmed |
| Imitation-only vs the same: 18/18, 18/18, 12/18 | 18, 18, 12 | confirmed |
| Imitation+PPO 29/36 Blue, 31/36 Red | 29, 31 | confirmed |
| Imitation+PPO 18/24 crossroads, 20/24 forest, 22/24 river | 18, 20, 22 (crossroads: 13 wins in 18 distinct games) | confirmed; D1 |
| 100k: 35/36 each side; 24/24, 23/24, 23/24 by map | 35, 35; 24, 23, 23 (crossroads: 16/16 distinct) | confirmed; D1 |
| Performance table, 7 rows: control/enemy, survivors, accepted/opportunities, replacements, ms | every cell equal (for example 100k: 4.0556/14.6111, 2.875, 2,462/3,506, 839, 0.6031 ms) | confirmed |
| 0 masked selections or rejections for focal selectors vs handcrafted | 0 | confirmed |
| "126 held-out digests for the selected checkpoint" | imitation+PPO recheck: 126/126 identical. No 100k recheck exists | discrepancy (D3) |

### Checkpoints and provenance

| Claim | Source | Artifact | Rerun command | Result | Status |
| --- | --- | --- | --- | --- | --- |
| Eight checkpoint SHA-256s | [phase38c/model-manifest.json](../phase38c/model-manifest.json) | docs/phase38c/checkpoints/*.zip | A [`38c.checkpoint.*.sha256`] | 8/8 equal | confirmed |
| Committed checkpoints equal the original run outputs | [assemble_candidate_report.py](../../scripts/assemble_candidate_report.py#L59-L74) | runs/candidate-*/step-*.zip, imitation.zip | A [`local.checkpoint.*`] | 8/8 equal | confirmed |
| development.jsonl and held-out.jsonl are verbatim copies of the run evaluations | assemble script | runs/candidate-*/evaluation.json, development-*.json | A [`local.dev.*`, `local.held.*`] | all 448 dev and 828 held-out records identical | confirmed |
| 500k log records `steps: 500000` and a matching plan SHA | [phase38c/README.md#L76](../phase38c/README.md#L76) | training-curves.json, runs/candidate-500k-shaped/training.json | A [`38c.training.*`, `local.training.*`] | 500000; 41e0e546… in all six training logs = plan.json (LF) | confirmed (D8 cosmetic) |
| Replays and showcase are copies of the run replays | README [#L68](../phase38c/README.md#L68) | runs/*/replay.json | A [`local.replay.*`] | 4/4 byte-identical | confirmed |

### Command v4 reserved final test (`reserved-final-v1`, opened)

**Artifacts:** command_final_battles_v1.json (8,640 rows), command_final_summary_v1.json and command_final_freeze_v1.json. Scores count a win as 1 and a draw as 0.5.

| Claim | Source | Rerun command | Result | Status |
| --- | --- | --- | --- | --- |
| 8,640 battles | [README.md#L25](../../README.md#L25), [report#L7](../command_final_test_report_v1.md#L7) | A [`v4.total_battles`] | 8,640 rows, 960 per checkpoint, 960 distinct scenarios each, seeds 200000–200019 | confirmed |
| Fixed PPO 31.1 / 46.6 / 22.1 % | [README.md#L31](../../README.md#L31), [report#L17](../command_final_test_report_v1.md#L17) | A [`v4.readme.fixed`] | 31.1458 / 46.6146 / 22.0833 | confirmed |
| Mixed PPO 29.6 / 63.2 / 22.0 % | [README.md#L32](../../README.md#L32), [report#L18](../command_final_test_report_v1.md#L18) | A [`v4.readme.mixed`] | 29.6354 / 63.1771 / 21.9792 | confirmed |
| CEM 17.9 / 39.2 / 14.5 % | [README.md#L33](../../README.md#L33), [report#L19](../command_final_test_report_v1.md#L19) | A [`v4.readme.cem`] | 17.8646 / 39.1667 / 14.4792 | confirmed |
| Effect of the draw = 0.5 rule | [README.md#L27](../../README.md#L27) | A [`v4.wins_draws.*`] | Draws by group (Bal/Agg/Def): fixed 10/7/0, mixed 1/5/2, CEM 3/4/0. Wins-only would give fixed 30.6/46.2/22.1, mixed 29.6/62.9/21.9, CEM 17.7/39.0/14.5 | confirmed (informational) |
| Score field consistent with winner (1/0.5/0) | [report#L13](../command_final_test_report_v1.md#L13) | A [`v4.score_field_consistent_with_winner`] | 0 inconsistent rows | confirmed |
| Summary mean scores and scores_by_run equal battle rows | summary JSON | A [`v4.summary_*`] | 9/9 cells equal | confirmed |
| 95% CIs | [report#L17-L19](../command_final_test_report_v1.md#L17-L19) | A [`v4.report_ci_vs_summary.*`] | 9/9 equal to the summary within half-up rounding (D7). **The bootstrap itself was not recomputed**: the resample count and RNG seed are not published | confirmed against summary; not reproducible from first principles |
| Balanced by seed: fixed 17.5/50.3/25.6, mixed 1.9/42.5/44.5 | [report#L21](../command_final_test_report_v1.md#L21) | A [`v4.report.*.balanced_by_seed`] | 17.5/50.3125/25.625; 1.875/42.5/44.53125 | confirmed |
| CEM seeds 0 and 2 have the same aggregate scores | [report#L21](../command_final_test_report_v1.md#L21) | A [`v4.report.cem_seed0_equals_seed2`, `v4.cem_seed0_seed2_identical_battles`] | equal, and 960/960 battles identical | confirmed; D6 |
| 2,880 battles per group, 0 invalid, mean ticks 958/969/909 | [report#L23](../command_final_test_report_v1.md#L23) | A [`v4.report.*.battles_invalid_ticks`] | as published (CEM 909.21) | confirmed |
| Latency 1.117/1.227/0.238 ms per decision | [report#L23](../command_final_test_report_v1.md#L23) | A [`v4.report.*.latency_ms`] | equal as mean of battle means; decision-weighted 1.100/1.205/0.233 | confirmed; D5 |
| 670.5 s, about 12.9 battles/s | [report#L9](../command_final_test_report_v1.md#L9) | A [`v4.report.runner_wall_seconds`, `battles_per_second`] | 670.48 s; 12.886/s | confirmed |
| Freeze committed as 182bc1f before results | [report#L3](../command_final_test_report_v1.md#L3) | A [`v4.freeze_commit_precedes_results`] (git log) | 182bc1f 2026-11-30T21:54 precedes summary 022eefb 2026-12-01T09:10 | confirmed |
| Freeze SHA, row SHAs and summary SHAs consistent | summary JSON | A [`v4.freeze_sha256`, `v4.battle_rows_sha_match_freeze`, `v4.summary_sha_match_freeze`] | f105f2df…; 0 row mismatches | confirmed |
| Nine checkpoint files match the frozen SHA-256s | freeze JSON | A [`local.v4.checkpoint.*`] (Echelon/runs/command_advanced_v1) | 9/9 equal | confirmed |
| Replay changed no ledger hashes; versioned rows equal ledgers | [report#L9](../command_final_test_report_v1.md#L9) | A [`local.v4.ledger_*`] | before = after; the 9 ledger files hash to the recorded values; 8,640/8,640 rows identical to command_final_battles_v1.json | confirmed |
| First scenario per checkpoint independently resimulated | [report#L9](../command_final_test_report_v1.md#L9) | n/a | not rerun (needs model inference; heavy reruns belong to @ai-generals) | not reproduced in this audit |

## Not audited

- The Phase 38B Aggressive-probe table (245/288 and others; benchmark-*.json) was outside this brief.
- The Command v4 development studies, the earlier PPO report and the training budgets were also out of scope.
