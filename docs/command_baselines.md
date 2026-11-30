# Command v4 development baselines

Run `python -m echelon.command_research.baselines --seeds 20 --output docs/command_baselines_dev_v1.json` to reproduce the archived 960-battle diagnostic. It evaluates six policies against the existing balanced v4 general. Scenario seeds 0–19 are **development-only**. Every seed is crossed with Blue/Red, Open Field/Ridge and Forest, and two legal 4v4 rosters (balanced and two-infantry/two-cavalry). All policies receive a decision opportunity every 30 simulation ticks. Candidate policies select at most one command each; existing scripted generals can issue multiple commands at an opportunity. The artifact records those command counts, full outcomes, objective timers, battle duration, invalid actions, wall time, and throughput.

| Policy | Wins/draws/losses | Score | 95% seed-group bootstrap interval | Mean commands | Mean ticks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Uniform masked random | 8/2/150 | 5.6% | 3.1–8.8% | 15.8 | 492 |
| Weighted random | 17/1/142 | 10.9% | 6.9–15.0% | 14.8 | 462 |
| Candidate heuristic | 22/0/138 | 13.8% | 10.0–17.5% | 14.7 | 538 |
| Balanced CommandGeneral | 70/20/70 | 50.0% | 50.0–50.0% | 14.7 | 338 |
| Aggressive CommandGeneral | 34/2/124 | 21.9% | 16.3–27.2% | 15.6 | 407 |
| Defensive CommandGeneral | 124/4/32 | 78.8% | 73.8–83.8% | 15.3 | 336 |

Score is `(wins + 0.5 × draws) / 160`. The interval resamples 20 deployment seeds, retaining all eight assignments per seed. Balanced against balanced is symmetric by construction, so its interval is exactly 50%. No candidate policy selected an invalid action. The six policies played 411,734 total ticks; measured aggregate throughput was about 14,600 ticks/s in the local sequential run, including policy selection and excluding environment construction. Wall times vary by machine and should not be compared as policy quality.

This is a benchmark against one scripted opponent, not a tournament or final test. The candidate action limit differs from the scripted generals' multi-order opportunities, so score differences are not isolated algorithm effects. Candidate heuristic is intentionally simple and underperforms the scripted general. No learned Command policy or generalization result is claimed. The full JSON is the source of truth for the table and should drive later visualization.
