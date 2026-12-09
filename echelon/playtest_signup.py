"""Opt-in playtest contacts. Disabled unless a private database path is configured."""
import hashlib
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

from fastapi import HTTPException

CONSENT_VERSION = "v2-playtest-2026-12"
RETENTION_SECONDS = 90 * 24 * 3600
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def database_path() -> Path | None:
    value = os.environ.get("ECHELON_PLAYTEST_SIGNUP_DB", "")
    if os.environ.get("ECHELON_PLAYTEST_SIGNUP") != "1" or not value:
        return None
    path = Path(value)
    if (not path.is_absolute() or not path.parent.is_dir() or path.is_symlink() or
            path.resolve().is_relative_to(Path(__file__).resolve().parent.parent)):
        return None
    return path


@contextmanager
def _connection():
    path = database_path()
    if path is None:
        raise HTTPException(404, "Playtest signup is unavailable")
    fd = os.open(path, os.O_CREAT | os.O_RDWR, 0o600)
    os.close(fd)
    os.chmod(path, 0o600)
    connection = sqlite3.connect(path, timeout=5)
    try:
        connection.execute("PRAGMA secure_delete=ON")
        connection.execute("CREATE TABLE IF NOT EXISTS signups (email TEXT PRIMARY KEY, created INTEGER NOT NULL, "
                           "consent_version TEXT NOT NULL, removal_hash TEXT NOT NULL)")
        connection.execute("DELETE FROM signups WHERE created < ?", (int(time.time()) - RETENTION_SECONDS,))
        connection.commit()
        with connection:
            yield connection
    finally:
        connection.close()


def add(email: str, consent: bool, website: str = "") -> str:
    if not consent:
        raise HTTPException(422, "Consent is required")
    if website:
        raise HTTPException(400, "Signup could not be accepted")
    normalized = email.strip().casefold()
    if len(normalized) > 254 or not EMAIL_PATTERN.fullmatch(normalized):
        raise HTTPException(422, "Enter a valid email address")
    removal = secrets.token_urlsafe(32)
    with _connection() as connection:
        connection.execute("INSERT INTO signups VALUES (?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET "
                           "created=excluded.created, consent_version=excluded.consent_version, "
                           "removal_hash=excluded.removal_hash",
                           (normalized, int(time.time()), CONSENT_VERSION,
                            hashlib.sha256(removal.encode()).hexdigest()))
    return removal


def remove(removal: str) -> None:
    if len(removal) != 43 or not re.fullmatch(r"[A-Za-z0-9_-]+", removal):
        raise HTTPException(422, "Invalid removal token")
    with _connection() as connection:
        connection.execute("DELETE FROM signups WHERE removal_hash = ?",
                           (hashlib.sha256(removal.encode()).hexdigest(),))
