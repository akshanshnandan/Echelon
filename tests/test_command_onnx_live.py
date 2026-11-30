"""Opt-in lightweight trained Command opponent and model-free replay contract."""
import os
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from echelon.command_game import CommandGame
from echelon.command_recording import verify
from echelon.command_research.onnx_general import MODEL_ID, TRUSTED_MODELS, _session, available
from echelon.web_api import SessionStore, app


class Clock:
    def __init__(self):
        self.value = 0.0

    def __call__(self):
        return self.value


def test_disabled_model_is_not_advertised_or_substituted():
    with patch.dict(os.environ, {"ECHELON_ENABLE_COMMAND_ONNX": "0"}):
        assert not available()
        client = TestClient(app)
        assert "ppo_b_seed1" not in client.get("/api/config").json()["command_opponents"]
        assert "ppo_fixed_seed1_50k" not in client.get("/api/config").json()["command_opponents"]
        response = client.post("/api/command", json={"opponent": "ppo_b_seed1"})
        assert response.status_code == 422
        assert "unavailable" in response.json()["detail"]


@pytest.mark.parametrize("human_army", ["Blue", "Red"])
def test_trained_general_full_battle_and_model_free_replay(human_army):
    with patch.dict(os.environ, {"ECHELON_ENABLE_COMMAND_ONNX": "1"}):
        assert available()
        clock = Clock()
        game = CommandGame(human_army=human_army, opponent="ppo_b_seed1",
                           ruleset_version=4, clock=clock)
        human_id = next(unit.id for unit in game.battle.units.values() if unit.army == human_army)
        game.order([human_id], "HOLD")
        for _ in range(110):
            clock.value += 8.0
            game.advance()
            if game.battle.finished:
                break
        assert game.battle.finished
        assert game.general.decisions > 0
        assert game.general.decisions <= 61
        record = game.recording()
        assert record["version"] == 5
        assert record["agents"][game.general.army]["identifier"] == MODEL_ID
        assert {command["army"] for command in record["commands"]} == {human_army, game.general.army}
        with patch.dict(os.environ, {"ECHELON_ENABLE_COMMAND_ONNX": "0"}):
            assert verify(record)
            result = game.verified_result()
        assert result["challenge"]["opponent_model_id"] == MODEL_ID


def test_live_api_restricts_model_to_training_contract():
    with patch.dict(os.environ, {"ECHELON_ENABLE_COMMAND_ONNX": "1"}):
        client = TestClient(app)
        assert "ppo_b_seed1" in client.get("/api/config").json()["command_opponents"]
        assert set(TRUSTED_MODELS).issubset(client.get("/api/config").json()["command_opponents"])
        assert client.post("/api/command", json={"opponent": "ppo_b_seed1", "size": "field"}).status_code == 422
        assert client.post("/api/command", json={"opponent": "ppo_b_seed1", "roster": ["infantry", "infantry"]}).status_code == 422
        response = client.post("/api/command", json={"opponent": "ppo_b_seed1"})
        assert response.status_code == 201
        assert response.json()["opponent"] == "ppo_b_seed1"
        assert _session.cache_info().currsize == len(TRUSTED_MODELS)


@pytest.mark.parametrize("code", ["ppo_fixed_seed1_50k", "ppo_mixed_seed1_50k"])
def test_new_trusted_models_finish_authoritative_battle_and_verify_without_model(code):
    with patch.dict(os.environ, {"ECHELON_ENABLE_COMMAND_ONNX": "1"}):
        assert available(code)
        clock = Clock()
        game = CommandGame(opponent=code, ruleset_version=4, clock=clock)
        for _ in range(110):
            clock.value += 8.0
            game.advance()
            if game.battle.finished:
                break
        assert game.battle.finished and game.general.decisions > 0
        record = game.recording()
        assert record["agents"][game.general.army]["identifier"] == TRUSTED_MODELS[code][0]
        with patch.dict(os.environ, {"ECHELON_ENABLE_COMMAND_ONNX": "0"}):
            assert verify(record)
            assert game.verified_result()["challenge"]["opponent_model_id"] == TRUSTED_MODELS[code][0]


def test_trained_session_cap_releases_after_completion():
    with patch.dict(os.environ, {"ECHELON_ENABLE_COMMAND_ONNX": "1"}):
        store = SessionStore(limit=10, command_onnx_limit=1)
        first = CommandGame(opponent="ppo_b_seed1", ruleset_version=4)
        second = CommandGame(opponent="ppo_b_seed1", ruleset_version=4)
        store.create(first)
        with pytest.raises(HTTPException, match="at capacity") as error:
            store.create(second)
        assert error.value.status_code == 503
        first.battle.finished = True
        store.create(second)
