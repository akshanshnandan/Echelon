# Phase 37A private multiplayer

## Play and verify locally

Requires Node 24, Python with `requirements-web.txt`, and a recent browser. From the repository root in PowerShell:

```powershell
npm ci --prefix web
npm run build --prefix web
npm run build:online --prefix web
$env:ECHELON_START_PYTHON = "1"
$env:PORT = "8791"
node web/dist-online/server.js
```

Open [Private Multiplayer](http://127.0.0.1:8791/multiplayer.html). Create a room and share its invitation link with the guest. The host controls map and size, and each seat can edit its own roster or use a preset. Save changes, ready both seats, then start. The host can return both seats to recruitment after the result. On a different device on the same network, open the host's LAN address and permit the chosen port through the host's firewall. Use HTTPS for a public service.

The browser stores the seat credential in session storage so the same tab can reload or reconnect. The invitation carries the room code only. A guest who has claimed a seat must reconnect from their original tab. Both armies continue to move and fight under their last orders during a disconnect.

To run the recorded two-browser scenario, install Playwright Chromium and FFmpeg, then run from `web/` with the server above active:

```powershell
$env:ECHELON_DEMO_URL = "http://127.0.0.1:8791"
node scripts/demo-multiplayer.mjs
node dist-online/server.js ../runs/multiplayer/demo-replay.json
```

Set `FFMPEG_EXE` when FFmpeg is outside PATH. Add `--no-video` to run the same two-browser gameplay and replay checks without FFmpeg. The demonstration uses two separate Chromium profiles driven by Playwright UI interactions, one per seat. FFmpeg places the uninterrupted browser recordings side by side. [Two-browser demonstration](two-browser-match.mp4)

The [recorded command stream](demo-replay.json) contains one order from each seat. Both clients agreed at tick 586 that Blue secured Orchard Vale. The offline verifier reproduced digest `b7a11d2f14cf3200f6a078458bf0e95f4173c7dbc9fa305855c85638c4a16ad6`.

The Phase 36B descendant branch reran the same independent-browser sequence with `--no-video`. Its newly recorded match verified digest `a0e72eb5f9158c551116700802f26f19ee6f8a55174a34d4a0293b0dfca9585b`. Real-time command arrival changes the match digest between runs; each accepted stream is verified against its own replay.

## Architecture and deployment

The existing public React shell and Field Command Canvas renderer remain the presentation layer. The dedicated room page reads server snapshots and interpolates positions and facing without predicting combat. The FastAPI service still serves the static site, original research, and legacy APIs. A small Node process hosts the online rooms and forwards other HTTP paths to FastAPI on loopback. The Docker image builds both the website and the bundled Node entry. The Node process starts and supervises the single Python process in the production-shaped launch above.

The match authority instantiates the existing TypeScript Field V5 engine with `stable-v1`. Its five fixed ticks per second use the standard engine step with no scripted single-player commander. The shared command methods now accept an explicit side, with blue as the compatibility default. The room resolves the side from the seat credential before validating commands. A network player never supplies a trusted side, tick, result, or state. Accepted canonical commands are recorded at their applied tick. Offline replay verification reconstructs both command streams, result and event digest in the same engine. Older single-player recordings retain their original command and simulation path.

The online authority exposes `OnlineMatch.submit(side, input)` and the same V5 snapshot and event types used by other renderers. Future local or remote controllers can consume a versioned observation and submit commands through that validator, with role and visibility handled by the room layer. The [participant and command contract](participant-contract.md) defines the boundary for an independent Arena V2 agent. The existing Arena baselines and leaderboard use their established protocol. This phase adds no policy execution service, spectator seat or public uploads.

The transport uses authenticated HTTP POSTs for commands and polling for snapshots. [Render supports inbound WebSockets](https://render.com/docs/websocket), but HTTP keeps this MVP on the existing same-origin stack and makes reconnect a credentialed snapshot request. Battle polls run at roughly five requests per second per browser. A long event-loop pause can slow simulation time because catch-up is capped at three ticks per pump.

The repository's Render service uses a single Docker web service. Bind the Node public listener to Render's `PORT`; route application paths and `/api/health` through the same listener. Keep one replica until room ownership is externalized. Free services can spin down or restart, so in-memory room and match state disappears when the process exits. [Render port binding](https://render.com/docs/web-services#port-binding) · [Free instance limits](https://render.com/docs/free)

## Limits and next steps

Rooms reserve two seats and remain in memory for 30 minutes after the last authorized activity. Capacity is 32 rooms and eight active matches per process, with 4, 8 or 15 formations per side. Recruitment currently uses the neutral roster and Crossroads or Orchard Vale; generated maps and national faction selection are not yet exposed in rooms. Orders are limited to ten per second per seat and 4,000 accepted commands per match. The request path applies bounded JSON bodies, opaque seat tokens, origin checks, and coarse burst limits. The shared room code is an invitation, so anyone who obtains it can claim the unoccupied guest seat. Production HTTPS is required to protect credentials in transit. Routes for legacy replays and online verification stay distinct.

The local load probe runs eight 15v15 matches, with both seats' snapshots cloned, serialized and compressed each tick. It estimates per-process work without remote network traffic, Python requests, or a Render CPU quota. Run it from `web/` using `node scripts/benchmark-multiplayer.mjs`. The compressed snapshot transport reduces outbound bandwidth but still sends complete states. Real-device WAN latency, paid/free instance capacity, and restart recovery need staging validation.

Two local runs under concurrent development workloads yielded 13–67 ms median and 214–745 ms p95 per eight-match batch. At five ticks per second the simulated snapshot stream totaled roughly 1.99 MB/s before compression and 0.18 MB/s after it. The 200 ms tick interval fell below p95 in both runs. Treat the eight-match limit as a resource ceiling and start with one active match on the free tier until a staging load test supports a higher target.

The production-shaped Node and FastAPI processes passed local HTTP smoke checks. Docker Desktop's daemon was unavailable locally. The GitHub Browser edition workflow built and exercised the container image on the feature branch; all six jobs passed.

Next milestones are a staging session with two human players, deployment smoke testing on Render, room recovery after restart, delta or push updates, and a read-only spectator role. The same command boundary can then host an AI controller with a versioned observation and action budget.

## Phase 36B descendant validation

- `npm test`: 106 passed across 21 files. Normal production, optimized local preview, and bundled online builds passed.
- Full website browser suite against the production-shaped local Node-to-FastAPI proxy: 26 passed, two optional ONNX cases skipped. Field Command production browser suite: 14 passed, two localhost-only V2 cases skipped. The two localhost V2 cases passed against Vite.
- Python `pytest`: 191 passed, one skipped, seven subtests passed. Python `unittest`: 87 passed.
- The no-video two-browser demonstration passed seat isolation, both commands, disconnect/reconnect, identical final snapshots, verified replay, and lobby return. The existing [unedited two-browser recording](two-browser-match.mp4) remains available; no new promotional video was generated.
- Desktop and mobile lobby screenshots were inspected. A mobile roster overflow was corrected; the 390-pixel lobby now has 390 pixels of document width and no browser console errors. Local review captures are in ignored `runs/multiplayer-review/`.
- A local 250-pump load probe without competing tests measured 7.4 ms median and 11.2 ms p95 for eight 15v15 rooms, with 1.99 MB/s uncompressed and 0.18 MB/s compressed snapshots. These results vary greatly with host load and do not establish Render capacity.
