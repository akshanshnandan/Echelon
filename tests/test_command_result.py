"""Verified, bounded Command result summaries."""
import hashlib
import json

from fastapi.testclient import TestClient

from echelon import web_api
from echelon.command_game import CommandGame
from echelon.command_recording import verify


def test_finished_recording_summary_is_verified_and_cached():
    clock = [0.0]
    game = CommandGame(clock=lambda: clock[0], ruleset_version=4)
    web_api.sessions = web_api.SessionStore(limit=8, ttl=3600)
    web_api.rate_limiter = web_api.RateLimiter()
    key = web_api.sessions.create(game)
    client = TestClient(web_api.app)
    assert client.get(f"/api/command/{key}/summary").status_code == 409
    for _ in range(100):
        clock[0] += 2
        game.advance()
        if game.battle.finished:
            break
    assert game.battle.finished
    response = client.get(f"/api/command/{key}/summary")
    assert response.status_code == 200, response.text
    result = response.json()
    record = game.recording()
    assert verify(record)
    expected_hash = hashlib.sha256(json.dumps(record, sort_keys=True, separators=(",", ":"),
                                               allow_nan=False).encode()).hexdigest()
    assert result["outcome"]["recording_sha256"] == expected_hash
    assert result["challenge"]["ruleset_version"] == 4
    assert result["challenge"]["roster"] == list(record["roster"])
    assert result["outcome"]["winner"] == record["final"]["winner"]
    assert client.get(f"/api/command/{key}/summary").json() == result
