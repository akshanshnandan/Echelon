# Staging test plan: WebSocket transport and v6 rooms

Status: **plan only. Nothing here has been deployed.** Every step that changes the
`echelon-multiplayer-staging` Render service (`srv-dc9eh6qfngtc73evds9g`, Oregon, one free Docker
replica, auto-deploy off) needs the owner's explicit approval and is done by the owner in the Render
Dashboard. Production (`echelon-browser`, deploys from `main`) is never touched by this plan.

Workstream B, M-B2. Protocol reference: [`PROTOCOL.md`](PROTOCOL.md) §9 (WebSocket), §10 (local
measurements), §11 (v6 rooms). Earlier staging practice: [`docs/phase37b-staging.md`](../phase37b-staging.md),
[`docs/phase39b/README.md`](../phase39b/README.md).

## 1. What is being tested

| Feature | Server switch | Client switch | Default when unset |
| --- | --- | --- | --- |
| WebSocket push transport | `ECHELON_MULTIPLAYER_WS=1` | `multiplayer.html?transport=ws` | HTTP polling only; socket upgrades get `404` |
| Experimental v6 rules | `ECHELON_MULTIPLAYER_RULESET=v6` | none (the room tells the client) | v5 |

Both are per-process environment variables, read at start-up. They are independent: test them one at a
time (stages B and C below) so a failure can be attributed. Neither changes the HTTP API, and polling
clients keep working on a WS-enabled server.

What has already been verified locally (not on staging): all transports produce the same per-seat view
(`ws.test.ts`); 8 × 15v15 rooms over WebSocket with forced drops every 3 s resumed 144 of 144 times
and every command ran exactly once (PROTOCOL.md §10); v6 recordings verify and are rejected if relabelled
(`match-v6.test.ts`). Staging adds what the laptop cannot show: a real TLS proxy (Render) in front of the
upgrade, internet latency, and two separate machines.

## 2. Preconditions (owner)

1. A green, verifier-accepted integration commit that contains Workstream B M-B1 + M-B2 (WebSocket server,
   client fallback, v6 rooms, v6 client label). Record its SHA as **CANDIDATE**.
2. In the Render Dashboard, record the staging service's current live deploy and commit as **ROLLBACK**
   (the deploy to restore in §6) and its current environment variables.
3. Confirm nobody else is using staging: room state is in memory, so a deploy or restart ends every room.
4. Tester machines: two browsers on two different networks if possible (for example home Wi-Fi and a phone
   hotspot). From `web/` on one machine: `npm ci` and `npx playwright install chromium` for the scripted check.

## 3. Stage A: candidate build with both switches off (baseline)

Owner: point staging at CANDIDATE, leave `ECHELON_MULTIPLAYER_WS` and `ECHELON_MULTIPLAYER_RULESET`
unset, trigger one manual deploy.

| # | Check | How | Pass |
| --- | --- | --- | --- |
| A1 | Health | `GET /api/health` | `ok` |
| A2 | Polling game | Two-browser match as in phase37b (create, invite, ready, start, orders, result, download replay) | Match completes, both seats see the same final clock and result |
| A3 | Socket refused cleanly | Open `multiplayer.html?transport=ws` and play a match | Plays normally on polling; the browser console shows the upgrade failing (`404`), nothing else breaks |
| A4 | Replay | `cd web; npm run build:online; node dist-online/server.js <downloaded.json>` | Prints `Verified <digest>` |
| A5 | Scripted check | `$env:ECHELON_DEMO_URL='https://echelon-multiplayer-staging.onrender.com'; node scripts/demo-multiplayer.mjs --no-video` | Exits 0 |
| A6 | Light probe | `$env:ECHELON_STAGING_URL='https://echelon-multiplayer-staging.onrender.com'; node scripts/probe-staging.mjs 8 1 20` | All rooms advance about 5 ticks/s; compare RTT with the phase37b table |

Stage A must pass before B. If it fails, the problem is in CANDIDATE itself, not in either switch.

## 4. Stage B: WebSocket on (v5 rules)

Owner: set `ECHELON_MULTIPLAYER_WS=1` on staging and restart (no new build needed).

| # | Check | How | Pass |
| --- | --- | --- | --- |
| B1 | Upgrade through Render | Both browsers open `multiplayer.html?transport=ws`; DevTools > Network > WS shows `/api/multiplayer/{code}/socket` with status `101` | `101`, frames flowing about 5 per second during battle |
| B2 | Match over the socket | Full match as A2 on `?transport=ws` | Completes; orders show on the opponent's screen within roughly one tick |
| B3 | Mixed transports | Host on `?transport=ws`, guest on plain `multiplayer.html` (polling) | Both play the same match; lobby edits and results reach both |
| B4 | Command acknowledgement | Issue a mixed order (for example Charge with infantry and cavalry selected) | Message names the refused regiments ("Charge: 2 of 5 regiments. 3 are not cavalry."); cavalry charges |
| B5 | Rejection reason | Optional (automated in `rooms-feedback.test.ts` and `ws.test.ts`): from the red tab's DevTools console, POST `{"type":"command","match":<id>,"action":{"type":"hold","ids":[<a blue id>]}}` to `/api/multiplayer/{code}/action` with the red seat's credentials, as `http.ts` sends them | `422` with `reason: "none_eligible"` and `refused[0].reason: "not_yours"`; blue regiment unaffected |
| B6 | Network drop and resume | During battle, switch one machine's network off for 5 s, then on (or DevTools > Network > Offline) | Client resumes without reloading; the seat shows disconnected only if the outage exceeds 10 s; no order is lost or duplicated |
| B7 | Reload resume | Reload one tab mid-battle | Seat restored from session storage, snapshot received, battle continues |
| B8 | Expired room is terminal | After a match, wait for the room to expire (30 min idle) or use a made-up code in the socket URL via DevTools | Socket closes `4404`; the client stops retrying and offers the lobby (it must not reconnect forever) |
| B9 | Polling fallback | Owner unsets `ECHELON_MULTIPLAYER_WS` and restarts while a `?transport=ws` client is open; then start a new match | After two failed upgrades the client polls; play continues |
| B10 | Confidentiality | In the red tab's WS frames during a blue charge preparation, look at blue units and events | No blue `orders`, `chargeTarget`, `chargeApproach` target or `charge_failed.target` for the opponent (PROTOCOL.md §4) |
| B11 | Replay | Download the replay of B2 and verify as A4 | `Verified <digest>` |
| B12 | Resource check | Render Metrics during B2 and the probe | CPU and memory in the same range as the phase37b table (about 0.01 CPU, 60–100 MB); no restarts |

Stop and roll back (§6) on: a failed upgrade through Render while the variable is set (B1), any desync
between seats, a duplicated or lost order, an endless reconnect loop, or a leaked enemy order (B10).

Known gap: `load-multiplayer.mjs` starts its own local server and cannot target staging, and there is no
remote WebSocket probe script. Staging WS evidence therefore comes from the browsers and the Playwright
demo with `ECHELON_DEMO_QUERY='?transport=ws'`. Keep to one or two concurrent rooms on the free instance.

## 5. Stage C: v6 rooms on

Owner: set `ECHELON_MULTIPLAYER_RULESET=v6` (keep stage B's setting as it is) and restart. Every room on
the server then uses `field-command-v6-experimental`; this is per process, so staging becomes a v6 server
for everyone until the variable is removed.

| # | Check | How | Pass |
| --- | --- | --- | --- |
| C1 | Label | Open a room | Lobby eyebrow and battle header show "Experimental rules v6" (absent on a v5 server) |
| C2 | Wire marker | `GET /api/multiplayer/{code}/state` with the seat token, or the first WS snapshot | `ruleset: "v6"`; frame units carry `regroupClear` and `chargeSector` |
| C3 | Regroup | Let a regiment rout and keep enemies more than 13 paces away for 15 s | It regroups once at morale 35 and holds. If it routs again, Rally is refused ("has already rallied once") |
| C4 | Inspection | Select and hover regiments | Formation, stance and approach lines appear exactly as on v5 |
| C5 | Replay version | Download the replay | `version` is `field-v6-online-v1`; verifies as A4. Editing it to `field-v5-online-v1` makes verification fail with "Online replay mismatch" |
| C6 | Both transports | Repeat one match on polling and one on `?transport=ws` | Same behaviour |

Stage C changes game rules for every staging player. Announce it to testers before the restart and
remove the variable afterwards unless the owner decides otherwise.

## 6. Rollback

Each stage rolls back on its own:

- **C**: remove `ECHELON_MULTIPLAYER_RULESET` and restart. New rooms are v5. v6 replays already downloaded
  still verify, because the verifier accepts both versions regardless of the server setting.
- **B**: remove `ECHELON_MULTIPLAYER_WS` and restart. `?transport=ws` clients fall back to polling.
- **A**: redeploy ROLLBACK from the Render Dashboard and restore the recorded environment variables.

Rooms in memory are lost on every restart or redeploy; tell testers first.

## 7. Report

Record for each check: pass or fail, time, browser and network, and any console errors. For B2, B6 and C6 note
the felt responsiveness. Attach the Render metrics screenshots and the replay digests. File the report under
`docs/multiplayer/` (for example `STAGING_RESULTS_<date>.md`) and post the summary to the coordinator. Whether to
make WebSocket or v6 a default is a separate owner decision after this report; this plan does not propose it.

The M-B3 and M-B4 flags (limits, trusted proxy hops, seamless rooms, matchmaking, catch-up pacing) have
their own checklist: [`STAGING_ROLLOUT.md`](STAGING_ROLLOUT.md).
