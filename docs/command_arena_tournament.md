# Command AI Arena and development tournaments

The [two-agent runner](../echelon/command_research/arena.py) advances Command v4 without a clock, renderer, or HTTP. Agent adapters declare a unique identifier, algorithm, ruleset, observation/action versions, supported sizes, deterministic evaluation behavior, and limitations. Scripted CommandGeneral, the numeric CEM candidate policy, and trusted local MaskablePPO checkpoints can compete in either orientation. Both sides receive an opportunity every 30 ticks; candidate policies issue at most one command while a scripted general can issue several. The runner records decision counts, command counts, and inference timing.

Version 5 recordings contain both agents' ordered authoritative commands, checkpoints, events, and final state. The lightweight [verifier](../echelon/arena_recording.py) reconstructs the battle without loading either model. Version 3 and 4 verification remains unchanged. The browser opens a [representative recorded duel](../web/public/research/balanced_vs_cem.json) and plays saved states; it does not simulate combat or run PyTorch. [Arena screenshot](phase18_arena.png).

## Development round robin

The [scripted/CEM JSON](command_tournament_dev_v1.json) and [CSV](command_tournament_dev_v1.csv) contain 192 battles among balanced, aggressive, defensive, and CEM. The [mixed JSON](command_tournament_mixed_dev_v1.json) and [CSV](command_tournament_mixed_dev_v1.csv) contain 320 battles among balanced, defensive, CEM, PPO-A seed 0, and PPO-B seed 1. Each pair plays 32 matched battles: four deployment seeds, both maps, two rosters, and both side assignments. Seeds 0–3 are a subset of the development pool. Scores below are row-agent scores against the column agent from the mixed run.

| Agent | Balanced | Defensive | CEM | PPO-A0 | PPO-B1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Balanced | — | 26.6% | 75.0% | 75.0% | 65.6% |
| Defensive | 73.4% | — | 65.6% | 87.5% | 78.1% |
| CEM | 25.0% | 34.4% | — | 75.0% | 68.8% |
| PPO-A0 | 25.0% | 12.5% | 25.0% | — | 100.0% |
| PPO-B1 | 34.4% | 21.9% | 31.3% | 0.0% | — |

PPO-A0 won every direct match with PPO-B1 here despite PPO-B1's higher score against balanced in the separate 160-battle evaluation. This demonstrates matchup dependence; it does not establish a general ordering. The two PPO checkpoints were selected from development results for illustration. No Elo score is reported because this small, selected development pool does not justify a universal rating. Matrix cells in JSON include seed-group bootstrap intervals, map splits, objective outcomes, and average duration; battle rows include routing and latency. These are 4v4 Command v4 comparisons only.

Reproduce the scripted/CEM tournament in one command:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.tournament --agents balanced aggressive defensive cem --seeds 4 --output docs/command_tournament_dev_v1.json --record-dir runs/arena_replays
```

Reproduce the mixed one with trusted local checkpoints, if available:

```powershell
.\.venv\Scripts\python.exe -m echelon.command_research.tournament --agents balanced defensive cem ppo_a0 ppo_b1 --ppo ppo_a0=runs/command_ppo_a8k_seed0/train_final.zip --ppo ppo_b1=runs/command_ppo_b8k_seed1/train_final.zip --seeds 4 --output docs/command_tournament_mixed_dev_v1.json
```

The web service has no tournament endpoint. Static research artifacts and verified recordings keep public request cost bounded. Live trained-model inference remains unavailable until a lightweight export and parity/resource tests are completed. The Arena currently offers archived battles and validated playback, not arbitrary model pair execution.
