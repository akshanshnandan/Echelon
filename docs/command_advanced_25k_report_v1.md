# Explicit-scenario PPO study: 25,024 decisions

This is a **development-pool checkpoint comparison**, not a reserved final-test result. Six independent network seeds completed under the versioned scenario plan. Each policy trained for 25,024 decisions (150,144 total), then was evaluated on 20 development deployment seeds with mirrored sides, both maps, and the planned rosters: 160 battles against each scripted personality per checkpoint. All six checkpoints remain local under ignored `runs/command_advanced_v1/`; the compact provenance artifact is `command_advanced_25k_progress_v1.json`. No new model is enabled for public live play.

| Training distribution / network seed | Balanced score | Aggressive score | Defensive score | Training wall time |
| --- | ---: | ---: | ---: | ---: |
| Fixed / 0 | 0.138 | 0.172 | 0.050 | 284 s |
| Fixed / 1 | 0.031 | 0.475 | 0.119 | 144 s |
| Fixed / 2 | 0.275 | 0.475 | 0.113 | 157 s |
| Mixed / 0 | 0.069 | 0.409 | 0.100 | 164 s |
| Mixed / 1 | 0.294 | 0.831 | 0.138 | 140 s |
| Mixed / 2 | 0.338 | 0.819 | 0.100 | 165 s |

Score is (wins + 0.5 × draws) / battles. The three training seeds vary substantially. Mixed training looks stronger against the aggressive scripted general at this checkpoint, but is still weak against the defensive one; the table does not support a universal ranking. Scenario and opponent effects, plus the small number of independent training runs, require grouped uncertainty analysis and longer checkpoints before selection. Historical PPO scores remain historical and retain their seed-overlap annotation.

The six training segments took approximately 1,054 seconds (17.6 minutes) of measured training wall time, excluding development evaluation, startup, and artifact I/O. The first run was slower than subsequent runs. The benchmark used one Torch thread on the local machine. The full episode ledgers, model checkpoints, TensorBoard logs, and evaluation battle rows remain in the ignored run directory; they are not committed as large artifacts without a distribution plan. Each milestone hash is in the compact provenance JSON.

The Laboratory loads the compact 25K artifact only when the Experiments view opens. `phase19_experiments_25k.png` is an authentic local browser capture of that view.

## Reproduce or continue

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --output-root runs/command_advanced_v1 --through 25024 --max-total-minutes 65 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 80 --eval-seeds 20 --torch-threads 1
```

The orchestrator is idempotent for completed checkpoints and refuses a changed plan hash. Continue at a higher milestone with `--through 50048` (or 100032/250048) and appropriate bounded limits; it resumes each run from its saved checkpoint and scenario ledger. The versioned plan and scenario pools must remain intact. Development scores are for choosing future checkpoints; the reserved final-test pool remains sealed.
