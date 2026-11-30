# Controlled Command reward-shaping study

The three-seed mixed-opponent sparse-reward PPO runs remained weak or regressed through 50K decisions, and early 100K development evaluations show continued opponent sensitivity. This motivates an **experimental** potential-based reward variant while retaining the original sparse reward v1 as the default. Combat, observations, candidate actions, and scripted opponents remain Command v4 / observation v1 / action v1.

At each legal agent decision, reward v2 uses

`r₂ = r₁ + 0.2 × (0.99 × Φ(next) − Φ(current))`.

`r₁` is the original terminal win/loss/draw reward and zero at nonterminal decisions. The bounded army-relative potential `Φ` is 0.5 times objective-control advantage plus 0.3 times mean normalized formation-health advantage plus 0.2 times mean normalized formation-morale advantage. Health is normalized by each formation type's initial maximum, morale by 100, and eliminated formations contribute zero morale. Terminal potential is zero. The `0.99` factor matches the PPO decision discount. Invalid actions retain the original zero reward and do not advance simulation. This is a learning-signal experiment, not a combat rule change or a claim of interpretability.

The versioned [plan](command_reward_shaping_experiments_v1.json) uses the same three network seeds, scenario-selection seed 73, mixed opponent distribution, MLP, action v1, and 25,024/50,048 decision milestones as the sparse comparison. Scenario assignments are explicit and disjoint from development and reserved-final pools. Episodes can terminate at different points under the two rewards, so later scenario index alignment is not guaranteed even with the same allocation generator. Checkpoint selection and evaluation use the existing development grid only; the reserved final pool remains sealed.

The experiment is bounded and resumable with the standard orchestrator:

```powershell
.venv\Scripts\python.exe -m echelon.command_research.orchestrate --plan docs/command_reward_shaping_experiments_v1.json --output-root runs/command_reward_shaping_v2 --through 50048 --max-total-minutes 45 --max-stage-minutes 12 --max-memory-mb 4096 --max-disk-mb 160 --eval-seeds 20 --torch-threads 1
.venv\Scripts\python.exe -m echelon.command_research.export_curves --run-root runs/command_reward_shaping_v2 --output docs/command_reward_shaping_curves_v1.json
```

All three training and development evaluations completed. The [results report](command_reward_shaping_report_v1.md) and [versioned curves](command_reward_shaping_curves_v1.json) preserve the negative development result alongside the sparse runs. This study is not enabled for live play.

An initial local `runs/command_reward_shaping_v1` attempt reached one 25,024-decision checkpoint, but its trainer recorded terminal reward rather than the sum of rewards across each episode. That attempt was stopped and its ignored local artifacts retained. The `v2` output root starts fresh with full episode-return accounting; only this rerun is eligible for the controlled comparison.
