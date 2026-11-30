# Command PPO held-out generalization check

**Phase 19 seed audit:** The original `1000 + seed` training-reset claim was incorrect. Reconstructed PPO-B training simulator seeds did not collide with this check's reset seeds 100–109 through the reported completed episodes (plus one possible unfinished allocation), but those allocations were not logged at the time. Development reset seeds 0–19 did have first-episode deployment-seed overlap. See the [audit artifact](command_historical_seed_audit_v1.json); these findings do not change recorded battle outcomes.

This is a **development research check**, not reserved final testing or a model ranking. The [versioned battle data](command_generalization_v1.json) contains all 720 outcomes and the grouped intervals. The three PPO-B checkpoints were chosen by their existing training configuration and final 8,192-decision step, before opening these deployment seeds. No model was selected based on this report.

## Method

The fixed pool uses reset seeds 100 through 109, distinct from development reset seeds 0 through 19. Each of the three independently trained PPO-B runs faces balanced, aggressive, and defensive scripted CommandGeneral on both maps, both sides, and two legal 4v4 rosters. Each run has 240 battles. The unchanged Command v4 engine advances 30 ticks between learned decisions; the scripted general receives the same decision cadence but can issue multiple commands at one opportunity. PPO action selection is deterministic and masked. Scores award 1 for a win, 0.5 for a draw, and 0 for a loss.

The 95% interval resamples training runs and deployment seeds, keeping all map, roster, side, and opponent assignments for a sampled run and seed. With only three trained runs, the interval is a rough measure. The pool is held out from training, but this report is visible during development, so it is **not** the reserved final pool.

| Slice | Battles | Score |
| --- | ---: | ---: |
| All PPO-B runs | 720 | **35.2%** (95% grouped interval 24.0–44.2%) |
| Seed 0 run | 240 | 44.6% |
| Seed 1 run | 240 | 37.9% |
| Seed 2 run | 240 | 23.1% |
| Versus aggressive | 240 | 60.6% |
| Versus balanced | 240 | 31.7% |
| Versus defensive | 240 | 13.3% |
| Open Field | 360 | 28.1% |
| Ridge and Forest | 360 | 42.4% |
| Balanced roster | 360 | 42.8% |
| Infantry/cavalry roster | 360 | 27.6% |

There were **zero invalid actions**. The mean battle required 39.4 learned decisions. The large opponent and roster gaps are evidence of limited robustness at this training budget. Ridge and Forest scored higher here despite being absent from training; that result does not establish terrain generalization because opponent and map interactions were not separately controlled in training. These are small, sparse-reward policies. No claim is made for 8v8, 15v15, changed morale rules, or live public inference.

## Reproduce

The local checkpoints remain excluded from Git. Recreate the three runs with the commands in the [PPO report](command_ppo_report.md), then run:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.generalization --checkpoint b0=runs/command_ppo_b8k_seed0/train_final.zip --checkpoint b1=runs/command_ppo_b8k_seed1/train_final.zip --checkpoint b2=runs/command_ppo_b8k_seed2/train_final.zip --seed-count 10 --output runs/command_generalization_v1.json
```

The CLI only accepts the defined held-out seed range 100–109. It does not open or generate the reserved final-test pool. Future work should test bounded morale changes, additional independent training runs, and sizes only after size-compatible models have been trained.
