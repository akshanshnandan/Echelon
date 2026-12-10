# Phase 38B · V2 AI intelligence and training

Field Command V2 uses the TypeScript Field V5 engine with the `stable-v1` movement revision. The Arena, online matches and this local research environment all call the same match authority. The earlier [Command v4 PPO research](../command_ppo_report.md) used a separate Python simulator and a 271-action mask. Its checkpoints and results retain their original compatibility.

## Why Aggressive won

The [Phase 38A benchmark](../phase38a/README.md) reported 97 wins in 108 Aggressive matches and provisional Elo 1702. This follow-up used an 8v8 Crossroads reference with matched Vanguard rosters, classic victory and one command every ten ticks. Each probe changes one factor, except the roster probes which introduce a pair of asymmetric rosters. Aggressive faces each of the other three handcrafted policies on both seats. The reverse leg preserves each entrant's roster, RNG seed and relative command application order. Each policy sees the same pre-command tick. The [development grid](benchmark-development.json) uses 2001–2003 and the [held-out grid](benchmark-held-out.json) uses 51001–51004. Both record individual outcomes, orders, event counts, control, casualties, morale, decision timings and verified replay digests.

| Probe | Development wins / 18 | Held-out wins / 24 |
| --- | ---: | ---: |
| Crossroads reference | 17 | 23 |
| Orchard | 16 | 18 |
| Generated forest | 17 | 21 |
| Generated river | 16 | 22 |
| Three-point control | 16 | 15 |
| Elimination | 18 | 24 |
| Decisions every 5 ticks | 18 | 24 |
| Decisions every 20 ticks | 14 | 18 |
| 4v4 | 9 | 18 |
| 15v15 | 16 | 21 |
| Aggressive Outriders vs. Bulwark | 16 | 23 |
| Aggressive Bulwark vs. Outriders | 12 | 18 |

- Aggressive won **245/288** held-out games, including **123/144** as Blue and **122/144** as Red. It won 82/96 against Balanced, 77/96 against Defensive and 86/96 against Maneuver. Defensive did best of the three opponents on this grid. Scores vary substantially within the roster, size and victory-mode probes.
- Of the 288 games, 234 ended with an army broken, 49 at the time limit and five by reaching the objective threshold. The 24/24 elimination result and the weaker three-point result suggest the classic objective rules alone do not account for the advantage. Three-point matches reached the time limit 15 times in 24 games, so their wider positioning and scoring incentives change how the policies are tested.
- In the held-out reference, Aggressive issued 633 regular orders, 206 bayonet commands and 74 cavalry charge commands. Its opponents combined for 198 regular orders, zero bayonet commands and 54 cavalry charges. Aggressive can reassign an attack to a nearby enemy, while the other policies more often wait on an existing movement order. These counts show differences in policy behavior. They do not isolate the causal effect of bayonets, attack retargeting or idle time.
- The policies receive map dimensions and objectives without terrain patches. The terrain probes capture effects of geometry on the same policies. They cannot establish whether a terrain-aware policy would use woods or river crossings better. Fixed maps use the seed for commander RNG and retain fixed deployments. Generated maps also use it for terrain. Only four held-out seeds were used, and scenarios share reference conditions and opponent matchups. Treat these counts as sensitivity results on this grid.

## Maskable PPO pilot

The [frozen plan](pilot-plan.json) specifies 2,048 decisions, network seed 38 and the final checkpoint. It samples training seeds from `[3000, 12000)`, both seats, and Balanced or Aggressive on 4v4 Crossroads. The pilot evaluates the saved and reloaded checkpoint deterministically on seeds 53001–53004, paired seats, both maps and all four handcrafted opponents. Forest, Defensive and Maneuver are outside the training distribution. An experimental uniform masked policy uses the same candidate set and decision interval. Its random draws come from a single independently seeded evaluation stream, in the published grid order. Handcrafted opponents have the same command count and cadence, with access to richer observations and abilities.

| Policy | Wins / draws / losses | Own mean control ticks | Opponent mean control ticks | Mean policy time |
| --- | ---: | ---: | ---: | ---: |
| Maskable PPO | 0 / 0 / 64 | 0.00 | 160.20 | 0.714 ms |
| Uniform masked | 0 / 0 / 64 | 2.94 | 61.77 | 0.044 ms |

The learner sent 3,780 accepted commands without a masked selection or authority rejection. Both policies lost all 16 matches per opponent and all 32 matches per map. PPO gave up substantially more objective time than the uniform reference. It completed 38 training episodes and won one. The run took 4.20 seconds for about **488 decisions/s**, including IPC, simulation and updates but excluding worker startup and checkpoint I/O. Policy time measures Python action selection only. Measurements are from Windows 11, Intel Core Ultra 7 155H, Node 24.15, Python 3.14, Gymnasium 1.4.0, PyTorch 2.15.0 and sb3-contrib 2.9.2. Evaluation took 16.02 seconds including replay verification for all 128 matches. Both a separate evaluation of the saved checkpoint and a fresh training run reproduced all 128 evaluation digests.

> **Correction (2026-12-09).** Only the saved-checkpoint re-evaluation (128/128 digests) has a surviving artifact. No output of the fresh training run was kept, and the pilot checkpoint is not distributed, so that part of the claim cannot be checked without retraining. Some Crossroads seeds replay identically, so the 64 PPO games contain 56 distinct games: 0/64 is 0/56 distinct. See the [claims audit](../workstreams/c-ai-claims.md) (D2, D4).

[Full pilot results and provenance](pilot-results.json) · [Verified pilot replay](pilot-replay.json) · [Developer SDK](SDK.md)

The local Arena displays the offline pilot separately from handcrafted standings. It runs only the registered handcrafted competitors. Reproduce the checkpoint locally from the fixed configuration. Its SHA-256 and the manifest SHA-256 are in the pilot artifact. The checkpoint is a trusted local SB3 archive and is not distributed or accepted by the Arena.

Next evaluate candidate quality before spending more compute. Compare persistent objective orders, range-aware attacks and selected ability candidates with the same observation and action budgets. Consider an untrained neural initialization reference and multiple independent training runs. Freeze the choices before opening a new evaluation pool. Neither held-out grid in this report should be reused for tuning.
