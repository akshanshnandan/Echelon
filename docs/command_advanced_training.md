# Advanced Command PPO training protocol

The [pinned experiment plan](command_advanced_experiments_v1.json) specifies six runs: fixed balanced and balanced/aggressive/defensive mixture, each with network seeds 0, 1, and 2. All use the same independent scenario seed 73 and the [training-v2 manifest](command_scenario_pools_v2.json). Maps, sides, and both friendly/enemy rosters vary by episode. Checkpoints are targeted near 25K, 50K, 100K, and 250K decisions, rounded to the trainer's 64-step rollout boundary. Each milestone is evaluated against three scripted personalities on the development pool only. The reserved final pool is sealed.

Run or resume the bounded sequence with one command:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.orchestrate --output-root runs/command_advanced_v1 --through 25024 --max-total-minutes 65 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 80 --eval-seeds 20 --torch-threads 1
```

Reissue the exact command after interruption. The plan SHA-256, episode ledger, training metadata, immutable milestone checkpoints, and development evaluation hashes prevent duplicated or mismatched work. A stopped run retains its latest checkpoint and consumes the next unused scenario index on continuation. The orchestrator writes `orchestrator_progress.json`. To pursue later milestones, change only `--through` to 50048, 100032, or 250048 and choose a suitable total runtime cap. Output under `runs/` is ignored by Git until an explicit model distribution decision is made.

The local 1,024-decision corrected pilot took 16.10 seconds of measured training time with one Torch CPU thread and completed 61 episodes. A 25K run may take several minutes plus development evaluation; actual throughput and resource use are recorded per run. The pilot changed parameters, reloaded with identical deterministic prediction, and recorded zero invalid actions. These are infrastructure checks, not evidence of stronger play. Development scores from the longer jobs will be reported only after the runs finish and their artifacts are validated.
