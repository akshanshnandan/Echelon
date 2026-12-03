# Field Command v3 development benchmark

The [structured tournament data](benchmark.json) contains all 528 match summaries and verification digests. Seeds 1000–1003 run on Crossroads and Orchard Vale at 4, 8 and 15 formations per side. Each pairing uses two legs with mirrored deployments.

## Equal action budget

| General | Wins | Draws | Losses | Score | Seed range | Provisional Elo | Objective sec/match | Mean cost per choice |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| Formation coordination | 123 | 1 | 68 | 64.3% | 56.3–69.8% | 1558 | 13.7 | 2.02 ms |
| Tactical utility | 113 | 1 | 78 | 59.1% | 37.5–69.8% | 1544 | 25.0 | 1.33 ms |
| Bounded lookahead | 107 | 0 | 85 | 55.7% | 43.8–72.9% | 1564 | 15.7 | 1.65 ms |
| Hybrid planning | 105 | 0 | 87 | 54.7% | 37.5–70.8% | 1521 | 14.6 | 1.97 ms |
| Objective strategy | 31 | 0 | 161 | 16.1% | 0–33.3% | 1313 | 2.2 | 1.70 ms |

Blue won 220, Red won 259, and one match was drawn. Formation coordination scored highest overall, while tactical utility accumulated the most objective time. The provisional Elo update depends on pair order and gives bounded lookahead the highest rating in this run. The seed ranges show substantial overlap across all four stronger policies. This grid contains too few independent seeds to establish a stable ranking beyond these development scenarios.

## Native reference

The unrestricted scripted commander won all 48 matches against hybrid planning, 24 on each side. It changed about 247 formation orders per match compared with about 35 for hybrid. Their decisions and action budgets differ. These results have their own ratings and no effect on equal-budget standings.

## Throughput

The equal-budget group simulated 495,152 ticks at about 1,569 ticks/s. The separate native group simulated 44,809 ticks at about 311 ticks/s. The run shared the development machine with other validation processes, so timing measures this run and should not be treated as a controlled hardware comparison. Hardware was an Intel Core Ultra 7 155H. The bridge smoke test separately measured about 637 ticks/s including JSON serialization and Python communication for a short three-environment rollout.

The [Arena methodology](INTEGRATION.md) explains decision cadence, score components, deployment mirroring and the retained reserved scenarios.
