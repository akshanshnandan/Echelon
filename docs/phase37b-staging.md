# Phase 37B internet playtest staging

## Isolation and launch

- Production: `main` at `cb7dffcaaa17436aac922596a99ff0e6d56f29c0`, Render `echelon-browser`, live at `https://playechelon.org`. It auto-deploys only `main`.
- Multiplayer: `feat/online-multiplayer`, separate worktree. No merge into `main`.
- Staging: [echelon-multiplayer-staging](https://echelon-multiplayer-staging.onrender.com/multiplayer.html), Render service `srv-dc9eh6qfngtc73evds9g` in Oregon. Free Docker web service, one replica, auto-deploy off. The initial deployment of `448f625` was live and passed public-URL match verification. Later branch commits require an explicit staging deploy.

The Docker image builds the React site and bundled Node room authority. Node listens on Render's public `PORT`, starts Python Uvicorn on loopback port 8000, and forwards other site and API paths to Python. Both the Node room routes and forwarded `/api/health` were checked over HTTPS. Render's service currently uses a TCP readiness check; the HTTP health route is separately verified. The staging environment uses `ECHELON_MAX_SESSIONS=256` and `ECHELON_SESSION_TTL=3600`. `ECHELON_START_PYTHON=1` and `PORT=10000` are image defaults; Render supplies its public port. There are no secret environment variables on staging.

Two humans can open the staging URL on separate devices. The host chooses **Create private room** and shares **Copy invite**. The guest opens that full HTTPS link, selects **Join room**, and claims the red seat. Each player chooses an army and selects **Ready to fight**; the host selects **Start match**. Select a friendly regiment, then click or tap ground or an enemy to order it. After the result, either player can download the verified JSON replay, and the host can return both seats to the lobby. Reload the same browser tab to reconnect; the seat token lives in that tab's session storage and is never placed in the invitation URL. A guest who loses the original tab cannot reclaim a reserved seat until the room expires. Treat invite links as private; anyone with the code can take an unclaimed guest seat.

## Public-URL validation

The unedited Playwright scenario used two independent Chromium contexts against the staging HTTPS origin. Both seats issued UI orders, a red attempt to order blue infantry was rejected, red disconnected and reconnected, both clients reached the same final frame, and the downloaded replay verified offline with digest `f7f4851005d36aa8adb78a5372e6515a548220a6b6144e9d18fb20cd19080047`. Both returned to the lobby. This proves public internet routing and independent browser sessions; it is not a human test on two separate physical networks.

The HTTP probe ran from the developer's machine to Oregon with a 200 ms polling interval. It creates rooms, issues one command per side, and measures request round trips. The first probe ran while other abandoned rooms were still simulating on the old server build. Results are short samples, not capacity guarantees:

| Setup | Duration | Snapshot samples | RTT median / p95 | Command RTT | Ticks advanced | Average JSON state |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| One 8v8 room | 20 s | 118 | 86 / 405 ms | 73, 77 ms | 100 | 12.7 KB |
| Two concurrent 15v15 rooms | 20 s | 256 | 84 / 125 ms | 84–91 ms | 105, 100 | 23.3 KB |

Render minute-level metrics during the playtest showed roughly 0.003–0.014 CPU cores and 58–76 MB of memory. The sample combines site traffic, a completed 4v4 match, and the short probes; it cannot isolate per-room CPU or predict free-tier capacity. The existing local eight-room 15v15 benchmark measures 7.4 ms median and 11.2 ms p95 for a 250-pump batch without network traffic. Use one active staging room initially and monitor before increasing load.

Five-tick-per-second HTTP polling remained usable in the tested internet sessions. Orders were acknowledged in under 100 ms in the short probes, and 100 ticks advanced in 20 seconds. The occasional 405 ms snapshot request caused no observed command loss or replay divergence. WebSockets are supported by [Render](https://render.com/docs/websocket) but are deferred until human playtesting reveals a sustained responsiveness or bandwidth problem.

Room expiration is 30 minutes without authorized activity. The updated branch pauses an active simulation after both seats have been disconnected for 10 seconds and resumes on reconnect. This and room expiration have fake-clock unit tests; a 30-minute wall-clock expiry test on the staging service has not been run. Room state and replays are in memory. A free-instance spin-down, restart, or deploy loses them. Staging uses one replica and should remain that way until room ownership and persistence are externalized.

## Feature-gated V2 signup

The landing page's optional V2 playtest signup appears only when both `ECHELON_PLAYTEST_SIGNUP=1` and `ECHELON_PLAYTEST_SIGNUP_DB` point to an absolute path outside the repository in an existing private directory. The staging service does not set these variables, so it does not accept or display email signup. The production service remains unchanged. Enabling this on Render requires durable private storage, which has not been provisioned; obtain owner approval before adding a paid disk or datastore.

The signup asks for explicit email consent and explains its purpose. The server validates addresses, limits requests, rejects a honeypot field, records consent version and time in a SQLite file with restrictive file permissions, and deletes records older than 90 days when the store is accessed. It exposes no listing API. A random removal token is returned only to the submitting browser and stored in local storage; the email is never sent to PostHog. The `multiplayer_interest` and `playtest_signup` analytics events contain no email and are emitted only under the existing independent analytics opt-in. The MVP does not verify email ownership or send invitations; keep it gated until the owner approves the storage and mailing workflow.

For local signup review, set `ECHELON_PLAYTEST_SIGNUP=1` and `ECHELON_PLAYTEST_SIGNUP_DB` to a private absolute path outside this checkout before starting Python. The database directory must already exist and must not be a static site directory. The browser test `web/e2e/playtest-signup.spec.ts` exercises consent, submission and removal when the gate is enabled, and skips when disabled.

## Reproduction and limits

From `web/`, with a staging URL intentionally selected:

```powershell
$env:ECHELON_DEMO_URL = 'https://echelon-multiplayer-staging.onrender.com'
node scripts/demo-multiplayer.mjs --no-video
$env:ECHELON_STAGING_URL = 'https://echelon-multiplayer-staging.onrender.com'
node scripts/probe-staging.mjs 8 1 20
node scripts/probe-staging.mjs 15 2 20
```

The probes create real rooms and battles. Avoid repeated runs on the free service. No replay survives a server restart. The browser demo checks gameplay and replay integrity but does not simulate two human players on different physical networks. A real two-person playtest, restart recovery, email verification, and storage provisioning remain outstanding.
