# Live AI Arena: local development milestone

![Authentic browser capture of a live scripted Command match](phase21_live_arena.png)

The Laboratory now offers a live, server-authoritative AI-versus-AI Command v4 match beside the historical recording archive. Visitors can pair the three programmed generals on 4v4, 8v8, or 15v15 maps. They can choose a map, seed, and legal roster, pause or resume browser-driven simulation, change request pace, inspect the battlefield and events, and download the completed v5 recording. The Python server advances a bounded number of deterministic ticks per request, gives both armies a decision opportunity every 30 ticks, and verifies the recording from commands and states before download. The viewer only reads recorded states.

When the operator explicitly enables `ECHELON_ENABLE_COMMAND_ONNX=1` in an image with ONNX Runtime, three hash-pinned PPO actors appear alongside the programmed generals. Any pair can compete in standard 4v4 Command v4; human-versus-PPO play remains available through the Play setup. Learned models are experimental, selected using development evidence, and have no reserved final-test score. The public site still has inference disabled by default. An unavailable or incompatible model produces a clear error; the service never substitutes a scripted general.

The v5 recording stores both agents' identifiers, decision cadence and order, every authoritative command, periodic state checkpoints, events, and the final state. Verification replays the commands through Command v4 and does not require ONNX files. Scripted generals may issue several formation orders at an opportunity, while PPO agents select one v1 candidate; live matches are complete-system comparisons, not equal-command-budget algorithm rankings. The archived equal-budget benchmark remains separate.

The API accepts only named built-in generals, legal rosters, supported maps/sizes, and a bounded seed. Advancement accepts 1–60 ticks. Existing session TTL and trained-session caps apply, with a separate default cap of 12 active Arena sessions (`ECHELON_MAX_ARENA_SESSIONS`); a per-session lock serializes concurrent advancement. The completed recording is verified once and cached. Training and tournaments are unavailable through HTTP.

## Local production-style probe

Both Docker images built with the new Arena code. In a one-worker, one-CPU, 512 MiB optional-inference container, a fresh eight-session probe ran two sessions each of scripted Command, programmed-versus-programmed Arena, fixed-versus-mixed 50K PPO Arena, and human-versus-fixed 50K PPO Command. It made 108 HTTP requests with zero errors in 3.54 seconds, advanced 2,141 aggregate Command ticks, and measured p95 request latency of 41.0–46.8 ms by mode. Docker samples showed 0.2–35.6% of one CPU and 11.91–12.02% of the 512 MiB memory cap. See `command_http_load_live_arena_eight_v1.json`.

The default 256 MiB / one-CPU image advertised only the three programmed agents. A real HTTP Arena creation and 30-tick advance returned both agents' first decisions. ONNX Runtime is absent from that image.

A separate 12-session probe across Classic, Expanded, scripted Command, scripted Arena, learned Arena, and trained Command made 272 requests; eight returned HTTP 429 from the existing 120-write/minute per-address guard. Those are expected throttles under a burst from one client address. Its artifact is `command_http_load_live_arena_v1.json`; it must not be represented as a zero-error capacity result. Neither few-second probe supports a sustained production hosting recommendation.

Reproduce locally after building the frontend:

```powershell
.venv\Scripts\python.exe -m uvicorn echelon.web_api:app --host 127.0.0.1 --port 8000
.venv\Scripts\python.exe -m pytest -q tests/test_command_live_arena.py
cd web
npm run test:e2e
```

For optional learned-agent play, install `requirements-onnx-runtime.txt` or use `docker build --build-arg ECHELON_WITH_ONNX=1 -t echelon-onnx:local .`, then set the operator flag in that local process. The [capacity note](command_http_capacity_v1.md) covers short local probes. Sustained production concurrency, proxy behavior, and public hosting resources still require validation; no hosting configuration was changed.

The eight-session probe can be repeated against a fresh optional container with:

```powershell
docker run -d --name echelon-live-probe --memory 512m --cpus 1 -p 10010:10000 -e ECHELON_ENABLE_COMMAND_ONNX=1 echelon-onnx:local
.venv\Scripts\python.exe scripts/load_test_web.py --base-url http://127.0.0.1:10010 --container echelon-live-probe --modes command arena arena_learned trained_fixed --sessions-per-mode 2 --polls 12 --poll-interval 0.1 --output runs/live-arena-load-repeat.json
docker stop echelon-live-probe
docker rm echelon-live-probe
```
