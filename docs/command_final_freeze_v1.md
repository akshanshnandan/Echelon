# Reserved Command v4 evaluation freeze

The [machine-readable freeze](command_final_freeze_v1.json) is the selection and analysis lock for a **new** reserved-final-v1 study. No reserved battle outcome was viewed when this document was written. The trainer, scenario manifest, and historical research results remain unchanged.

Nine candidates are pinned by SHA-256: all three network seeds of the 50,048-decision fixed-opponent sparse PPO, all three matched mixed-opponent sparse PPO runs, and all three generation-8 CEM runs. These choices were made using only published development-v1 artifacts. Retaining every seed in each group avoids picking a favorable training run. Self-play, shaped-reward, action-v2, and entity checkpoints were excluded based on their development regressions or different effective action budgets. This is a **checkpoint-group comparison**, not proof that PPO or CEM is universally stronger.

The reserved scenario grid uses simulator seeds 200000–200019 from the existing disjoint `reserved-final-v1` pool. Each seed crosses two maps, two legal friendly rosters, two independent legal enemy rosters, and mirrored army sides: 16 configurations. Each candidate faces balanced, aggressive, and defensive scripted generals for 960 battles, totaling 8,640. All candidates receive one action opportunity every 30 ticks; the existing scripted generals may issue multiple orders at their opportunity. Command v4 rules, observation/action v1, sparse reward, and morale defaults are frozen.

The primary metric is win-plus-half-draw score against balanced. Secondary metrics are the other scripted scores, map/roster breakdowns, objective versus elimination outcomes, duration, decisions, invalid actions, inference latency, final routing count, and final mean morale. Uncertainty uses a 95% hierarchical bootstrap over independent training seeds and simulator deployment seeds while retaining all 16 map/roster/side configurations within each deployment-seed group. Model groups have different training budgets and scripted opponents have a different command budget; report them separately. No checkpoint or metric will be changed after opening this pool. Unexpected failures will be reported and corrected without using reserved outcomes to tune a model.

The runner appends each result to a hash-pinned ledger, validates it on resume, and stops under the freeze's maximum 60 minutes, 4096 MiB process memory, 160 MiB output disk, and 8,640 battles. These are limits, not a promise of hosting readiness. All checkpoints are trusted local files and never supplied by public API clients. Final results will be versioned only after all nine candidates complete, integrity checks pass, and their limitations are documented. This freeze does not authorize public model inference; the production proxy and load gate remains open.

After this freeze is committed, run or resume:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.final_test --freeze docs/command_final_freeze_v1.json --output-root runs/command_final_v1 --max-minutes 60 --max-memory-mb 4096 --max-disk-mb 160
```
