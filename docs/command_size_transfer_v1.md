# Experimental 4v4-to-8v8 transfer

This is a development out-of-distribution check, not a claim that the 4v4 policies support field battles. Two action-v1 50K PPO checkpoints selected on 4v4 development evidence were evaluated without further training on matched 4v4 controls and 8v8 field battles. Both maps, two legal roster compositions, mirrored army assignments, three scripted opponent personalities, and five explicit simulator seeds were used. The new simulator seeds start at 300000 and are disjoint from the versioned training, development, and sealed reserved-final ranges. A seed contributes eight battles per size, model, and opponent.

The evaluation is deterministic and uses the same observation/action v1 encoding and one command opportunity per 30 ticks. A field-sized observation can be formed, but that does not imply the policy learned to handle eight formations. The 4v4 controls and 8v8 tests use the same simulator seed numbers; battlefield size and roster differ, so paired differences are scenario-grouped diagnostics rather than isolated causal effects of size.

The two checkpoints played 480 battles and made 16,041 decisions in 137.9 seconds of summed evaluation time, with zero invalid actions. Scores are wins plus half draws. The 95% paired intervals resample the five simulator seeds, so they are wide and do not account for training-run variation; these are single development-selected checkpoints.

| 50K policy | Scripted opponent | 4v4 score | 8v8 score | 8v8 minus 4v4 (95% seed interval) |
| --- | --- | ---: | ---: | ---: |
| Fixed seed 1 | Balanced | 50.0% | 0.0% | −50.0 points (−50.0 to −50.0) |
| Fixed seed 1 | Aggressive | 25.0% | 10.0% | −15.0 (−35.0 to +5.0) |
| Fixed seed 1 | Defensive | 2.5% | 0.0% | −2.5 (−7.5 to 0.0) |
| Mixed seed 1 | Balanced | 32.5% | 2.5% | −30.0 (−40.0 to −25.0) |
| Mixed seed 1 | Aggressive | 40.0% | 30.0% | −10.0 (−25.0 to +5.0) |
| Mixed seed 1 | Defensive | 20.0% | 2.5% | −17.5 (−35.0 to −5.0) |

The direct transfer is poor, especially against balanced and defensive generals. The fixed policy's 8v8 balanced score was zero in all five seed groups. The five-seed design cannot establish the cause; size, force composition, and battlefield dimensions all change together. Size-specific training or a curriculum is needed before claiming field support. The earlier 4v4 development scores differ from these 4v4 controls because the simulator seeds and roster set differ.

`command_size_transfer_v1.json` contains checkpoint hashes, all six paired comparisons, seed-grouped intervals, measured wall time, and every one of the 480 battle rows. The detailed local per-condition files remain in ignored `runs/size_transfer_v1/`. Reproduce with:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.size_transfer --checkpoint runs/command_advanced_v1/command-ppo-fixed-seed1-v2/milestone_50048.zip --size field --seeds 5 --opponent balanced --output runs/size_transfer_v1/fixed-field-balanced.json
.venv\Scripts\python.exe -m echelon.command_research.summarize_size_transfer --run-root runs/size_transfer_v1 --seeds 5 --output docs/command_size_transfer_v1.json
```

Repeat the first command for `fixed` and `mixed`, `skirmish` and `field`, and `balanced`, `aggressive`, and `defensive` before summarizing. The summarizer verifies all expected map, roster, side, and seed combinations and rejects incomplete or mismatched files. Field-sized learned-agent live play remains disabled pending size-specific training and a separate validation gate. No reserved-final scenario was opened.
