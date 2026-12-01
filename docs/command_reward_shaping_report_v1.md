# Potential reward study: three-seed development result

Three action-v1, MLP MaskablePPO policies used optional reward v2 for 50,048 decisions each, with frozen checkpoints at 25,024 and 50,048. The comparison is the corrected three-seed mixed-opponent sparse-reward study at identical decision milestones. Both used Command v4, observation/action v1, the same scenario-selection seed 73, and separate network initialization seeds 0, 1, and 2. Both were evaluated on development-v1 deployment seeds 0–19, two maps, two rosters, both army sides, and each scripted personality: **160 battles per checkpoint, seed, and opponent**. Different policies can finish episodes at different times, so the later training scenario indexes need not align despite using the same allocation generator. The reserved final-test pool was not opened.

The [verified curves and comparisons](command_reward_shaping_curves_v1.json) contain 2,346 rollout points, six checkpoint hashes, all per-run development scores, and 95% hierarchical intervals resampling network runs and deployment seeds. The [Laboratory capture](phase20_reward_shaping.png) shows these actual curves and the sparse-versus-shaped table. The exporter checked the local checkpoint bytes and evaluation provenance. Training completed 150,144 decisions and 7,270 episodes in 993.0 summed training seconds (excluding development evaluation), with zero invalid actions. Each checkpoint passed the trainer's reload prediction check. Peak observed training-process memory was roughly 325–350 MiB; the three local run directories together held 135.2 MiB of artifacts after development evaluation. The local machine used Windows 11, Python 3.14.0, CPU PyTorch 2.15.0, SB3/sb3-contrib 2.9.2, Gymnasium 1.4.0, and NumPy 2.3.5 with one Torch thread.

| Decisions | Scripted opponent | Sparse mean | Shaped mean (95% interval) | Shaped scores by network seed |
| ---: | --- | ---: | ---: | --- |
| 25,024 | Balanced | 23.3% | 19.2% (13.6–24.6) | 23.4%, 13.8%, 20.3% |
| 25,024 | Aggressive | 68.6% | 49.9% (14.5–80.6) | 82.2%, 13.8%, 53.8% |
| 25,024 | Defensive | 11.3% | 8.6% (5.3–12.7) | 6.9%, 12.5%, 6.6% |
| 50,048 | Balanced | 22.3% | 5.6% (1.9–9.2) | 7.2%, 1.9%, 7.8% |
| 50,048 | Aggressive | 68.4% | 35.0% (15.4–49.6) | 40.3%, 15.0%, 49.7% |
| 50,048 | Defensive | 9.6% | 9.4% (3.6–17.0) | 3.4%, 7.5%, 17.2% |

The shaped mean was lower in all six development comparisons. Its 50K balanced score fell from 19.2% at 25K to 5.6%, while aggressive fell from 49.9% to 35.0%; the third seed improved against defensive but remained weak. The intervals and only three independent network seeds limit precision. This experiment does **not** establish that shaping is generally harmful, but it supplies no evidence to replace sparse reward v1 or promote any shaped checkpoint. The potential combines objective control, health, and morale; it changes the learning signal, not combat. No model was evaluated on reserved-final scenarios or enabled for live inference.

The initial local `runs/command_reward_shaping_v1` attempt was stopped after one 25K checkpoint because it omitted full episode-return accounting. Its ignored artifacts remain as an aborted attempt and are excluded above. The fresh `v2` run recorded episode returns and was checked with an idempotent orchestrator rerun: all three episode logs retained identical hashes and no evaluations were regenerated.

The curve exporter also corrects per-rollout decisions per second after the 25K continuation boundary using recorded segment-relative steps and elapsed time. The original trainer logged cumulative checkpoint steps in that field; the published artifact identifies the correction as `segment_relative_v2`. Scores, checkpoint hashes, and episode returns are unaffected.

Reproduce with trusted local dependencies and bounded resources:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --plan docs/command_reward_shaping_experiments_v1.json --output-root runs/command_reward_shaping_v2 --through 50048 --max-total-minutes 45 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.export_curves --run-root runs/command_reward_shaping_v2 --output docs/command_reward_shaping_curves_v1.json
```

Future work should test alternative potential weights or a curriculum only with a prespecified development design, rather than tuning on reserved-final outcomes. A longer run of this exact reward variant is not justified by these development scores alone.
