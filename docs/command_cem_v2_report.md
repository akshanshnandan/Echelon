# Explicit-scenario CEM: three independent runs

The separate CEM v2 optimizer completed eight generations for each of three independent optimizer seeds. Every run used 16 candidate weight vectors, three training simulator-seed groups per generation, and both maps and army sides per seed. That is 1,536 simulated training battles and 128 objective evaluations per run; 4,608 battles, 384 objective evaluations, and 140,507 candidate decisions in total. Measured optimizer wall time was 104.0, 88.2, and 98.3 seconds (290.6 seconds summed). These are actual Command v4 battle outcomes, not preset weights. The training simulator seeds were 100000–100023 and did not use development or reserved-final seeds.

The three final weight vectors were evaluated on the same 20-seed development configurations and three scripted opponents as the PPO policies: 160 battles per run and opponent. All three had zero invalid actions.

| Scripted opponent | Seed 0 | Seed 1 | Seed 2 | Mean score | 95% hierarchical interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| Balanced | 28.8% | 12.5% | 28.8% | 23.3% | 12.9–31.7% |
| Aggressive | 45.6% | 35.3% | 45.6% | 42.2% | 35.4–47.4% |
| Defensive | 10.6% | 21.9% | 10.6% | 14.4% | 9.2–21.7% |

The intervals resample optimizer seeds and deployment seeds. Seeds 0 and 2 produced different weights and checkpoint hashes but the same aggregate development scores; that does not establish identical behavior. The results are below the strongest 50K PPO development scores on several matchups and do not show a generally strong evolved policy. CEM uses the same v1 candidate action menu as comparable PPO, with one candidate command per decision. It remains a distinct optimization algorithm, while PPO fixed/mixed variants remain one algorithm with different training distributions. No reserved final-test evaluation was performed.

`command_cem_v2_development_v1.json` contains numeric best weights, per-generation fitness summaries, checkpoint hashes, budget accounting, and grouped score intervals. Full checkpoint state and battle-level development rows remain in ignored `runs/command_cem_v2_seed{0,1,2}`. Raw fitness values between generations use different training scenarios and should not be read as a monotone learning curve. An interrupted generation is not published, and its spent work is tracked separately from completed generations.

Reproduce the three runs by repeating the command in `command_cem_v2_plan.md` with `--seed` and output suffixes 0, 1, and 2. Then run each `--evaluate-checkpoint` command and:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.summarize_cem_v2 --run-root runs --output docs/command_cem_v2_development_v1.json
```

The next experiment should test more robust fitness aggregation or more seed groups per generation before claiming CEM improvement. No CEM model is enabled for live public play.
