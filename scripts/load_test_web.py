"""Bounded mixed-mode HTTP load probe for a local Echelon service/container.

No training or tournaments are started. Use only against a service you control.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import subprocess
from collections import Counter
from pathlib import Path
from time import perf_counter
from urllib.parse import urlparse

import httpx


MODES = ("classic", "expanded", "command", "trained", "trained_fixed", "trained_mixed",
         "arena", "arena_learned")
TRAINED_CODES = {"trained": "ppo_b_seed1", "trained_fixed": "ppo_fixed_seed1_50k",
                 "trained_mixed": "ppo_mixed_seed1_50k"}
BODIES = {
    "classic": ("/api/games", {"ruleset": "Classic", "opponent": "heuristic"}),
    "expanded": ("/api/games", {"ruleset": "Expanded", "opponent": "balanced",
                               "deployment": "random", "roster": ["infantry", "infantry", "cavalry", "artillery"]}),
    "command": ("/api/command", {"opponent": "balanced"}),
    "trained": ("/api/command", {"opponent": "ppo_b_seed1"}),
    "trained_fixed": ("/api/command", {"opponent": "ppo_fixed_seed1_50k"}),
    "trained_mixed": ("/api/command", {"opponent": "ppo_mixed_seed1_50k"}),
    "arena": ("/api/arena", {"blue": "balanced", "red": "aggressive"}),
    "arena_learned": ("/api/arena", {"blue": "ppo_fixed_seed1_50k",
                                     "red": "ppo_mixed_seed1_50k"}),
}


def percentile(values, fraction):
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, math.ceil(fraction * len(ordered)) - 1)]


def docker_sample(container):
    result = subprocess.run(["docker", "stats", "--no-stream", "--format", "{{json .}}", container],
                            capture_output=True, text=True, timeout=15, check=True)
    line = result.stdout.strip().splitlines()
    if not line:
        raise RuntimeError("Docker returned no container resource sample")
    item = json.loads(line[0])
    return {"cpu_percent": float(item["CPUPerc"].rstrip("%")),
            "memory_usage": item["MemUsage"], "memory_percent": float(item["MemPerc"].rstrip("%"))}


async def probe(*, base_url, modes, sessions_per_mode=2, polls=12, poll_interval=0.25,
                concurrency=8, container=None, spread_loopback_addresses=False,
                simulated_proxy_clients=False, fetch_arena_replays=False):
    if (not modes or any(mode not in MODES for mode in modes) or
            not 1 <= sessions_per_mode <= 8 or not 1 <= polls <= 60 or
            not 0.05 <= poll_interval <= 2 or not 1 <= concurrency <= 16):
        raise ValueError("Load probe limits are invalid")
    if spread_loopback_addresses and urlparse(base_url).hostname != "127.0.0.1":
        raise ValueError("Distinct loopback source addresses require a 127.0.0.1 target")
    if spread_loopback_addresses and len(modes) * sessions_per_mode > 32:
        raise ValueError("Too many distinct loopback source addresses")
    if simulated_proxy_clients and (urlparse(base_url).hostname != "127.0.0.1" or not container):
        raise ValueError("Simulated proxy headers require a local container target")
    if simulated_proxy_clients and len(modes) * sessions_per_mode > 32:
        raise ValueError("Too many simulated proxy clients")
    if simulated_proxy_clients and spread_loopback_addresses:
        raise ValueError("Choose one client-address simulation mode")
    if fetch_arena_replays and not any(mode in ("arena", "arena_learned") for mode in modes):
        raise ValueError("Arena replay loading requires an Arena mode")
    samples = []
    results = []
    started = perf_counter()
    stop = asyncio.Event()

    async def sample_resources():
        if container is None:
            return
        while not stop.is_set():
            try:
                samples.append(await asyncio.to_thread(docker_sample, container))
            except (OSError, subprocess.SubprocessError, ValueError, KeyError) as error:
                samples.append({"error": str(error)})
            try:
                await asyncio.wait_for(stop.wait(), timeout=1)
            except asyncio.TimeoutError:
                pass

    monitor = asyncio.create_task(sample_resources())
    limiter = asyncio.Semaphore(concurrency)
    async with httpx.AsyncClient(base_url=base_url, timeout=10) as client:
        configuration = (await client.get("/api/config")).json()
        if any(TRAINED_CODES[mode] not in configuration.get("command_opponents", [])
               for mode in modes if mode in TRAINED_CODES):
            stop.set()
            await monitor
            raise ValueError("Trained Command model is unavailable; no scripted substitution will be made")
        if "arena_learned" in modes and not all(
            code in configuration.get("arena_agents", [])
            for code in ("ppo_fixed_seed1_50k", "ppo_mixed_seed1_50k")
        ):
            stop.set()
            await monitor
            raise ValueError("Trained Arena agents are unavailable; no scripted substitution will be made")

        async def request(mode, client_method, path, **kwargs):
            async with limiter:
                tick = perf_counter()
                try:
                    response = await client_method(path, **kwargs)
                    status = response.status_code
                    body = response.json()
                except (httpx.HTTPError, ValueError) as error:
                    status, body = 0, {"detail": str(error)}
                row = {"mode": mode, "path": path, "method": "POST" if kwargs else "GET",
                       "status": status, "latency_ms": (perf_counter() - tick) * 1000}
                if path.endswith("/replay") and status == 200:
                    row["response_bytes"] = len(response.content)
                if status < 200 or status >= 400:
                    row["error"] = body.get("detail") if isinstance(body, dict) else str(body)
                results.append(row)
                return status, body

        async def session(mode, index, session_number):
            transport = (httpx.AsyncHTTPTransport(local_address=f"127.0.0.{session_number + 2}")
                         if spread_loopback_addresses else None)
            headers = ({"X-Forwarded-For": f"198.18.0.{session_number + 1}"}
                       if simulated_proxy_clients else None)
            async with httpx.AsyncClient(base_url=base_url, timeout=10,
                                         transport=transport, headers=headers) as actor:
                path, body = BODIES[mode]
                body = {**body, "seed": 40_000 + index}
                status, created = await request(mode, actor.post, path, json=body)
                if status != 201:
                    return {"mode": mode, "created": False, "status": status,
                            "detail": created.get("detail") if isinstance(created, dict) else None}
                key = created["id"]
                endpoint = f"{path}/{key}"
                if mode in ("command", *TRAINED_CODES):
                    await request(mode, actor.post, f"{endpoint}/control", json={"speed": 4.0})
                first_tick = created.get("battle", {}).get("tick", 0)
                last_tick = first_tick
                turns_advanced = 0
                replay_status = None
                state = created
                for _ in range(polls):
                    await asyncio.sleep(poll_interval)
                    if mode in ("arena", "arena_learned"):
                        code, state = await request(mode, actor.post, f"{endpoint}/advance", json={"ticks": 60})
                        if code != 200:
                            break
                        last_tick = state.get("battle", {}).get("tick", last_tick)
                        if fetch_arena_replays and replay_status is None and state.get("battle", {}).get("finished"):
                            replay_status, recording = await request(mode, actor.get, f"{endpoint}/replay")
                            if replay_status == 200 and (not isinstance(recording, dict) or
                                                         recording.get("version") != 5 or
                                                         not recording.get("final", {}).get("finished")):
                                raise RuntimeError("Arena replay response is not a completed v5 recording")
                        continue
                    if mode in ("classic", "expanded"):
                        legal = state.get("legal_orders", [])
                        if legal and not state.get("state", {}).get("finished", False):
                            code, state = await request(mode, actor.post, f"{endpoint}/orders", json=legal[0])
                            if code != 200:
                                break
                            turns_advanced += 1
                    code, state = await request(mode, actor.get, endpoint)
                    if code != 200:
                        break
                    last_tick = state.get("battle", {}).get("tick", last_tick)
                return {"mode": mode, "created": True, "initial_tick": first_tick,
                        "final_tick": last_tick, "ticks_advanced": last_tick - first_tick,
                        "turns_advanced": turns_advanced,
                        "replay_status": replay_status}

        try:
            assignments = [(mode, index) for mode in modes for index in range(sessions_per_mode)]
            sessions = await asyncio.gather(*(session(mode, index, number)
                                              for number, (mode, index) in enumerate(assignments)))
        finally:
            stop.set()
            await monitor
    elapsed = perf_counter() - started
    by_mode = {}
    for mode in modes:
        rows = [row for row in results if row["mode"] == mode]
        replays = [row for row in rows if row["path"].endswith("/replay")]
        latencies = [row["latency_ms"] for row in rows]
        by_mode[mode] = {"requests": len(rows), "status_codes": dict(Counter(row["status"] for row in rows)),
                         "errors": sum(row["status"] < 200 or row["status"] >= 400 for row in rows),
                         "latency_ms_p50": percentile(latencies, 0.5),
                         "latency_ms_p95": percentile(latencies, 0.95),
                         "latency_ms_max": max(latencies) if latencies else None,
                         "replay_responses": len(replays),
                         "replay_bytes_max": max((row.get("response_bytes", 0) for row in replays), default=None),
                         "replay_latency_ms_p95": percentile([row["latency_ms"] for row in replays], 0.95),
                         "ticks_advanced": sum(row.get("ticks_advanced", 0) for row in sessions if row["mode"] == mode),
                         "turns_advanced": sum(row.get("turns_advanced", 0) for row in sessions if row["mode"] == mode)}
    return {"schema_version": 1, "base_url": base_url, "modes": list(modes),
            "source_address_mode": ("simulated_trusted_proxy" if simulated_proxy_clients else
                                    "distinct_client_sockets" if spread_loopback_addresses else "shared"),
            "source_address_note": ("Docker port mapping and production reverse proxies may still present one peer address to the API; inspect server logs before treating this as separate-client load."
                                    if spread_loopback_addresses else
                                    "Synthetic X-Forwarded-For values only model distinct clients behind a locally configured trusted proxy. Never use this option against a public service."
                                    if simulated_proxy_clients else None),
            "sessions_per_mode": sessions_per_mode, "polls": polls,
            "poll_interval_seconds": poll_interval, "concurrency": concurrency,
            "wall_seconds": elapsed, "requests_per_second": len(results) / elapsed,
            "sessions": sessions, "by_mode": by_mode,
            "request_errors": [row for row in results if row["status"] < 200 or row["status"] >= 400],
            "resource_samples": samples}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:10000")
    parser.add_argument("--modes", nargs="+", choices=MODES, default=list(MODES))
    parser.add_argument("--sessions-per-mode", type=int, default=2)
    parser.add_argument("--polls", type=int, default=12)
    parser.add_argument("--poll-interval", type=float, default=0.25)
    parser.add_argument("--concurrency", type=int, default=8)
    parser.add_argument("--container")
    parser.add_argument("--spread-loopback-addresses", action="store_true")
    parser.add_argument("--simulated-proxy-clients", action="store_true")
    parser.add_argument("--fetch-arena-replays", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = asyncio.run(probe(**{key: value for key, value in vars(args).items() if key != "output"}))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps({"wall_seconds": result["wall_seconds"], "by_mode": result["by_mode"]}, indent=2))


if __name__ == "__main__":
    main()
