"""v5 replay verification must work with only the lightweight web install."""
import json
from pathlib import Path

from echelon.command_recording import verify


def test_archived_independent_agent_recording_verifies_without_models():
    root = Path(__file__).resolve().parent.parent / "web/public/research"
    for name in ("balanced_vs_cem.json", "defensive_vs_cem.json", "ppo_a0_vs_balanced.json"):
        record = json.loads((root / name).read_text(encoding="utf-8"))
        assert record["version"] == 5
        assert verify(record)
