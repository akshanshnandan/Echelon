# Advanced AI Arena: current work

Branch `feat/advanced-ai-arena`. Keep Command v4 combat, observation/action v1, historical artifacts, and the reserved final-test pool unchanged. Human gameplay and any new gameplay ruleset are owned by a separate branch.

## Current checkpoint, 2026-12-01

The `182bc1f` freeze preceded all 8,640 reserved battles. [Final report](command_final_test_report_v1.md): fixed PPO 31.1%, mixed PPO 29.6%, CEM 17.9% against balanced, with broad uncertainty. All nine first-scenario outcomes reproduced and an idempotent rerun preserved every ledger hash. The Laboratory lazily loads the summary. Milestone `022eefb` was pushed; six CI jobs passed. Never tune against the opened pool.

The [trusted-local-proxy study](command_http_proxy_trusted_v1.md) completed 854 mixed HTTP requests in 111.9 seconds with zero errors. Milestone `0393dce` was pushed after 191 pytest and 86 unittest cases. A new [replay-load follow-up](command_http_replay_v1.md) completed 496 requests, including two first-time verified Arena downloads, with zero errors; its script, tests, and artifact passed 192 pytest and 87 unittest cases and were pushed as `10fc1df`; all six CI jobs passed. Remaining: verify the actual production proxy, external clients, and worst-case replay cost before public inference. The public flag remains off; do not merge or deploy.

## Verified milestones

Presentation follow-up: authentic [local live PPO duel](phase21_trained_live_arena.webm), [frozen Laboratory walkthrough](phase21_final_laboratory.webm), and [14-second silent trailer](phase21_trained_research_trailer.webm) were captured and checked from the real browser; see [capture commands](gameplay_captures.md). These assets and scripts were pushed as `785bcd9`; all six CI jobs passed. Public inference remains disabled.

Read-only Render inspection found one free-plan `main` instance with a 0.15 CPU and 512 MiB memory limit; the latest observed live commit was `0019aca`. Local inference probes had a full CPU, so they cannot certify public capacity on that tier. The [release report](advanced_ai_arena_release_report.md) records this constraint and exact reproduction commands. No Render setting was changed.

Integration: `git merge-tree --write-tree HEAD origin/main` found no conflicts against `main` at `0019aca`. A draft PR create request failed with GitHub HTTP 403, `Resource not accessible by integration`; no PR or merge occurred. Review via [the exact comparison](https://github.com/akshanshnandan/Echelon/compare/main...feat/advanced-ai-arena?expand=1). The pushed branch remains intact.

- `9acd4a5`: three 50K PPO ONNX actors, CEM v2, Laboratory curves, and local capacity probes.
- `c5b76aa`: bounded server-authoritative live AI Arena with verified v5 recordings.
- `bc50525`: matched 4v4/8v8 transfer study; 8v8 results were poor and remain experimental.
- `9910ef1`: six sparse PPO runs at 100,032 decisions each, complete development evaluations, 29-entry checkpoint-aware registry, and opt-in reward v2 pipeline. Local gates: 173 pytest, 84 unittest, 15 frontend, 22 standard browser plus two optional ONNX browser tests, both Docker builds and health checks. [CI](https://github.com/akshanshnandan/Echelon/actions/runs/46496552689) passed all six jobs.

## Latest experiment

Three mixed-opponent, action-v1, reward-v2 PPO runs completed 25,024 and 50,048 decisions under `runs/command_reward_shaping_v2`: 150,144 decisions, 7,270 episodes, 993.0 training seconds, zero invalid actions. The shaped means were below matched sparse means in all six development comparisons. See [report](command_reward_shaping_report_v1.md), [curves](command_reward_shaping_curves_v1.json), and the Laboratory. The first `v1` local attempt was stopped after a terminal-only reward accounting flaw; its ignored artifacts are retained. The fresh `v2` run records full episode returns. An idempotent rerun left all episode-log hashes unchanged. Reproduce:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --plan docs/command_reward_shaping_experiments_v1.json --output-root runs/command_reward_shaping_v2 --through 50048 --max-total-minutes 45 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --torch-threads 1
```

The curves were exported once to `docs/command_reward_shaping_curves_v1.json` and copied identically to `web/public/research/reward_shaping_curves_v1.json`. The milestone gates passed: 174 pytest, 84 unittest, 15 frontend, 22 standard browser, two optional ONNX browser tests, and both Docker builds with health checks. Do not open the reserved final pool or promote a model based on this experiment alone.

## Remaining research gates

The [self-play v2 plan](command_selfplay_v2_plan.md) completed three independent 16,384-decision continuations: 49,152 added decisions, 1,531 episodes, 322.9 summed training seconds, and 3,840 verified development battles. Stage 2 scored 18.3% against balanced scripted opponents versus 22.3% for the sources, with large between-run variation. See the [report](command_selfplay_v2_report.md), [curves](command_selfplay_v2_curves_v1.json), and battle rows. All six stage models are experimental, local-only registry entries. Remaining: longer controlled entity-encoder study; sustained production-style mixed-session load test; checkpoint/metric freeze; one reserved-final evaluation; model promotion only after parity and resource validation. The public inference flag remains off. Do not merge or deploy automatically.

Validation for this milestone: 178 pytest, 84 unittest, 15 frontend, 24 browser (including optional ONNX), frontend production build, and default/ONNX Docker builds, health checks, and lightweight-inference import checks. The first fast browser run hit the deliberate 12-create-per-minute localhost limit; the complete final run passed without retries. An earlier Python full run saw a registry-artifact mismatch while that JSON was being regenerated; the stable-tree rerun passed. The published self-play screenshot is [phase20_selfplay_v2.png](phase20_selfplay_v2.png). Next: commit and push this milestone, then continue the architecture and production load studies. Do not change Command v4 mechanics or the separate gameplay branch.

The next [sustained local HTTP probe](command_http_sustained_v1.md) used 12 mixed sessions for 104ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œ126 seconds on a one-CPU, 512 MiB ONNX container. Two fixed and two mixed trained Command sessions had zero HTTP errors. The shared peer reached POST limits: six HTTP 429s in both runs; one additional transport error occurred in the first. Docker mapped different loopback clients to the same peer, so no production capacity claim follows. The probe now records future error paths and source-address caveats. Next independent gates: longer controlled entity-encoder comparison and an actual proxy-aware external load test. Do not enable public inference yet.

The [controlled 25K entity study](command_entity_advanced_25k_report.md) is complete: three new runs, 75,072 decisions, 3,260 episodes, zero invalid actions, 2,880 matched development battles, and a negative paired comparison against the MLP. Balanced score was 6.0% versus 23.3%; aggressive was 19.6% versus 68.6%. One run had a local wall-time stall. The 50K target remains unrun and is not justified by these development scores. All three 25K registry entries are experimental and local-only. Next: validate the Lab panel and full regressions, then push; after that, address trusted-proxy load behavior and checkpoint/final-test freeze without opening the final pool prematurely.

Validation: idempotent rerun preserved 21 episode/evaluation files; 181 pytest, 85 unittest, 15 frontend, frontend production build, and the full 24-case browser suite passed (one older gameplay test was flaky on a deliberate 12-create/minute localhost rate limit and passed its explicit retry). Both Docker variants built and passed health/import checks. [Authentic Lab capture](phase20_entity_25k.png). Next: commit/push this milestone, then investigate proxy-aware public rate limits and select/freeze a final-test design. The reserved pool is still sealed and the public inference flag remains off.

The [reserved-final freeze](command_final_freeze_v1.md) now pins all three fixed 50K PPO, all three mixed 50K PPO, and all three CEM-v2 checkpoints, plus 20 disjoint simulator seeds, a full 8,640-battle mirrored grid, predeclared metrics, and 60-minute/4-GiB/160-MiB limits. The runner's three tests use configuration validation and a training-pool battle only. **No reserved outcome has been opened.** Next: commit/push this freeze, execute the bounded final test, then publish a verified grouped summary without changing model selection. Live inference remains disabled publicly.
