# Shared formation encoder comparison

**Phase 19 integrity correction:** The trainer's intended `1000 + seed` reset was overridden by SB3's network-seeded vector reset. The three entity runs each share their first simulator deployment seed with development reset seed 0, 1, or 2, as the [reconstructed audit](command_historical_seed_audit_v1.json) shows. Their drafted enemy rosters differ from the mirrored development rosters. The scores remain historical observations; this scenario pool was not strictly deployment-seed disjoint.

This controlled development experiment compares the original MaskablePPO MLP with a shared formation encoder under the same 4v4, Open Field, Blue-side training distribution, mixed scripted opponent configuration, three training seeds, 8,192 decisions per run, candidate action space, and 160 matched development battles per checkpoint. The [versioned data](command_architecture_dev_v1.json) includes all six final evaluations, 2,048-decision checkpoint comparisons, rollout losses, training metadata, and battle rows. Checkpoints remain local.

The alternative encoder applies one shared 28-to-32-to-32 network to each formation slot, masks padded entities, pools friendly and enemy embeddings separately, and appends nine global features. Its downstream MaskablePPO head still maps to fixed candidate slots. Thus the state encoder is less sensitive to entity order, but the complete policy is **not permutation invariant** and has not been trained for 8v8 or 15v15.

| Architecture | Trainable parameters | Seed 0 | Seed 1 | Seed 2 | Mean development score |
| --- | ---: | ---: | ---: | ---: | ---: |
| MLP | 134,800 | 29.4% | 38.8% | 20.6% | 29.6% |
| Shared entity encoder | 37,456 | 28.8% | 28.8% | 30.0% | 29.2% |

The entity-minus-MLP paired mean difference is **−0.4 percentage points**. A hierarchical bootstrap over the three training seeds and 20 deployment seeds gives a **95% interval of −10.6 to +9.2 points**. This does not support an improvement in score. The smaller parameter count is real, but inference timing varied across local processes and is not a controlled speed result. Both architectures produced zero invalid actions. Early checkpoint scores and training losses are retained in the artifact rather than selecting only favorable points.

Two initial entity attempts stopped at 8,064 and 6,912 decisions because of anomalous local timer readings. They were resumed, but a resumed environment changes the opponent/deployment sequence, so those attempts were **excluded** from the controlled comparison. Seeds 0 and 2 were rerun from scratch and completed uninterrupted; seed 1 completed in the original run. This is a local CPU experiment, not a final-test result.

Reproduce the entity runs (repeat for seeds 0, 1, 2), then evaluate on the development pool:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.train --output runs/command_entity_clean_seed0 --seed 0 --steps 8192 --opponent mixture --architecture entity --checkpoint-steps 2048 --max-minutes 60 --max-memory-mb 4096 --max-disk-mb 40
.\.venv\Scripts\python.exe -m echelon.command_research.evaluate --checkpoint runs/command_entity_clean_seed0/train_final.zip --seeds 20 --output runs/command_entity_clean_seed0/eval_dev.json
.\.venv\Scripts\python.exe -m echelon.command_research.evaluate --checkpoint runs/command_entity_clean_seed0/checkpoint_2048.zip --seeds 20 --output runs/command_entity_clean_seed0/eval_dev_2048.json
```

The MLP comparison uses the PPO-B commands in [the PPO report](command_ppo_report.md). Further work needs longer learning runs, more independent seeds, and a policy head designed for variable entity sets before testing larger armies. No reserved final-test pool was opened for this architecture decision.
