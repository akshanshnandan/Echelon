# Field Command v3 Arena development benchmark

144 battles on 4, 8, 15 formation limits. Development seeds 1000, 1001. Each pair played on both maps with mirrored legs.

| General | Wins | Draws | Losses | Score | Provisional Elo | Objective seconds / match | Commands / match | Final fit morale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| scripted | 71 | 0 | 1 | 98.6% | 1729 | 43.5 | 165.5 | 78.5 |
| random | 7 | 0 | 65 | 9.7% | 1298 | 3.1 | 54.5 | 63.4 |
| objective | 24 | 0 | 48 | 33.3% | 1420 | 11.7 | 25.4 | 62.2 |
| utility | 42 | 0 | 30 | 58.3% | 1553 | 13.8 | 48.9 | 73.0 |

## Matchup scores

| General | scripted | random | objective | utility |
| --- | ---: | ---: | ---: | ---: |
| scripted | - | 100.0% | 100.0% | 95.8% |
| random | 0.0% | - | 12.5% | 16.7% |
| objective | 0.0% | 87.5% | - | 12.5% |
| utility | 4.2% | 83.3% | 87.5% | - |

Headless performance was 34,268 simulation ticks/s and 46.1 battles/s. This includes policies, metrics and digest generation and excludes artifact writes.

Scores count a win as one and a draw as half. The scripted adapter uses its native cadence and can update several units at once. Elo describes these development matches only.

## Interpretation

The scripted general won 71 of 72 battles and logged about 166 changed queues per match. The utility general scored 58.3% overall and 87.5% against the objective general under the same one-action cadence. The objective general averaged 11.7 uncontested seconds per match while the utility general averaged 13.8. These describe measurable differences in this grid. They do not identify why any single decision was chosen or separate policy quality from action-space and order-budget effects.

The pilot used two development seeds, two maps, one preset pairing, three formation limits and paired sides. No reserved matches were played. Timing is a local Node 24 Windows measurement with optional frame capture disabled. It measures in-process simulation, policy selection, analysis and hashing. It excludes artifact writes and Vite startup. All 144 match digests matched a second launch. One detailed recording was also verified and expanded to display frames with the CLI.

Run commands and protocol details are in the [Arena documentation](README.md). The [compact benchmark JSON](pilot.json) includes per-match metrics and digests. Full decision and event logs are generated locally under the run directory.
