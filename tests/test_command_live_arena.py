"""Server-authoritative two-agent sessions and model-free recordings."""
import os
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from fastapi import HTTPException

from echelon.command_live_arena import LiveArena
from echelon.command_recording import verify
from echelon.web_api import SessionStore, app


def test_live_arena_matches_repeated_ticks_and_verifies_replay():
    first = LiveArena("balanced", "aggressive", seed=17, map_name="ridge_forest")
    second = LiveArena("balanced", "aggressive", seed=17, map_name="ridge_forest")
    while not first.battle.finished:
        first.advance(60)
    while not second.battle.finished:
        second.advance(7)
    assert first.battle.snapshot() == second.battle.snapshot()
    assert first.commands == second.commands
    record = first.recording()
    verify(record)
    assert record["decision_counts"]["Blue"] == record["decision_counts"]["Red"]


def test_parallel_advances_are_serialized_and_field_scripted_match_verifies():
    parallel = LiveArena("defensive", "balanced", seed=32, size="field")
    serial = LiveArena("defensive", "balanced", seed=32, size="field")
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(parallel.advance, [30] * 12))
    for _ in range(12):
        serial.advance(30)
    assert parallel.battle.snapshot() == serial.battle.snapshot()
    while not parallel.battle.finished:
        parallel.advance(60)
    verify(parallel.recording())


def test_live_arena_has_independent_active_session_cap():
    store = SessionStore(limit=10, arena_limit=1)
    first = LiveArena("balanced", "aggressive", seed=9)
    store.create(first)
    with pytest.raises(HTTPException) as error:
        store.create(LiveArena("balanced", "defensive", seed=10))
    assert error.value.status_code == 503
    while not first.battle.finished:
        first.advance(60)
    assert store.create(LiveArena("balanced", "defensive", seed=10))


def test_arena_http_rejects_invalid_and_unavailable_model():
    client = TestClient(app)
    assert client.post("/api/arena", json={"blue": "unknown"}).status_code == 422
    assert client.post("/api/arena", json={"blue_roster": ["artillery"] * 4}).status_code == 422
    if os.getenv("ECHELON_ENABLE_COMMAND_ONNX") != "1":
        response = client.post("/api/arena", json={"blue": "ppo_fixed_seed1_50k"})
        assert response.status_code == 422
        assert "unavailable" in response.json()["detail"]
    created = client.post("/api/arena", json={"blue": "balanced", "red": "defensive", "seed": 51})
    assert created.status_code == 201
    key = created.json()["id"]
    assert client.get(f"/api/arena/{key}/replay").status_code == 409
    assert client.post(f"/api/arena/{key}/advance", json={"ticks": 61}).status_code == 422
    for _ in range(60):
        state = client.post(f"/api/arena/{key}/advance", json={"ticks": 60})
        assert state.status_code == 200
        if state.json()["battle"]["finished"]:
            break
    replay = client.get(f"/api/arena/{key}/replay")
    assert replay.status_code == 200
    verify(replay.json())


@pytest.mark.parametrize("blue,red", [("ppo_fixed_seed1_50k", "balanced"),
                                        ("ppo_fixed_seed1_50k", "ppo_mixed_seed1_50k")])
def test_live_learned_agents_complete_and_verify(monkeypatch, blue, red):
    pytest.importorskip("onnxruntime")
    monkeypatch.setenv("ECHELON_ENABLE_COMMAND_ONNX", "1")
    game = LiveArena(blue, red, seed=29)
    while not game.battle.finished:
        game.advance(60)
    verify(game.recording())
    assert game.decision_counts["Blue"] > 0 and game.decision_counts["Red"] > 0
