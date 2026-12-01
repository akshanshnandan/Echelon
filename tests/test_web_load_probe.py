"""Bounds and failure behavior for the local HTTP load probe."""

import asyncio
import unittest

from scripts.load_test_web import percentile, probe


class LoadProbeTests(unittest.TestCase):
    def test_percentile(self):
        self.assertIsNone(percentile([], 0.95))
        self.assertEqual(percentile([3, 1, 2, 4], 0.5), 2)
        self.assertEqual(percentile([3, 1, 2, 4], 0.95), 4)

    def test_rejects_unbounded_work_before_connecting(self):
        for options in ({"sessions_per_mode": 9}, {"polls": 61},
                        {"concurrency": 17}, {"poll_interval": 0},
                        {"modes": ["invalid"]}):
            with self.subTest(options=options), self.assertRaises(ValueError):
                asyncio.run(probe(base_url="http://127.0.0.1:1", **{"modes": ["classic"], **options}))

    def test_distinct_loopback_sources_cannot_target_remote_services(self):
        with self.assertRaisesRegex(ValueError, "127.0.0.1 target"):
            asyncio.run(probe(base_url="https://example.com", modes=["classic"],
                              spread_loopback_addresses=True))

    def test_simulated_proxy_clients_require_a_local_container(self):
        for base_url, container in (("https://example.com", "local"),
                                    ("http://127.0.0.1:1", None)):
            with self.subTest(base_url=base_url, container=container), self.assertRaisesRegex(
                    ValueError, "local container target"):
                asyncio.run(probe(base_url=base_url, modes=["classic"],
                                  container=container, simulated_proxy_clients=True))
        with self.assertRaisesRegex(ValueError, "one client-address"):
            asyncio.run(probe(base_url="http://127.0.0.1:1", modes=["classic"],
                              container="local", simulated_proxy_clients=True,
                              spread_loopback_addresses=True))

    def test_replay_option_requires_arena_mode(self):
        with self.assertRaisesRegex(ValueError, "requires an Arena mode"):
            asyncio.run(probe(base_url="http://127.0.0.1:1", modes=["classic"],
                              fetch_arena_replays=True))
