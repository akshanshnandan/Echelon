"""Early Access interest list: off by default, and it never collects an email without durable storage.

The list opens only when ALL of these hold:

* ``ECHELON_EARLY_ACCESS=1`` (the feature flag; anything else means off);
* ``ECHELON_EARLY_ACCESS_STORE`` names a supported store (today ``sqlite:///<absolute path>``);
* ``ECHELON_EARLY_ACCESS_STORE_DURABLE=1``: the operator confirms that the store survives restarts and
  redeploys (for example a mounted persistent disk). A free-tier container disk is wiped on every deploy,
  so it does NOT qualify; see docs/community/EARLY-ACCESS.md;
* ``ECHELON_PRIVACY_CONTACT`` is an email address or https URL, so people can ask for deletion.

If any condition fails, the API answers 404 (flag off) or 503 (flag on, store not ready) BEFORE touching
storage, and the email in the request is dropped. Only the normalised email, the signup time, the
consent-text version and a SHA-256 hash of a removal token are stored: no IP address, user agent or name.

Storage is behind the :class:`ContactStore` interface so a hosted database can be added later without
changing the API. Operators handle deletion requests with::

    python -m echelon.early_access delete someone@example.com
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import secrets
import sqlite3
import sys
import time
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Protocol, runtime_checkable

from fastapi import HTTPException

CONSENT_VERSION = "ea-v1-2026-12"
CONSENT_TEXT = ("I want to hear about Echelon Early Access. Email me about it. I can remove my address "
                "at any time.")
RETENTION_SECONDS = 365 * 24 * 3600
TOKEN_LENGTH = 43  # secrets.token_urlsafe(32)
_TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
_LOCAL = re.compile(r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}")
_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
_CONTACT_URL = re.compile(r"https://[^\s<>\"']{4,200}")
ROOT = Path(__file__).resolve().parent.parent


def normalize_email(value: str) -> str:
    """Return the casefolded address, or raise 422. ASCII only; no quoted local parts or IP literals."""
    email = value.strip().casefold()
    if len(email) > 254 or email.count("@") != 1:
        raise HTTPException(422, "Enter a valid email address")
    local, domain = email.split("@")
    labels = domain.split(".")
    if (not _LOCAL.fullmatch(local) or local.startswith(".") or local.endswith(".") or ".." in local
            or len(domain) > 253 or len(labels) < 2 or not all(_LABEL.fullmatch(label) for label in labels)
            or labels[-1].isdigit()):
        raise HTTPException(422, "Enter a valid email address")
    return email


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@runtime_checkable
class ContactStore(Protocol):
    """Storage adapter. Implementations must be safe to construct cheaply on every request."""

    name: str
    durable: bool

    def insert_new(self, email: str, created: int, consent_version: str, removal_hash: str) -> bool:
        """Store the address if it is not already listed. An existing row is left untouched (its signup
        time, consent version and removal hash are kept). Returns True if a row was added."""
        ...

    def remove_by_token_hash(self, removal_hash: str) -> bool: ...

    def remove_by_email(self, email: str) -> bool: ...

    def purge_before(self, cutoff: int) -> int: ...

    def count(self) -> int: ...

    def export(self) -> list[tuple[str, int, str]]: ...


class MemoryStore:
    """Process memory. Never durable, so the API always refuses to use it; kept for tests and demos."""

    name = "memory"
    durable = False

    def __init__(self):
        self.rows: dict[str, tuple[int, str, str]] = {}

    def insert_new(self, email, created, consent_version, removal_hash):
        if email in self.rows:
            return False
        self.rows[email] = (created, consent_version, removal_hash)
        return True

    def remove_by_token_hash(self, removal_hash):
        match = [email for email, row in self.rows.items() if row[2] == removal_hash]
        for email in match:
            del self.rows[email]
        return bool(match)

    def remove_by_email(self, email):
        return self.rows.pop(email, None) is not None

    def purge_before(self, cutoff):
        old = [email for email, row in self.rows.items() if row[0] < cutoff]
        for email in old:
            del self.rows[email]
        return len(old)

    def count(self):
        return len(self.rows)

    def export(self):
        return sorted((email, row[0], row[1]) for email, row in self.rows.items())


class SQLiteStore:
    """One private SQLite file (mode 0600, secure_delete). Durable only if its disk is durable."""

    name = "sqlite"

    def __init__(self, path: Path, durable: bool):
        self.path, self.durable = path, durable

    def _connect(self):
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR, 0o600)
        os.close(fd)
        os.chmod(self.path, 0o600)
        connection = sqlite3.connect(self.path, timeout=5)
        connection.execute("PRAGMA secure_delete=ON")
        connection.execute("CREATE TABLE IF NOT EXISTS early_access (email TEXT PRIMARY KEY, "
                           "created INTEGER NOT NULL, consent_version TEXT NOT NULL, removal_hash TEXT NOT NULL)")
        return connection

    def _write(self, sql, args=()):
        with closing(self._connect()) as connection, connection:
            return connection.execute(sql, args).rowcount

    def _read(self, sql, args=()):
        with closing(self._connect()) as connection:
            return connection.execute(sql, args).fetchall()

    def insert_new(self, email, created, consent_version, removal_hash):
        return self._write("INSERT INTO early_access VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING",
                           (email, created, consent_version, removal_hash)) > 0

    def remove_by_token_hash(self, removal_hash):
        return self._write("DELETE FROM early_access WHERE removal_hash = ?", (removal_hash,)) > 0

    def remove_by_email(self, email):
        return self._write("DELETE FROM early_access WHERE email = ?", (email,)) > 0

    def purge_before(self, cutoff):
        return self._write("DELETE FROM early_access WHERE created < ?", (cutoff,))

    def count(self):
        return self._read("SELECT count(*) FROM early_access")[0][0]

    def export(self):
        return [tuple(row) for row in self._read(
            "SELECT email, created, consent_version FROM early_access ORDER BY created, email")]


def _sqlite_store(target: str, durable: bool) -> ContactStore | None:
    path = Path(target)
    try:
        inside_repo = path.resolve().is_relative_to(ROOT)
    except OSError:
        return None
    if not path.is_absolute() or not path.parent.is_dir() or path.is_symlink() or path.is_dir() or inside_repo:
        return None
    return SQLiteStore(path, durable)


# Adapter registry: scheme -> factory(target, durable). Add hosted adapters here (see EARLY-ACCESS.md).
ADAPTERS: dict[str, Callable[[str, bool], ContactStore | None]] = {"sqlite": _sqlite_store}


def _parse_store(url: str) -> tuple[str, str] | None:
    match = re.fullmatch(r"([a-z][a-z0-9+]*):///?(.+)", url.strip())
    if not match:
        return None
    scheme, target = match.groups()
    # sqlite:////srv/x.db -> /srv/x.db; sqlite:///C:/x.db -> C:/x.db
    if scheme == "sqlite" and not re.match(r"[A-Za-z]:[\\/]", target) and not target.startswith("/"):
        target = "/" + target
    return scheme, target


@dataclass(frozen=True)
class Status:
    flag: bool
    store: ContactStore | None
    contact: str
    reason: str

    @property
    def open(self) -> bool:
        return self.flag and self.store is not None and self.store.durable and bool(self.contact)


def privacy_contact() -> str:
    value = os.environ.get("ECHELON_PRIVACY_CONTACT", "").strip()
    if _CONTACT_URL.fullmatch(value):
        return value
    try:
        return normalize_email(value) if value else ""
    except HTTPException:
        return ""


def status() -> Status:
    """Read the configuration. Never opens or creates the store."""
    if os.environ.get("ECHELON_EARLY_ACCESS") != "1":
        return Status(False, None, "", "disabled")
    contact = privacy_contact()
    parsed = _parse_store(os.environ.get("ECHELON_EARLY_ACCESS_STORE", ""))
    factory = ADAPTERS.get(parsed[0]) if parsed else None
    durable = os.environ.get("ECHELON_EARLY_ACCESS_STORE_DURABLE") == "1"
    store = factory(parsed[1], durable) if factory and parsed else None
    if store is None:
        return Status(True, None, contact, "store_not_configured")
    if not store.durable:
        return Status(True, store, contact, "store_not_durable")
    if not contact:
        return Status(True, store, contact, "contact_not_configured")
    return Status(True, store, contact, "open")


def public_config() -> dict:
    current = status()
    return {"open": current.open, "consent_version": CONSENT_VERSION,
            "contact": current.contact if current.open else ""}


def signup_gate() -> ContactStore:
    """404 if the flag is off, 503 if the list is not open; otherwise the store. Reads no request data,
    so the API calls it before parsing the body."""
    current = status()
    if not current.flag:
        raise HTTPException(404, "The Early Access list is unavailable")
    if not current.open:
        raise HTTPException(503, "The Early Access list is not accepting emails yet")
    assert current.store is not None
    return current.store


def removal_gate() -> ContactStore:
    """Like :func:`signup_gate`, but removal keeps working after the list closes while a store is set."""
    current = status()
    if not current.flag:
        raise HTTPException(404, "The Early Access list is unavailable")
    if current.store is None:
        raise HTTPException(503, "The Early Access list is not accepting requests yet")
    return current.store


def add(email: str, consent: bool, consent_version: str, website: str = "") -> str:
    """Add an address and return a removal token.

    The response is the same whether or not the address was already listed (no enumeration). A repeat
    signup changes nothing: the original signup time (so retention is not extended), consent version and
    removal hash are kept, and the returned token is inert. That also stops someone who types another
    person's address from obtaining a working removal token for it.
    """
    store = signup_gate()  # refuse before looking at the address
    store.purge_before(int(time.time()) - RETENTION_SECONDS)
    if website:
        raise HTTPException(400, "Signup could not be accepted")
    if consent is not True:
        raise HTTPException(422, "Consent is required")
    if consent_version != CONSENT_VERSION:
        raise HTTPException(409, "The consent text has changed. Reload the page and try again.")
    normalized = normalize_email(email)
    removal = secrets.token_urlsafe(32)
    store.insert_new(normalized, int(time.time()), CONSENT_VERSION, token_hash(removal))
    return removal


def remove(token: str) -> None:
    store = removal_gate()  # 404/503 come first, even for a malformed token
    if not _TOKEN.fullmatch(token or ""):
        raise HTTPException(422, "Invalid removal token")
    # Removal works even if the list has since been closed, as long as the store is still configured.
    # The caller always gets the same answer, so a token cannot be used to learn whether an address exists.
    store.remove_by_token_hash(token_hash(token))


def _cli(argv: list[str] | None = None, out=sys.stdout) -> int:
    parser = argparse.ArgumentParser(prog="python -m echelon.early_access",
                                     description="Operator tools for the Early Access list (reads the same env).")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("status", help="show whether the list is open, without opening the store")
    commands.add_parser("count", help="number of stored addresses")
    delete = commands.add_parser("delete", help="delete one address (deletion requests)")
    delete.add_argument("email")
    commands.add_parser("purge", help="delete entries older than the retention period")
    export = commands.add_parser("export", help="print addresses as CSV (for sending invitations)")
    export.add_argument("--yes", action="store_true", help="confirm that you are handling personal data")
    args = parser.parse_args(argv)
    current = status()
    if args.command == "status":
        print(f"flag={'on' if current.flag else 'off'} reason={current.reason} "
              f"store={current.store.name if current.store else 'none'} "
              f"durable={'yes' if current.store and current.store.durable else 'no'}", file=out)
        return 0
    if current.store is None:
        print(f"Early Access store unavailable ({current.reason})", file=out)
        return 2
    store = current.store
    if args.command == "count":
        print(store.count(), file=out)
    elif args.command == "delete":
        try:
            email = normalize_email(args.email)
        except HTTPException:
            print("not a valid email address", file=out)
            return 2
        print("deleted" if store.remove_by_email(email) else "not found", file=out)
    elif args.command == "purge":
        print(f"purged {store.purge_before(int(time.time()) - RETENTION_SECONDS)}", file=out)
    elif args.command == "export":
        if not args.yes:
            print("refusing to print personal data without --yes", file=out)
            return 2
        print("email,created_utc,consent_version", file=out)
        for email, created, version in store.export():
            stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(created))
            print(f"{email},{stamp},{version}", file=out)
    return 0


if __name__ == "__main__":
    raise SystemExit(_cli())
