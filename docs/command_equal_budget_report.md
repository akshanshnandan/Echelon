# Equal-command-budget Command benchmark (development diagnostic)

The [battle-level JSON](command_equal_budget_dev_v1.json) and [CSV](command_equal_budget_dev_v1.csv) contain 320 matched 4v4 battles among uniform masked random, weighted random, candidate heuristic, the published CEM weights, and the historical PPO-B seed-1 8K checkpoint. This is an additional candidate-only comparison; the [older tournament](command_arena_tournament.md) remains a complete-system benchmark in which scripted generals may issue several commands per opportunity.

Every agent receives observation v1, legal candidate mask v1, and one decision every 30 simulation ticks. Each may apply at most one command. Blue and Red select from the **same pre-command state**; the chosen commands are then applied Blue before Red, and the deterministic engine advances. Four development simulator seeds (0–3), both maps, both published legal rosters, and both side assignments yield 32 battles per pair. This is a small, reused development pool, not reserved final testing. Random policies use separately seeded streams, and trajectories diverge after choices. The published CEM and PPO checkpoints were already selected using development evidence; this is descriptive evaluation, not independent model selection.

| Agent score against | Heuristic | CEM | PPO-B1 | Uniform | Weighted |
| --- | ---: | ---: | ---: | ---: | ---: |
| Heuristic | — | 70.3% | 6.3% | 89.1% | 68.8% |
| CEM | 29.7% | — | 68.8% | 59.4% | 45.3% |
| PPO-B1 | 93.8% | 31.3% | — | 21.9% | 18.8% |
| Uniform | 10.9% | 40.6% | 78.1% | — | 29.7% |
| Weighted | 31.3% | 54.7% | 81.3% | 70.3% | — |

This matrix shows matchup dependence. PPO-B1 beats the candidate heuristic in this small grid yet loses to the weighted and uniform random policies. The row-level JSON includes grouped deployment-seed intervals, map splits, decisions, commands, objective outcomes, and latency. Across 320 battles, the two sides made 18,858 decision opportunities and issued 13,897 commands; no side exceeded one command per opportunity. No single ranking is warranted. The scripts use direct simulator seeds 0–3, which are disjoint from the new training-v2 range 100000–199999. They differ from Gymnasium's derived simulator seeds used in older environment-based development evaluations; that distinction is explicit in the artifacts.

Reproduce with the trusted local PPO checkpoint (the JSON records its SHA-256):

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.equal_budget --seeds 4 --ppo ppo_b1=runs/command_ppo_b8k_seed1/train_final.zip --output runs/equal_budget_reproduction.json
```

The output's `decision_order` and `max_commands_per_army_per_decision` distinguish this protocol from the old complete-system results. Model-free v5 replay verification checks representative battles. No simulator combat rule changed.
