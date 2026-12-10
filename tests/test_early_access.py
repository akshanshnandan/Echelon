"""Early Access list: flag off by default, durable storage required, minimal data, deletable."""
import io
import logging
import os
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

from echelon import early_access, web_api

CLEAR = {key: "" for key in ("ECHELON_EARLY_ACCESS", "ECHELON_EARLY_ACCESS_STORE",
                             "ECHELON_EARLY_ACCESS_STORE_DURABLE", "ECHELON_PRIVACY_CONTACT")}


def signup(email="Ada@Example.org", **extra):
    return {"email": email, "consent": True, "consent_version": early_access.CONSENT_VERSION, **extra}


class EarlyAccessApiTests(unittest.TestCase):
    def setUp(self):
        web_api.rate_limiter = web_api.RateLimiter()
        self.client = TestClient(web_api.app)
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.db = Path(self.directory.name) / "early-access.sqlite3"
        env = patch.dict(os.environ, CLEAR)
        env.start()
        self.addCleanup(env.stop)

    def configure(self, **overrides):
        values = {"ECHELON_EARLY_ACCESS": "1", "ECHELON_EARLY_ACCESS_STORE": f"sqlite:///{self.db.as_posix()}",
                  "ECHELON_EARLY_ACCESS_STORE_DURABLE": "1", "ECHELON_PRIVACY_CONTACT": "privacy@example.org"}
        values.update(overrides)
        env = patch.dict(os.environ, values)
        env.start()
        self.addCleanup(env.stop)

    def rows(self):
        with closing(sqlite3.connect(self.db)) as db:
            return db.execute("SELECT * FROM early_access").fetchall()

    def test_off_by_default_and_never_touches_storage(self):
        config = self.client.get("/api/config").json()["early_access"]
        self.assertEqual(config, {"open": False, "consent_version": early_access.CONSENT_VERSION, "contact": ""})
        response = self.client.post("/api/early-access", json=signup())
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.client.post("/api/early-access/remove", json={"token": "a" * 43}).status_code, 404)
        self.assertFalse(self.db.exists())

    def test_refuses_without_durable_store_or_contact(self):
        cases = [
            ({"ECHELON_EARLY_ACCESS_STORE": ""}, "store_not_configured"),
            ({"ECHELON_EARLY_ACCESS_STORE": "postgres://db.example/x"}, "store_not_configured"),
            ({"ECHELON_EARLY_ACCESS_STORE": "sqlite:///relative/path.db"}, "store_not_configured"),
            ({"ECHELON_EARLY_ACCESS_STORE": f"sqlite:///{Path(__file__).resolve().parent.as_posix()}/x.db"},
             "store_not_configured"),  # inside the repository
            ({"ECHELON_EARLY_ACCESS_STORE_DURABLE": ""}, "store_not_durable"),
            ({"ECHELON_PRIVACY_CONTACT": ""}, "contact_not_configured"),
            ({"ECHELON_PRIVACY_CONTACT": "not a contact"}, "contact_not_configured"),
        ]
        for overrides, reason in cases:
            with self.subTest(reason=reason, overrides=overrides):
                with patch.dict(os.environ, {"ECHELON_EARLY_ACCESS": "1",
                                             "ECHELON_EARLY_ACCESS_STORE": f"sqlite:///{self.db.as_posix()}",
                                             "ECHELON_EARLY_ACCESS_STORE_DURABLE": "1",
                                             "ECHELON_PRIVACY_CONTACT": "privacy@example.org", **overrides}):
                    web_api.rate_limiter = web_api.RateLimiter()
                    self.assertEqual(early_access.status().reason, reason)
                    self.assertFalse(self.client.get("/api/config").json()["early_access"]["open"])
                    response = self.client.post("/api/early-access", json=signup())
                    self.assertEqual(response.status_code, 503, response.text)
                    self.assertNotIn("removal_token", response.json())
                    self.assertFalse(self.db.exists())

    def test_memory_store_is_never_accepted(self):
        early_access.ADAPTERS["memory"] = lambda target, durable: early_access.MemoryStore()
        self.addCleanup(early_access.ADAPTERS.pop, "memory")
        self.configure(ECHELON_EARLY_ACCESS_STORE="memory:///anything")
        self.assertEqual(early_access.status().reason, "store_not_durable")
        self.assertEqual(self.client.post("/api/early-access", json=signup()).status_code, 503)

    def test_custom_durable_adapter_plugs_in(self):
        store = early_access.MemoryStore()
        store.durable = True  # stands in for a hosted database adapter
        early_access.ADAPTERS["hosted"] = lambda target, durable: store if durable else None
        self.addCleanup(early_access.ADAPTERS.pop, "hosted")
        self.configure(ECHELON_EARLY_ACCESS_STORE="hosted://db.example/list")
        self.assertIsInstance(store, early_access.ContactStore)
        self.assertEqual(self.client.post("/api/early-access", json=signup()).status_code, 202)
        self.assertEqual(store.export()[0][0], "ada@example.org")

    def test_signup_stores_only_minimal_data_and_removal_works(self):
        self.configure()
        config = self.client.get("/api/config").json()["early_access"]
        self.assertEqual(config, {"open": True, "consent_version": early_access.CONSENT_VERSION,
                                  "contact": "privacy@example.org"})
        with self.assertLogs("uvicorn.error", level="DEBUG") as logs:
            logging.getLogger("uvicorn.error").debug("marker")
            response = self.client.post("/api/early-access", json=signup("  Ada@Example.ORG "),
                                        headers={"User-Agent": "Secret-Agent/1.0"})
        self.assertEqual(response.status_code, 202, response.text)
        self.assertNotIn("ada@example.org", "\n".join(logs.output).casefold())
        token = response.json()["removal_token"]
        self.assertEqual(len(token), early_access.TOKEN_LENGTH)
        [(email, created, version, removal_hash)] = self.rows()
        self.assertEqual((email, version), ("ada@example.org", early_access.CONSENT_VERSION))
        self.assertAlmostEqual(created, time.time(), delta=60)
        self.assertEqual(removal_hash, early_access.token_hash(token))
        self.assertNotIn(token, removal_hash)
        stored = " ".join(map(str, self.rows()[0]))
        self.assertNotIn("Secret-Agent", stored)
        self.assertNotIn("testclient", stored)
        if os.name == "posix":
            self.assertEqual(self.db.stat().st_mode & 0o777, 0o600)

        # Repeating the address gives the same response shape and rotates the token (no enumeration).
        again = self.client.post("/api/early-access", json=signup("ada@example.org"))
        self.assertEqual(again.status_code, 202)
        self.assertEqual(set(again.json()), {"status", "removal_token"})
        self.assertEqual(len(self.rows()), 1)
        self.assertEqual(self.client.post("/api/early-access/remove", json={"token": token}).status_code, 200)
        self.assertEqual(len(self.rows()), 1)  # the old token no longer matches
        self.assertEqual(self.client.post("/api/early-access/remove",
                                          json={"token": again.json()["removal_token"]}).status_code, 200)
        self.assertEqual(self.rows(), [])

    def test_validation(self):
        self.configure()
        bad = [
            (signup(consent=False), 422),
            (signup(consent_version="ea-v0"), 409),
            (signup(website="https://spam.example"), 400),
            (signup("no-at-sign"), 422),
            (signup("two@@example.org"), 422),
            (signup("a@b"), 422),
            (signup("a..b@example.org"), 422),
            (signup("a@exa_mple.org"), 422),
            (signup("a@example.123"), 422),
            (signup("a b@example.org"), 422),
            (signup("ü@example.org"), 422),
            (signup("x" * 65 + "@example.org"), 422),
            (signup("a@" + "b" * 250 + ".org"), 422),
            ({**signup(), "name": "Ada"}, 422),  # unknown fields are rejected, not stored
        ]
        for payload, code in bad:
            with self.subTest(payload=payload):
                web_api.rate_limiter = web_api.RateLimiter()
                self.assertEqual(self.client.post("/api/early-access", json=payload).status_code, code)
        self.assertEqual(self.rows() if self.db.exists() else [], [])
        for token in ("short", "!" * 43, "a" * 44):
            with self.subTest(token=token):
                self.assertEqual(self.client.post("/api/early-access/remove", json={"token": token}).status_code, 422)

    def test_rate_limited(self):
        self.configure()
        codes = [self.client.post("/api/early-access", json=signup(f"p{i}@example.org")).status_code
                 for i in range(6)]
        self.assertEqual(codes, [202] * 5 + [429])

    def test_retention_purge_on_access(self):
        self.configure()
        self.client.post("/api/early-access", json=signup("old@example.org"))
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("UPDATE early_access SET created = ?", (int(time.time()) - early_access.RETENTION_SECONDS - 5,))
        self.client.post("/api/early-access", json=signup("new@example.org"))
        self.assertEqual([row[0] for row in self.rows()], ["new@example.org"])

    def test_removal_still_works_after_the_list_closes(self):
        self.configure()
        token = self.client.post("/api/early-access", json=signup()).json()["removal_token"]
        with patch.dict(os.environ, {"ECHELON_PRIVACY_CONTACT": ""}):
            self.assertEqual(self.client.post("/api/early-access/remove", json={"token": token}).status_code, 200)
        self.assertEqual(self.rows(), [])


class EarlyAccessCliTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.db = Path(self.directory.name) / "list.sqlite3"
        env = patch.dict(os.environ, {**CLEAR, "ECHELON_EARLY_ACCESS": "1",
                                      "ECHELON_EARLY_ACCESS_STORE": f"sqlite:///{self.db.as_posix()}",
                                      "ECHELON_EARLY_ACCESS_STORE_DURABLE": "1",
                                      "ECHELON_PRIVACY_CONTACT": "https://example.org/privacy"})
        env.start()
        self.addCleanup(env.stop)

    def run_cli(self, *argv):
        out = io.StringIO()
        code = early_access._cli(list(argv), out=out)
        return code, out.getvalue().strip()

    def test_operator_delete_count_export(self):
        early_access.add("one@example.org", True, early_access.CONSENT_VERSION)
        early_access.add("two@example.org", True, early_access.CONSENT_VERSION)
        self.assertEqual(self.run_cli("status"), (0, "flag=on reason=open store=sqlite durable=yes"))
        self.assertEqual(self.run_cli("count"), (0, "2"))
        self.assertEqual(self.run_cli("export")[0], 2)  # refuses without --yes
        code, csv = self.run_cli("export", "--yes")
        self.assertEqual(code, 0)
        self.assertEqual(csv.splitlines()[0], "email,created_utc,consent_version")
        self.assertEqual(len(csv.splitlines()), 3)
        self.assertEqual(self.run_cli("delete", " ONE@example.org "), (0, "deleted"))
        self.assertEqual(self.run_cli("delete", "one@example.org"), (0, "not found"))
        self.assertEqual(self.run_cli("delete", "nope"), (2, "not a valid email address"))
        self.assertEqual(self.run_cli("count"), (0, "1"))
        self.assertEqual(self.run_cli("purge"), (0, "purged 0"))

    def test_status_never_creates_the_store(self):
        with patch.dict(os.environ, {"ECHELON_EARLY_ACCESS": ""}):
            self.assertEqual(self.run_cli("status"), (0, "flag=off reason=disabled store=none durable=no"))
            self.assertEqual(self.run_cli("count")[0], 2)
        self.run_cli("status")
        self.assertFalse(self.db.exists())

    def test_email_normalisation(self):
        self.assertEqual(early_access.normalize_email(" A.B+tag@Sub.Example.CO "), "a.b+tag@sub.example.co")
        with self.assertRaises(HTTPException):
            early_access.normalize_email(".a@example.org")

    def test_client_consent_text_matches_server(self):
        client = (Path(__file__).resolve().parent.parent / "web" / "src" / "community" / "earlyAccessApi.ts").read_text(
            encoding="utf-8")
        self.assertIn(f'EARLY_ACCESS_CONSENT_VERSION = "{early_access.CONSENT_VERSION}"', client)
        self.assertIn(f'"{early_access.CONSENT_TEXT}"', client)


if __name__ == "__main__":
    unittest.main()
