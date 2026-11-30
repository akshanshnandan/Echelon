from echelon.command_research.evolution import FEATURES, evolve, select_action
from echelon.command_research.env import CommandEnv


def test_evolved_candidate_is_legal():
    env = CommandEnv()
    env.reset(seed=2)
    action = select_action(env, [0.0] * len(FEATURES))
    assert env.action_masks()[action]


def test_cem_uses_battle_fitness_and_resumes_reproducibly(tmp_path):
    args = dict(seed=7, population=4, elite_count=2, scenario_seeds=1, max_minutes=2)
    first = evolve(output=tmp_path / "split", generations=1, **args)
    resumed = evolve(output=tmp_path / "split", generations=1,
                     resume=tmp_path / "split" / "latest.json", **args)
    continuous = evolve(output=tmp_path / "continuous", generations=2, **args)
    assert first["completed_generations"] == 1
    assert resumed["completed_generations"] == continuous["completed_generations"] == 2
    assert resumed["best"] == continuous["best"]
    assert resumed["history"] == continuous["history"]
    assert resumed["rng_state"] == continuous["rng_state"]
    assert resumed["episodes_this_invocation"] == 32
    assert resumed["decisions_this_invocation"] > 0
