# Bounded Command PPO self-play experiment

Self-play is a **training method for MaskablePPO**, not a new reinforcement learning algorithm. This first experiment continued PPO-B seed 1 (8,192 prior decisions) for two 2,048-decision stages. Every training episode sampled among scripted balanced/aggressive/defensive generals (40% category weight), a frozen historical PPO checkpoint (40%), and independently trained PPO-A seed 0 (20%). The historical pool started with the frozen PPO-B source and added the stage 1 checkpoint for stage 2; it is capped at three checkpoints. Selection was seeded and all policies were frozen while acting as opponents. Training battle seeds begin at 2,000, separate from development seeds 0–19.

The [training metadata](command_selfplay_metadata_v1.json) contains checkpoint hashes, every rollout's losses and terminal reward, selected opponent counts, time, and resource use. The [balanced evaluation](command_selfplay_balanced_dev_v1.json) contains 160 matched development battles. A [six-agent head-to-head tournament](command_selfplay_tournament_dev_v1.json) contains 240 battles on a two-seed subset of the same development design; [CSV](command_selfplay_tournament_dev_v1.csv) is also available. Checkpoints are local and excluded from Git.

| Measure | Before self-play | After self-play |
| --- | ---: | ---: |
| Training decisions | 8,192 | 12,288 |
| Score vs balanced, 160 development battles | 38.8% | 28.1% |
| Score vs frozen source, 16 head-to-head battles | — | 100.0% |
| Score vs independent PPO-A0, 16 head-to-head battles | — | 50.0% |
| Score vs defensive, 16 head-to-head battles | — | 25.0% |

The two self-play stages took 23.1 seconds of measured training time, completed 38 and 44 episodes respectively, changed network parameters, and recorded zero invalid actions. The stage 2 opponent selections were cumulative: independent PPO 22, original frozen PPO-B 20, stage 1 frozen policy 7, balanced 16, aggressive 4, defensive 15. This verifies that the mixture did not collapse to the newest opponent. However, performance against balanced **regressed by 10.6 percentage points**. The head-to-head score against its frozen source was 100%, but the models often reached the time limit; this does not show broad tactical improvement. Two stages and one seed are too small to establish cycling or robustness. No reserved final-test pool was opened.

Reproduce with trusted local PPO checkpoints:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.selfplay --start-checkpoint runs/command_ppo_b8k_seed1/train_final.zip --independent-checkpoint runs/command_ppo_a8k_seed0/train_final.zip --output runs/command_selfplay_seed0 --seed 0 --stages 2 --steps-per-stage 2048 --max-minutes 5 --max-memory-mb 4096 --max-disk-mb 80
.\.venv\Scripts\python.exe -m echelon.command_research.evaluate --checkpoint runs/command_selfplay_seed0/train_final.zip --seeds 20 --output runs/command_selfplay_seed0/eval_balanced_dev.json
```

Next research would repeat across independent self-play seeds and evaluate against a larger scripted and frozen panel before any checkpoint selection. The current pipeline is staged and bounded, but it does not yet resume an interrupted self-play run automatically; each completed stage checkpoint can be supplied as the starting checkpoint for a new run.
