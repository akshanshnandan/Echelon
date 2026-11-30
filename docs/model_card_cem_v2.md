# Command CEM v2 · three optimizer seeds

**Status:** trained and development-evaluated; numerical weights are published in `command_cem_v2_development_v1.json`. No live public inference is enabled. Command v4, observation/action v1, 4v4 skirmishes only.

CEM optimizes nine linear candidate-scoring weights using simulated battle outcomes. Each of three independent optimizer seeds completed eight generations, 16 candidates per generation, three training simulator seeds per generation, and both maps and sides per seed. This totals 4,608 training battles, 384 objective evaluations, and 140,507 decisions. The optimizer resumes from numeric JSON checkpoints with RNG state; a partially evaluated generation is excluded from selection and its work is recorded.

Development evaluation used 20 deployment seeds, both maps, two rosters, both sides, and all three scripted opponent personalities. Mean score across optimizer seeds was 23.3% against balanced (95% hierarchical interval 12.9–31.7%), 42.2% against aggressive (35.4–47.4%), and 14.4% against defensive (9.2–21.7%). See `command_cem_v2_report.md` for per-run results and exact commands.

The method is a distinct optimizer from PPO, but both use the same candidate action v1 menu here. These results do not establish a strong general-purpose policy or support for larger battles. Fitness scenarios change each generation, so raw generation scores are not a monotone learning curve. The reserved final-test pool remains unopened.
