# Shared entity encoder at 25K decisions

This is a controlled **development** comparison for Command v4, observation/action v1, sparse reward, and 4v4 battles. Three shared-entity-encoder MaskablePPO runs reached 8,192 and 25,024 decisions using the same explicit scenario generator, scenario seed 73, opponent mixture, and network seed numbers as the three published MLP runs. The architectures have different parameterizations and can consume different numbers of training episodes by a decision milestone; identical seed numbers do not imply identical trajectories. No reserved final-test scenario was opened.

The [paired artifact](command_entity_architecture_25k_v1.json) checks source-plan hashes, checkpoint hashes, 20 development deployment seeds, and the exact map/roster/side configuration set for every pair. The [battle artifact](command_entity_architecture_25k_battles_v1.json) preserves all 2,880 outcomes; [entity curves](command_entity_advanced_curves_v1.json) preserve every rollout and both milestones. Each score uses 480 battles per architecture and opponent across three network seeds, both maps, two rosters, and mirrored sides. Candidate policies have the same one-command-per-30-tick budget; scripted opponents may issue several orders.

The [Laboratory screenshot](phase20_entity_25k.png) shows the actual curves and paired-score table. The rolling training metric restarts at the 8K continuation boundary, which creates a visible discontinuity in that curve.

| Scripted opponent | MLP 25K | Entity 25K | Entity − MLP | 95% paired interval |
| --- | ---: | ---: | ---: | ---: |
| Balanced | 23.3% | 6.0% | −17.3 points | −26.0 to −7.1 |
| Aggressive | 68.6% | 19.6% | −49.1 points | −67.1 to −19.5 |
| Defensive | 11.3% | 6.5% | −4.8 points | −10.6 to +2.8 |

Intervals resample the three paired network runs and 20 deployment seeds. Three runs offer limited uncertainty resolution. The shared encoder has 37,456 parameters versus 134,800 for the MLP. Its smaller size did **not** yield a better policy under this training setup. At 8K, the new entity balanced scores were 28.8%, 29.4%, and 8.8%; the 25K scores were 0%, 6.3%, and 11.9%. The earlier [8K architecture study](command_architecture_report.md) used a different training stream and remains a separate historical result.

The entity runs completed **75,072 training decisions**, **3,260 episodes**, and zero invalid actions. Summed recorded training wall time was 1,485.7 seconds. Seed 0 accounted for 1,091.5 seconds, including an anomalous local stall during continuation; seeds 1 and 2 took 198.5 and 195.6 seconds respectively. Consequently, these wall times do not establish a reliable architecture speed ranking. The machine used Windows 11, Python 3.14.0, CPU PyTorch 2.15.0, SB3/sb3-contrib 2.9.2, Gymnasium 1.4.0, and NumPy 2.3.5 with one Torch thread. Checkpoint reload checks passed. ZIP checkpoints and episode ledgers remain ignored local artifacts.

The 25K regression across all three scripted personalities does not justify a 50K continuation as the next use of local compute. The plan retains a resumable 50K target for future studies; it has **not** been trained or evaluated. The three 25K entity checkpoints are experimental, 4v4-only, and unavailable for public inference. No model selection or final-test freeze followed from this development result.

## Reproduce

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --plan docs/command_entity_advanced_experiments_v1.json --output-root runs/command_entity_advanced_v1 --through 25024 --max-total-minutes 45 --max-stage-minutes 15 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.architecture_advanced_export --entity-root runs/command_entity_advanced_v1 --mlp-root runs/command_advanced_v1 --steps 25024 --curves-output docs/command_entity_advanced_curves_v1.json --summary-output docs/command_entity_architecture_25k_v1.json --battles-output docs/command_entity_architecture_25k_battles_v1.json
```

The orchestrator skips hash-matched completed stages and evaluations. A future 50K continuation would use `--through 50048` with a fresh explicit runtime cap, then repeat the paired export at that milestone. It must not be described as complete until the three checkpoints and development panels exist.
