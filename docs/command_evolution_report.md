# Command evolutionary general: first development run

This is a genuine Cross-Entropy Method (CEM) search over nine numerical candidate-scoring weights. A candidate policy sees the same visible Command v4 battle state and legal action mask as the other candidate baselines, and issues at most one high-level command every 30 ticks. Its features encode no-op, hold, objective defense, retreat, attack, target distance, low-health retreat, unmet objective time, and artillery targeting. The simulator, movement, and combat rules are unchanged.

The [numeric checkpoint](command_cem_checkpoint_v1.json) records the seeded RNG state, distribution mean/deviation, preserved genome, all generation scores, and resource use. The [development evaluation](command_cem_development_v1.json) records all 160 matched battles. No untrusted executable model file is needed for this policy.

| Generations | Population | Training battles | Decisions | Objective evaluations | Wall time | Development score |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 12 | 960 | 28,501 | 60 | 127.7 s | 26.3% |

The search used two new training deployment seeds each generation, both maps, both sides, and two 4v4 rosters. Each weight vector's fitness was its actual battle outcome score against balanced CommandGeneral on 16 scenarios. The top three vectors updated the CEM distribution; the previous generation's winning weights were included unchanged in the next population. A resume test produced the same history and final weights as an uninterrupted two-generation run. Fresh scenario seeds each generation mean raw generation fitness values are not directly comparable as a learning curve.

The final weights won 42 of 160 development battles, with no draws or invalid actions. This is above the 13.8% candidate heuristic result and below PPO-B's 29.6% mean across three runs on the same development scenarios. One evolutionary seed and a short budget cannot support a general algorithm ranking. Scripted CommandGeneral receives more than one order per opportunity. No reserved final-test pool has been opened.

Reproduce or continue locally:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.evolution --output runs/command_cem_seed0 --seed 0 --generations 5 --population 12 --elite-count 3 --scenario-seeds 2 --max-minutes 5
.\.venv\Scripts\python.exe -m echelon.command_research.evolution --output runs/command_cem_seed0 --resume runs/command_cem_seed0/latest.json --evaluate-only
.\.venv\Scripts\python.exe -m echelon.command_research.evolution --output runs/command_cem_continue --seed 0 --generations 5 --population 12 --elite-count 3 --scenario-seeds 2 --max-minutes 5 --resume runs/command_cem_seed0/latest.json
```

The evaluation command uses development seeds 0–19. Extend the search with separate training seeds; keep final-test scenarios unopened until model selection is frozen.
