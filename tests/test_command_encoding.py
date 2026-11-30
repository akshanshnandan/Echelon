"""Frozen Command observation/action v1 bytes for checkpoint compatibility."""
import hashlib
import subprocess
import sys

import pytest

from echelon.command_research.baselines import ROSTERS
from echelon.command_research.encoding import apply_action, legal_mask, observe
from echelon.command_research.env import CommandEnv
from echelon.command_research import CommandEnv as PublicCommandEnv


@pytest.mark.parametrize("seed,map_name,army,roster_index,initial_hash,post_hash", [
    (42, "open_field", "Blue", 0,
     "d26c02721f8d0c43ece7c3651be1bd7944a514c0a87365297a52a642850379e7",
     "f957252529d159ebff13dc50a2fb5e75373c7a2f5278159edeb2e2ea7c3f39e3"),
    (73, "ridge_forest", "Red", 1,
     "4a288970788b343ae15407fbc126d2db5162dc519bb145f72a37472b2e5da65d",
     "39793caa7dd776bbe8942eb594a652110c2ccf22dc396d77d5536b6e035bf720"),
])
def test_frozen_observation_bytes(seed, map_name, army, roster_index, initial_hash, post_hash):
    assert PublicCommandEnv is CommandEnv
    roster = ROSTERS[roster_index]
    env = CommandEnv(map_name=map_name, agent_army=army, roster=roster, enemy_roster=roster)
    observation, _ = env.reset(seed=seed)
    assert hashlib.sha256(observation.tobytes()).hexdigest() == initial_hash
    assert observation.tobytes() == observe(env.battle, army).tobytes()
    assert env.action_masks().tobytes() == legal_mask(env.battle, army).tobytes()
    post, *_ = env.step(1)
    assert hashlib.sha256(post.tobytes()).hexdigest() == post_hash
    env.close()


def test_candidate_decoding_is_bounded_and_keeps_clock_still():
    env = CommandEnv()
    env.reset(seed=42)
    battle = env.battle
    tick = battle.tick
    apply_action(battle, env.current_army, 0)
    assert battle.tick == tick
    apply_action(battle, env.current_army, 1)
    assert battle.tick == tick
    assert battle.units["B1"].order == "HOLD"
    with pytest.raises(ValueError, match="Illegal"):
        apply_action(battle, env.current_army, -1)


def test_lightweight_encoding_import_does_not_load_training_packages():
    subprocess.run([sys.executable, "-c",
                    "import sys; from echelon.command_research.encoding import observe; "
                    "assert 'gymnasium' not in sys.modules; assert 'torch' not in sys.modules"],
                   check=True, capture_output=True, text=True)
