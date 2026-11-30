# Command PPO development experiment

This is an **early development experiment**, not a final model comparison. The [versioned artifact](command_ppo_development_v1.json) contains every training rollout's policy/value/entropy losses and timing, plus all 1,920 checkpoint evaluation battles. The [registry](command_model_registry_v1.json) records six local-only models with hashes and compatibility. Checkpoint files remain excluded from Git; they are not available for public play.

## Method

The unchanged Command v4 engine advances 30 ticks per learned decision. A masked 271-action candidate policy controls one Blue formation at a time or maintains orders. The opponent gets a scripted decision opportunity at the same interval. PPO-A trains against fixed balanced; PPO-B samples balanced, aggressive, or defensive on each reset. Both use the same default 64×64 MLP MaskablePPO architecture, 4v4 balanced rosters, Open Field, sparse terminal reward (+1/−1/0), and training seeds 0, 1, 2. Each run completed 8,192 decisions, with checkpoints every 2,048. Training battle seeds start at 1,000, disjoint from development seeds 0–19.

Development evaluation crosses 20 deployment seeds, both sides, both maps, and two legal rosters, all against balanced CommandGeneral. Each of six runs was tested at 2,048 and 8,192 decisions on the same 160 scenarios. This is a measured transfer test from the narrower Blue/Open Field training distribution; it is **not** reserved final testing. No checkpoint was selected for final testing.

| Run | 2,048 decisions | 8,192 decisions | Completed training episodes |
| --- | ---: | ---: | ---: |
| PPO-A seed 0 | 37.5% | 28.8% | 426 |
| PPO-A seed 1 | 1.9% | 23.8% | 464 |
| PPO-A seed 2 | 0.0% | 0.6% | 416 |
| PPO-B seed 0 | 10.0% | 29.4% | 344 |
| PPO-B seed 1 | 1.3% | 38.8% | 360 |
| PPO-B seed 2 | 28.8% | 20.6% | 381 |

At 8,192 decisions, PPO-A's mean across runs is **17.7%** (hierarchical 95% bootstrap interval **0.8–29.2%**) and PPO-B's is **29.6%** (**20.8–39.0%**). The bootstrap resamples training runs and deployment seeds, retaining the eight map/side/roster assignments per deployment seed. The small number of independent training runs limits interval precision. The candidate heuristic baseline scored 13.8% and defensive CommandGeneral 78.8% on the same development scenarios, but scripted generals may issue multiple commands per opportunity. PPO-B's observed advantage is preliminary and does not establish general superiority. PPO-A seed 2 nearly failed, and several runs regressed between checkpoints.

All six runs changed neural parameters, saved and reloaded checkpoints, produced matching deterministic masked predictions, completed episodes, and recorded zero invalid actions. The end-to-end smoke test also checks finite reward and evaluation values. The six main runs took **269.7 seconds of training time** in total, excluding import and evaluation, for 49,152 decisions. The local machine was Windows 11, Intel Core Ultra 7 155H family, 22 logical processors, Python 3.14.0, Gymnasium 1.4.0, NumPy 2.3.5, and PyTorch 2.15.0+cpu. Mean measured inference was roughly 0.9–1.3 ms per decision in these local evaluations. The trainer enforces configurable step, wall-time, process-memory, and artifact-disk limits.

## Reproduce and continue

Install `requirements.txt`. Run the smoke test:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.train --output runs/command_ppo_smoke --steps 256 --checkpoint-steps 128 --max-minutes 5 --max-memory-mb 4096 --max-disk-mb 20
```

For each seed `0`, `1`, `2`, run PPO-A and PPO-B with the corresponding `--opponent balanced` or `--opponent mixture`:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.train --output runs/command_ppo_a8k_seed0 --seed 0 --steps 8192 --opponent balanced --checkpoint-steps 2048 --max-minutes 5 --max-memory-mb 4096 --max-disk-mb 40
.\.venv\Scripts\python.exe -m echelon.command_research.evaluate --checkpoint runs/command_ppo_a8k_seed0/train_final.zip --seeds 20 --output runs/command_ppo_a8k_seed0/eval_dev.json
.\.venv\Scripts\python.exe -m echelon.command_research.evaluate --checkpoint runs/command_ppo_a8k_seed0/checkpoint_2048.zip --seeds 20 --output runs/command_ppo_a8k_seed0/eval_dev_2048.json
```

Pass `--resume runs/command_ppo_a8k_seed0/train_final.zip` with a new output directory and an additional `--steps` budget to continue locally. Use only trusted local checkpoints; SB3 archives are not safe for arbitrary public uploads. A larger run should use a new experiment ID and remain on training seeds outside 0–19. The current limit defaults to 100,000 requested decisions and 30 minutes; increase it explicitly if measured resources permit.

## Next research decisions

Training rewards were terminal and sparse. Because there are only short runs and a narrow training distribution, reward shaping is not yet justified. Next, measure longer training with complete per-rollout reward logging, evaluate against all three scripted personalities, and test seed and roster transfer. Freeze checkpoint and metric choices before generating any reserved final-test pool. A shared entity encoder is worth a controlled comparison only after a stronger MLP baseline. Self-play and evolutionary results are not available yet.
