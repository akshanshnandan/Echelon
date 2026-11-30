# Explicit-scenario CEM continuation plan

The original five-generation CEM artifact remains historical. `evolution_v2.py` is a separate numerical-weight experiment for the same action v1 candidate policy. Fitness comes only from Command v4 battle outcomes. New training simulator seeds come from the versioned 100000–199999 training range; each seed is evaluated on both maps and both army sides. The same deterministic scenario seed 73 gives paired scenario groups across independent CEM optimization seeds 0, 1, and 2. The opponent personality and two legal rosters are drawn from the training manifest independently of the optimizer RNG.

Planned per-seed budget: 8 generations × 16 candidates × 3 simulator-seed groups × 4 map/side configurations = **1,536 simulated battles** and 128 objective evaluations. Three optimizer seeds total 4,608 training battles. Development evaluation uses the same 20 reset seeds × 2 maps × 2 rosters × 2 sides × 3 scripted opponents as the PPO study (480 battles per evolved general). Episode counts, decision counts, wall time, and objective counts are stored separately. A partially evaluated generation is not published; its spent work is counted. Generation checkpoints are JSON with numeric weights and RNG state; matching resume configuration is required.

```powershell
.venv\Scripts\python.exe -m echelon.command_research.evolution_v2 --output runs/command_cem_v2_seed0 --seed 0 --generations 8 --population 16 --elite-count 4 --seed-groups 3 --scenario-seed 73 --max-minutes 30 --max-memory-mb 2048 --max-disk-mb 80
.venv\Scripts\python.exe -m echelon.command_research.evolution_v2 --output runs/command_cem_v2_seed0 --seed 0 --generations 8 --population 16 --elite-count 4 --seed-groups 3 --scenario-seed 73 --max-minutes 30 --max-memory-mb 2048 --max-disk-mb 80 --resume
.venv\Scripts\python.exe -m echelon.command_research.evolution_v2 --output runs/command_cem_v2_seed0 --evaluate-checkpoint runs/command_cem_v2_seed0/latest.json
```

Repeat with seeds and output directories 1 and 2. The current CEM policy chooses only action v1 candidates; it does not use the group/lane action v2 experiment. Its optimizer fitness is measured on different training scenarios each generation, so raw generation fitness should not be treated as a monotone learning curve. Development trajectories and independent-agent matchups are needed to judge improvements. The reserved final pool remains sealed.
