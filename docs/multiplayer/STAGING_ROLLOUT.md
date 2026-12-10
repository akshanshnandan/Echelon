# Staging rollout checklist: M-B3 and M-B4 flags

Status: **checklist only. Nothing here has been enabled or deployed, and nothing in this document touches
Render.** Every step below changes the `echelon-multiplayer-staging` service, so each one needs the owner's
explicit approval, and the owner makes the change in the Render Dashboard. Production (`echelon-browser`)
is never part of this checklist.

Workstream B. This document follows [`STAGING_TEST_PLAN.md`](STAGING_TEST_PLAN.md), which covers
WebSocket and v6. References:
- [`PROTOCOL.md`](PROTOCOL.md) §12 (seamless rooms and pacing) and §13 (quick match, battle list and limits).
- [`MATCHMAKING.md`](MATCHMAKING.md) for the M-B4 design.

## 1. Flags and order

Every variable is read once when the process starts. Changing a variable therefore means a restart, and a
restart ends every room, because room state lives only in memory. Change **one variable per restart**, so
that any failure can be traced to it. Leave a step enabled only after its probes pass.

| Step | Variable | Value | What it does | Depends on |
| --- | --- | --- | --- | --- |
| 1 | `ECHELON_MULTIPLAYER_LIMITS` | `1` | Closes a room after 2 min with no request from any seat. With step 2, it also caps open rooms per client. | none |
| 2 | `ECHELON_TRUSTED_PROXY_HOPS` | `1` (**unverified**, see §3) | Keys the per-address budgets, the WS per-IP cap and the rooms-per-client cap on the client address taken from `X-Forwarded-For` | step 1 (the probe needs the cap) |
| 2a | `ECHELON_MULTIPLAYER_ROOMS_PER_CLIENT` | leave unset (2) | Per-client room cap, 1–32 | step 2 |
| 3 | `ECHELON_MULTIPLAYER_SEAMLESS` | `1` | Spectator seats, disconnect pause with a 90 s grace per seat, rematch votes, `view.room` extras | none |
| 4 | `ECHELON_MULTIPLAYER_MATCHMAKING` | `1` | Quick-match queue. With step 3, also the public battle list and the host's `listing` action | steps 2 and 3, recommended 1 |
| 5 | `ECHELON_MULTIPLAYER_CLOCK` | `catchup` | Catch-up tick pacing instead of `legacy` | **blocked until the re-soak (§5)** |
| opt | `ECHELON_MULTIPLAYER_METRICS` | `1` | Writes a `METRICS {...}` log line each second (`clock`, `reaped`, `deferred`, lag percentiles). Use it only during a probe window, then unset it. | none |
| opt | `ECHELON_PROXY_PROBE` | `1` | Logs `PROXY {peer, forwarded, hops, key}` for the first 16 room-creating requests after a restart, then stops (§3, step 2). The lines contain client addresses, so set it only for the step 2 window. | none |

Why this order:
- **LIMITS first.** It only removes abandoned rooms, so it is the lowest-risk step. It also gives the step 2
  probe something it can observe.
- **Hops before matchmaking.** Without trusted hops the queue cannot tell clients apart. One client can
  post twice and is paired with itself at once, so it opens rooms through the queue with only the create
  budget (12 a minute per socket address) as a limit, and the per-client room cap does not apply.
  With hops, each client has one waiting ticket, and a quick-match room counts against both players' caps.
- **SEAMLESS before matchmaking.** The battle list points at spectator seats, so it stays off without SEAMLESS.
- **The clock last.** It is the only step with a measurement still outstanding.

The `ECHELON_MULTIPLAYER_WS` and `ECHELON_MULTIPLAYER_RULESET` settings are independent of these steps.
Record whichever values `STAGING_TEST_PLAN.md` left in place, and do not change them in this rollout.

## 2. Preconditions (owner)

1. **CANDIDATE.** Choose a green integration commit, accepted by the verifier, that contains M-B3 and M-B4,
   and record its SHA as CANDIDATE.
   - M-B3 (e4fffcb) is in `integration/next` 43609ae.
   - M-B4 (295a831 on `feat/ws-b-tactics-network`) is waiting for review and is not merged yet.
2. **Baseline.** Stage A of `STAGING_TEST_PLAN.md` must pass on CANDIDATE with every flag above unset.
   CANDIDATE with every flag off must behave exactly like the current server.
3. **ROLLBACK.** Record the current live deploy, its commit and its full environment as ROLLBACK.
4. **Testers.** Announce every restart to testers, and make sure nobody else is playing on staging.
5. **Two networks.** The testers need two different public addresses, for example home broadband and a phone
   hotspot. Check that the addresses really differ, because some carrier NAT setups share addresses.

Probe setup (Windows PowerShell 5.1, from any machine). `curl.exe` is the real curl, not the PowerShell
alias. Inside single quotes, JSON quotes must be escaped as `\"`.

```powershell
$u = 'https://echelon-multiplayer-staging.onrender.com/api/multiplayer'
function post($path, $body = '{}', $extra = @()) {
  curl.exe -s -w " HTTP %{http_code}`n" -X POST -H 'Content-Type: application/json' @extra -d $body "$u/$path" }
```

## 3. Step-by-step probes and rollback

Each step lists its probes. If any probe fails, roll back that step alone by removing the variable and
restarting. Earlier steps stay enabled. Every restart drops the open rooms, so tell testers before each one.

### Step 1: LIMITS

| # | Probe | Pass |
| --- | --- | --- |
| L1 | `post create`, then save the `code` and `token` from the response | `201 {code, token}` |
| L2 | `curl.exe -s -H "Authorization: Bearer <token>" "$u/<code>/state"`, sent at once | `200` |
| L3 | Wait 150 s without polling, then repeat L2 | `404 Room code expired or does not exist` (the room was reaped) |
| L4 | Two-browser match as in Stage A, A2, including a 60 s pause in the lobby with both tabs open | The match completes, and neither the lobby nor the battle is closed while a tab is open |
| L5 | With METRICS on, read the Render logs | `reaped` appears in the `METRICS` line and goes up after L3 |

Watch afterwards: complaints that a waiting lobby closed. A visible tab polls far more often than once
every 2 min, and so does a background tab, even under browser throttling. A closed tab or a sleeping laptop
does lose the room after 2 min. This is the intended behaviour.

Rollback: remove `ECHELON_MULTIPLAYER_LIMITS` and restart. Silent rooms then last 30 min again.

### Step 2: TRUSTED_PROXY_HOPS (empirical check)

**Status: unverified.** It is not yet known how many proxies Render puts in front of Node, or whether Render
appends the client address to `X-Forwarded-For` or replaces it. The value `1` assumes one Render proxy that
appends the address. Nothing on the laptop can confirm this, so it must be confirmed with the probes below,
with LIMITS already on. Until then, record the value as **unverified** in the staging results.

How the server reads the header (`clientIp`, `http.ts`): with `n` hops, it uses the `n`-th entry from the
right of `X-Forwarded-For`. If the header is missing, has too few entries or is malformed, it uses the
socket peer. A value that is too low merges every client into the proxy's address, so everyone shares one
budget. A value that is too high trusts an entry the client wrote itself, so a client can spoof its address.

Set `ECHELON_TRUSTED_PROXY_HOPS=1` and `ECHELON_PROXY_PROBE=1` together (one restart), then run these
probes in order, within 2 min, so that the rooms are not reaped mid-test:

| # | From | Probe | Pass | Failure means |
| --- | --- | --- | --- | --- |
| H0 | Network A | Look up network A's public address (router status page or the phone's network details), then `post create` once and read the Render logs | One `PROXY` line whose `key` is network A's public address. `forwarded` shows the full chain: the entries to the right of A's address are the proxies, and the right hop value is their count plus one (one proxy gives just `A`, which needs hops `1`). | `key` is some other address: hops is wrong. Count the entries right of A's address in `forwarded` and use that number plus one. |
| H1 | Network A | `post create` three times | `201`, `201`, then `429` with `reason: "rooms-per-client"` | `201` the third time: the cap is off. Check that LIMITS is set and hops is between 1 and 4. |
| H2 | Network B | `post create` once | `201` | `429 rooms-per-client`: clients are not told apart. Hops is too low (an extra proxy in front) or Render sends no `X-Forwarded-For`. Try `2`, then repeat H1–H4. |
| H3 | Network A | `post create '{}' @('-H','X-Forwarded-For: 198.51.100.23')` | `429 rooms-per-client` | `201`: the forged entry was trusted, so hops is too high. Lower it, then repeat H1–H4. |
| H3b | Network A | Only when testing hops `2`: as H3 with `'X-Forwarded-For: 198.51.100.23, 198.51.100.24'` | `429 rooms-per-client` | As H3 |
| H4 | Network A | Wait 150 s, then `post create` | `201` (reaping freed the slots) | |
| H5 | Both | Two-browser match from networks A and B, plus a spectator if SEAMLESS is on | It plays normally. No unexpected `429 Too many requests`. | Shared buckets again: re-check H2 |

Record the value as **verified** only when H0, H2 and H3 (and H3b for hops `2`) all pass, then remove
`ECHELON_PROXY_PROBE` and restart. If no value passes, unset both variables and report it. Keeping hops `0`
is safe. It is the current behaviour, with shared budgets behind the proxy if Render's socket peer is a
shared proxy address.

**Why H0 is needed (edge proxies).** H1–H3 alone cannot tell the real client address from a proxy's egress
address. Suppose a second proxy (a regional Render edge, or Cloudflare) sits in front of the one that
writes the header. Then hops `1` keys on that edge's address. Networks A and B may still reach different
edges, and a forged entry lands further left and is ignored, so H2 and H3 both pass. Meanwhile, every
player behind the same edge shares one budget and one room cap. Only a key equal to the tester's own public
address (H0) rules this out. Repeat H0 from network B as well.

Rollback: remove `ECHELON_TRUSTED_PROXY_HOPS` (and `ECHELON_PROXY_PROBE`) and restart. The limits then key
on the socket peer again, and the rooms-per-client cap switches off by itself.

### Step 3: SEAMLESS

| # | Probe | Pass |
| --- | --- | --- |
| S1 | `post spectate '{\"code\":\"000000000000\"}'` | `404 Room code expired or does not exist`. When the flag is off, the reply is `404 Unknown multiplayer endpoint`. |
| S2 | Two-browser match. A third browser opens `multiplayer.html?spectate=<code>` | The spectator sees the battle about 30 s behind live, with no seat controls. The players see the spectator count. |
| S3 | Mid-battle, take one player offline for more than 10 s, then bring it back within 90 s | Both players see the pause banner (`.room-banner[data-kind]`). The other player's orders are refused with "paused". The battle resumes when the player returns, with no fast-forward. |
| S4 | Take one player offline for longer than its 90 s grace | The battle resumes without that player once the grace runs out |
| S5 | Both players vote for a rematch on the result screen | A new battle starts with the same settings and armies |
| S6 | Download the replay from S2, then run `node dist-online/server.js <file>` (built from CANDIDATE) | `Verified <digest>` |

Rollback: remove `ECHELON_MULTIPLAYER_SEAMLESS` and restart. Spectator and rematch requests then return
`404` or `400`. Ordinary matches are unchanged.

### Step 4: MATCHMAKING

| # | Probe | Pass |
| --- | --- | --- |
| M1 | `curl.exe -s -w " HTTP %{http_code}" "$u/quick"` (no ticket) | `403 A quick-match ticket is required`. When the flag is off: `404`. |
| M2 | `curl.exe -s "$u/rooms"` | `200 {rooms: []}`. When SEAMLESS is off: `404`. |
| M3 | Two browsers on networks A and B both press Quick match with the same size | Both are paired into one room within a few seconds and can play. The room shows `listed`. |
| M4 | During M3, a third browser opens the battle list | The M3 battle is listed, with its map name and a "started ago" time rounded down to 10 s, and **Watch** opens a spectator seat |
| M5 | From network A, `post quick` twice | Both replies return the **same** ticket. If they differ, hops is not identifying clients, so go back to step 2. |
| M5b | From network A, `post create` twice (2 open rooms), then `post quick` | `429` with `reason: "rooms-per-client"`: quick-match rooms count against the same cap |
| M6 | One browser searches, then presses Cancel | The search stops (`DELETE` returns 204), and that player is not paired later |
| M7 | The host of an ordinary room toggles listing (the API only; there is no lobby toggle yet) | The room appears in M2 and leaves it after the result |
| M8 | When the M3 battle ends | It leaves the list once the spectator feed reaches the result |

Rollback: remove `ECHELON_MULTIPLAYER_MATCHMAKING` and restart. The Quick match and battle list panels hide
themselves (the client probes for them). A search in an open tab ends with "Your place in the queue
expired".

### Step 5: CLOCK=catchup (blocked)

Do not enable this until the re-soak in §5 has passed. After that:

| # | Probe | Pass |
| --- | --- | --- |
| C1 | With METRICS on, read the Render logs | `clock: "catchup"`. `lagP95` is no worse than in a `legacy` baseline window recorded just before the switch. |
| C2 | Two-browser match, with stopwatch time compared against the battle clock | The battle clock keeps up with real time (`legacy` drops time when the server is late) |
| C3 | Download and verify the replay as in S6 | `Verified <digest>` (pacing never changes the result) |

Rollback: remove `ECHELON_MULTIPLAYER_CLOCK` and restart. `legacy` is the default.

## 4. Stop conditions (for any step)

Roll back the current step at once if any of these happens:
- the seats desynchronise, or a replay fails verification;
- an order is lost or duplicated;
- a room that someone is using is closed;
- an unexpected `429` or `503` appears in normal play;
- an endless reconnect loop starts;
- the instance restarts on its own, or memory keeps climbing above the Stage A range (about 60–100 MB);
- an enemy's orders show up in a seat's view.

Report what happened before trying the step again.

## 5. Re-soak prerequisite

`ECHELON_MULTIPLAYER_CLOCK=catchup` stays opt-in and blocked on staging until the post-fix re-soak has run.
The background is in PROTOCOL.md §12.7: before fix 6d9d27a, catchup ran slower than legacy at 16 or more
rooms. The fix has not been measured yet.

- **When it can run:** in an exclusive heavy window on the host, after a busy-loop check that reaches at
  least 90 % of one core. Until then, every number would be throttled and would prove nothing. The
  coordinator keeps this item queued.
- **What it runs:** paired legacy/catchup soaks at `http-16`, `http-16 --stress 4` and `ws-24`, plus
  `catchup-spec-8` with spectators (scripted, about 10 min).
- **Pass:** catchup's `realTime` is no lower than legacy's in every pair, with 0 room or shadow failures, and
  every spectator reaches the live delayed view.
- **Where the results go:** PROTOCOL.md §12.7, `docs/workstreams/b-tactics.md` §10.4 and
  WS_DEFAULT_READINESS criterion 8, posted to the coordinator.

The other steps do not depend on this soak. Two related measurements are still missing:
- The MATCHMAKING+LIMITS soak (MATCHMAKING.md, the "Load" plan: 64 tickets pairing into 32 rooms) needs a
  queue mode in the load harness and has not been run. One or two quick-match pairs on the free staging
  instance are within what has been tested locally. Do not invite wider traffic to the queue before that
  soak.
- No capacity figure exists yet. Keep staging to one or two concurrent rooms, as `STAGING_TEST_PLAN.md`
  advises.

## 6. Report

Record these for each probe:
- pass or fail, and the time;
- the network (A or B);
- the hops value under test;
- the HTTP status codes.

File the results as `docs/multiplayer/STAGING_RESULTS_<date>.md` beside the `STAGING_TEST_PLAN.md`
results. They must state whether `ECHELON_TRUSTED_PROXY_HOPS` is **verified** or **unverified**, and which
value passed H0, H2 and H3. Making any of these flags a default is a separate owner decision after the report.
This checklist does not propose it.
