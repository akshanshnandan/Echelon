import json
import unittest

import numpy as np

from echelon.field_learning import mixed_experiment as experiment

# Pools that already exist: Phase 38C training/development/held-out, Workstream C evaluations, Arena practice.
EXISTING = [range(60000, 80000), range(81001, 81004), range(90001, 90009), range(90101, 90109), range(1000, 2000)]


class MixedExperimentPlan(unittest.TestCase):
    def test_pools_are_fresh_disjoint_and_below_reserved_ranges(self):
        training = range(*experiment.TRAINING_SEEDS)
        pools = [set(training), set(experiment.DEVELOPMENT_SEEDS), set(experiment.TEST_SEEDS)]
        for index, pool in enumerate(pools):
            self.assertLess(max(pool), experiment.RESERVED_FLOOR)
            for other in pools[index + 1:]:
                self.assertFalse(pool & other)
            for existing in EXISTING:
                self.assertFalse(pool & set(existing))

    def test_control_arm_reproduces_the_original_distribution(self):
        rng = np.random.default_rng(1)
        for _ in range(200):
            scenario = experiment.sample_scenario(rng, "control")
            self.assertEqual((scenario["size"], scenario["roster"], scenario["opponentRoster"], scenario["map"]),
                             (4, "Vanguard", "Vanguard", "crossroads"))
            self.assertTrue(scenario["shaping"])
            self.assertIn(scenario["seed"], range(*experiment.TRAINING_SEEDS))

    def test_mixed_arm_covers_rosters_and_sizes_deterministically(self):
        draw = lambda: [experiment.sample_scenario(rng, "mixed") for _ in range(600)]
        rng = np.random.default_rng(7)
        first = draw()
        rng = np.random.default_rng(7)
        self.assertEqual(first, draw())
        self.assertEqual({s["size"] for s in first}, {4, 8})
        self.assertEqual({s["roster"] for s in first}, set(experiment.ROSTERS))
        self.assertEqual({s["opponentRoster"] for s in first}, set(experiment.ROSTERS))
        self.assertEqual({s["opponent"] for s in first}, set(experiment.OPPONENTS))
        self.assertTrue(all(s["seed"] in range(*experiment.TRAINING_SEEDS) for s in first))
        with self.assertRaises(ValueError):
            experiment.sample_scenario(rng, "other")

    def test_grids_use_only_their_pool_and_cover_every_configuration(self):
        development, test = experiment.grid(experiment.DEVELOPMENT_SEEDS), experiment.grid(experiment.TEST_SEEDS)
        self.assertEqual(len(development), 3 * (2 + 4) * 4 * 2)
        self.assertEqual(len(test), 3 * (2 + 8) * 4 * 2)
        self.assertEqual({s["seed"] for s in development}, set(experiment.DEVELOPMENT_SEEDS))
        self.assertEqual({s["seed"] for s in test}, set(experiment.TEST_SEEDS))
        for rows in (development, test):
            self.assertEqual({(s["size"], s["roster"], s["opponentRoster"]) for s in rows}, set(experiment.CONFIGURATIONS))
            self.assertEqual(len({json.dumps(s, sort_keys=True) for s in rows}), len(rows))

    def test_plan_matches_the_phase38c_hyperparameters(self):
        plan = json.loads((experiment.ROOT / "docs/phase38c/plan.json").read_text(encoding="utf-8-sig"))
        self.assertEqual(plan["ppo"], experiment.PPO)
        self.assertEqual(plan["protocol"], experiment.PROTOCOL)

    def test_replicate_one_is_the_published_m_c2_run(self):
        self.assertEqual(experiment.REPLICATES[1], {"networkSeed": experiment.NETWORK_SEED, "testSeeds": experiment.TEST_SEEDS})
        frozen = json.loads((experiment.ROOT / "docs/workstreams/c-ai-mc2-freeze.json").read_text(encoding="utf-8"))
        self.assertEqual(experiment.test_pool(frozen), experiment.TEST_SEEDS)

    def test_replicate_pools_are_fresh_and_never_cross(self):
        second = experiment.REPLICATES[2]
        self.assertNotEqual(second["networkSeed"], experiment.NETWORK_SEED)
        pool = set(second["testSeeds"])
        self.assertLess(max(pool), experiment.RESERVED_FLOOR)
        for other in (set(range(*experiment.TRAINING_SEEDS)), set(experiment.DEVELOPMENT_SEEDS), set(experiment.TEST_SEEDS)):
            self.assertFalse(pool & other)
        for existing in EXISTING:
            self.assertFalse(pool & set(existing))
        self.assertEqual(experiment.test_pool({"seeds": list(second["testSeeds"]), "replicate": 2}), second["testSeeds"])
        for wrong in ({"seeds": list(second["testSeeds"])}, {"seeds": list(experiment.TEST_SEEDS), "replicate": 2},
                      {"seeds": [150201], "replicate": 2}, {"seeds": list(second["testSeeds"]), "replicate": 3}):
            with self.assertRaises(RuntimeError):
                experiment.test_pool(wrong)


if __name__ == "__main__":
    unittest.main()
