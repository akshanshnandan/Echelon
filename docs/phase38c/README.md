# Phase 38C · Learning which orders to give

The 100,000-decision material-reward PPO general won **70 of 72** held-out 4v4 evaluation battles against Echelon's four handcrafted generals (**62 of 64 distinct games**; seeds 81001 and 81003 produce identical games on fixed Crossroads). A separate imitation-initialized PPO policy won **60 of 72** (55 of 66 distinct), compared with **48 of 72** (46 of 66 distinct) for the heuristic that provided its training labels. The game engine, authority and victory conditions were unchanged.

[Developer SDK and commands](SDK.md) · [Checkpoints and hashes](model-manifest.json) · [Development matches](development.jsonl) · [Held-out matches](held-out.jsonl) · [Learning curve](learning-curve.svg) · [CSV](learning-curve.csv) · [Training metrics](training-curves.json)

## What the first PPO pilot did

The Phase 38B pilot accepted all 3,780 learner commands and lost all 64 held-out games while accumulating zero objective ticks. Its learner issued 2,947 movement or attack orders and 833 holds. In the [archived example](../phase38b/pilot-replay.json), Blue issued 58 commands. It replaced a movement order still more than three map units from its destination 23 times, reversed its direction relative to the preceding destination 13 times and used Hold 14 times. Seven orders sent units back toward their deployment side. Blue held the point for zero ticks, while Red held it for 187. The [replay diagnostic](pilot-diagnosis.json) reconstructs the actual pre-command state.

- The old policy could abandon useful movement early, target the nearest enemy from across the map and stop as soon as a formation had an order. A legal mask alone did not distinguish productive commands from premature or redundant ones. The old encoding omitted facing, order destination and terrain. The structured menu uses those signals where applicable, and the observation ablation separately tests the effect of adding them to the model input.
- The terminal reward was delayed and the control term only changed during uncontested occupation. Neither gives immediate feedback during a contested approach. The material-shaping experiment tests whether feedback on actual personnel losses helps. Both sparse and shaped policies can still learn to stop issuing useful commands.
- Command decoding, ownership, masks, termination and replay reconstruction passed validation. The original pilot's behavior does not establish an environment bug. Its 2,048 decisions were too few to separate the contribution of action design from exploration, credit assignment and training budget. Increasing PPO to 10,000 decisions with the new menu alone produced a deterministic policy that always passed in development. Sampling from that same checkpoint instead yielded seven wins. The policy distribution retained viable actions even when its highest-probability choice was unproductive.

## Development experiments

Every row uses the same 32 side-swapped 4v4 matches on Crossroads and Orchard Vale. Training uses Crossroads with seeds 62000–68999, continuation uses 69000–69999, and imitation uses 60000–61999. Development uses 71001–71002. The warm start uses 6,000 demonstrations, including states visited after 20% random behavior actions, followed by 10,000 reinforcement-learning decisions for the fine-tuned checkpoint. The heuristic chooses one scored candidate. The imitation learner predicts that choice during supervision. After supervision the learned model sees only the numerical observation and legality mask.

| Selector or checkpoint | Wins / 32 | Mean own control ticks |
| --- | ---: | ---: |
| Uniform structured candidates | 9 | 10.00 |
| Handcrafted candidate scoring | 14 | 10.50 |
| Untrained network, greedy | 0 | 20.34 |
| PPO 10k, full features, greedy | 0 | 0.00 |
| Same PPO 10k, seeded sampling | 7 | 8.50 |
| PPO 10k, added features zeroed | 5 | 6.56 |
| PPO 10k, material reward | 4 | 25.62 |
| PPO 50k, continued material reward | 2 | 1.59 |
| PPO 100k, continued material reward | 29 | 2.91 |
| PPO 200k, continued material reward | 8 | 1.84 |
| PPO 350k, continued material reward | 3 | 1.69 |
| PPO 500k, continued material reward | 26 | 4.28 |
| Imitation only | 17 | 10.56 |
| Imitation plus PPO 10k | 17 | 2.75 |

The material variant cleared the 100k gate on development objective control. At 100k it then beat the candidate heuristic on development wins, triggering the planned 500k continuation. From 100k to 200k, pass went from 533 of 1,478 decisions to 1,693 of 2,478, and wins regressed from 29 to 8. The material-reward checkpoints are reported as a trajectory, including regressions. The observation result applies to this architecture and seed. The additional inputs did not help the tested from-scratch greedy policy. That does not establish that terrain or facing are unhelpful in general. Untrained greedy selection accumulated more objective time than several winning policies, illustrating why control and wins both matter.

## Held-out results

The held-out grid uses 81001–81003, both player positions and three maps. Crossroads appeared in training. Generated Forest and River did not. The table shows wins against each handcrafted general, out of 18, and wins across all four, out of 72. Both random selectors use uniform sampling within their own mask. The structured and old menus were compared on the same scenarios. The two newer trained checkpoints and the scripted candidate references also played the three reference opponents on the same mirrored grid.

| Selector | Balanced | Aggressive | Defensive | Maneuver | Handcrafted total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Legacy uniform mask | 2 | 0 | 0 | 1 | **3 / 72** |
| Uniform structured candidates | 3 | 0 | 0 | 4 | **7 / 72** |
| Handcrafted candidate scoring | 13 | 6 | 13 | 16 | **48 / 72** |
| Imitation only | 15 | 6 | 12 | 15 | **48 / 72** |
| Imitation plus PPO 10k | 16 | 8 | 18 | 18 | **60 / 72** |
| Material reward PPO 100k | 18 | 17 | 18 | 17 | **70 / 72** |
| Material reward PPO 500k | 18 | 13 | 16 | 14 | **61 / 72** |

> **Correction (2026-12-09).** The totals above count evaluation battles. On the fixed Crossroads map, seeds 81001 and 81003 produce byte-identical games (same replay digest) for every deterministic selector, so some battles are counted twice. Counting each distinct game once: 100k **62/64**, 500k **53/64**, imitation plus PPO 10k **55/66**, imitation only **44/66**, heuristic candidate scoring **46/66**. The uniform selectors are random, so their 72 games are distinct. The artifacts are unchanged; see the [claims audit](../workstreams/c-ai-claims.md) (D1).

Against the old uniform, structured uniform and heuristic candidate opponents, the imitation-plus-PPO policy won **18/18**, **18/18** and **13/18** respectively. The imitation-only model won **18/18**, **18/18** and **12/18**. Imitation plus PPO won 29/36 as Blue and 31/36 as Red against the four handcrafted generals. It went 18/24 at Crossroads, 20/24 in Forest and 22/24 at River. The 100k checkpoint scored 35/36 on each side and 24/24 (16/16 distinct games), 23/24 and 23/24 on those maps, respectively. These are paired scenario results with only three held-out seeds and one trained seed. They do not establish performance on asymmetric rosters, larger armies, other victory modes, multiplayer or human opponents.

| Selector vs. handcrafted | Mean own / enemy control ticks | Mean surviving active formations | Accepted / opportunities | Movement replacements | Mean selection time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Legacy uniform mask | 0.62 / 64.06 | 0.24 | 4,002 / 4,343 | ? | 0.073 ms |
| Uniform structured candidates | 3.42 / 72.49 | 0.88 | 2,551 / 4,625 | 614 | 0.065 ms |
| Handcrafted candidate scoring | 5.57 / 25.07 | 2.11 | 3,111 / 3,986 | 999 | 0.001 ms |
| Imitation only | 4.01 / 25.93 | 2.19 | 3,367 / 4,123 | 1042 | 1.109 ms |
| Imitation plus PPO 10k | 2.44 / 25.49 | 2.82 | 3,152 / 3,768 | 1038 | 1.118 ms |
| Material reward PPO 100k | 4.06 / 14.61 | 2.88 | 2,462 / 3,506 | 839 | 0.603 ms |
| Material reward PPO 500k | 4.60 / 60.65 | 2.78 | 1,652 / 3,694 | 498 | 0.652 ms |

A replacement counts a command that supersedes an order with more than three map units still to travel. It includes tactical holds and ability orders, so it does not measure waste by itself. Selection timing begins after the worker produces the observation and mask. The heuristic's tiny Python time measures retrieval of a precomputed index. Figures exclude TypeScript candidate generation and replay verification. The machine used Windows 11, Intel Core Ultra 7 155H, Node 24.15.0 and PyTorch 2.15.0 CPU. The focal selectors produced 0 masked selections or authority rejections across these held-out matches against handcrafted opponents.

## Watch and reproduce

[Unedited 20-second gameplay excerpt](candidate-gameplay.mp4) · [Development replay](showcase.json) · [Held-out imitation replay](held-out-replay.json) · [100k held-out replay](material-replay.json)

The clip is a fixed-camera 1080p, 30 FPS excerpt at simulation speed from a real development win against Defensive, with the trained candidate policy on Blue. It shows both armies contesting Crossroads and uses the existing sprite and event renderer. It is silent. The full match is replayable. A separate evaluation reproduced all 126 held-out digests for the imitation-plus-PPO 10k checkpoint. (Correction, 2026-12-09: this sentence previously said "the selected checkpoint". No full held-out recheck was saved for the selected 100k checkpoint; its archived replay verifies, and its ONNX export reproduces all 32 development digests, see [the Workstream C report](../workstreams/c-ai.md).) The local V2 Arena's **Watch trained candidate policy** button opens the verified recording and displays accepted commands. It does not load a checkpoint. A future local inference integration can reuse the persistent worker and fixed action IDs. It should profile model inference, validate version and checkpoint hashes and keep submitted moves on the existing authority path. Production does not accept models or code.

The model archives are small, selected research checkpoints. Periodic intermediate files and full training traces stay under the output directory. The [SDK](SDK.md) lists reproduction and evaluation commands. Preserve the held-out pool for reporting and choose a fresh pool for any subsequent tuning.

## Interrupted-work recovery

The local training logs and saved archives confirm that the planned 10k, 100k and 500k stages completed. The 500k log records `steps: 500000`, a matching SHA-256 of the frozen plan, a final checkpoint and a development evaluation. Its held-out evaluation also completed. No training process needs resuming. The interruption occurred before the report and selected artifacts were assembled. The report above was reconstructed from the saved local outputs, without new training or use of reserved scenarios for tuning.

The 100k checkpoint was selected using the development gate in the frozen [plan](plan.json). The 500k continuation is an observed regression on this small held-out grid: 61/72 against handcrafted generals (53/64 distinct games), compared with 70/72 (62/64 distinct) at 100k. The 81001–81003 held-out pool has been opened and must not guide further training choices. Use a fresh, separately frozen pool for later final claims.

The eight archives in [the manifest](model-manifest.json) are the compact checkpoints needed to reproduce the compared variants. Full training traces, periodic checkpoints and roughly 134 MB of capture frames remain in the ignored local `runs/` directory in `Echelon-arena-candidates`; they are intentionally excluded from Git. [Report assembly script](../../scripts/assemble_candidate_report.py) rebuilds the tables, curves, manifest and selected archives from those local runs. This recovery branch is experimental and is not deployed or merged.
