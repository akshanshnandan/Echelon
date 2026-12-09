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
