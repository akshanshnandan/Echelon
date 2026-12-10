# Echelon multiplayer protocol

Owner: Workstream B (tactics-network). Status: documents the **production HTTP polling protocol as of
`origin/main` eb2b527** exactly, followed by measured behaviour and known weaknesses. Additions made on
`feat/ws-b-tactics-network` are marked **[B-addition]** and are backward compatible: an eb2b527 client keeps
working against the new server.

Source of truth: `web/src/multiplayer/{server,http,rooms,match,protocol}.ts`, client `web/src/multiplayer/main.tsx`.

## 1. Process and hosting

| Item | Value |
| --- | --- |
| Server | `node dist-online/server.js` (built by `npm run build:online`, Vite SSR bundle of `server.ts`, target node24) |
| Port | `PORT` env, default `8790` |
| Bind address | `127.0.0.1` when `ECHELON_LOCAL_PREVIEW=1`; `0.0.0.0` when the Python site is spawned (`ECHELON_START_PYTHON=1`); otherwise `127.0.0.1` |
| Other routes | `/arena-local/*` (Workstream C, only with `ECHELON_UNIFIED_PREVIEW=1`); everything else is relayed to `ECHELON_WEB_UPSTREAM` or the spawned uvicorn (`ECHELON_PYTHON_PORT`, default 8000), else `404 {error:"Not found"}` |
| Replay verify mode | `node dist-online/server.js <recording.json>` prints `Verified <digest>` or throws |
| HTTP timeouts | `requestTimeout` 10 s, `headersTimeout` 8 s |
| Simulation clock | `rooms.pump()` every 40 ms; a battle advances one tick per 200 ms (`stepSeconds` = 0.2 s), at most 3 catch-up ticks per pump, then the schedule resets to `now + 200` (no unbounded catch-up) |
| Telemetry **[B-addition]** | `ECHELON_MULTIPLAYER_METRICS=1` prints `METRICS {at, cpuUserUs, cpuSystemUs, rss, heapUsed, pumpMs, pumps, rooms, battles, commands, ws?}` once per second. `commands` = commands recorded by all live matches; `ws` (only with `ECHELON_MULTIPLAYER_WS=1`) = `{sockets, seats, ...totals}` from `createOnlineSocket().stats()` (snapshots, deltas, duplicates, closes). Off by default. |

All state lives in one process's memory (`Rooms`). A restart loses every room. There is no horizontal scaling.

## 2. Endpoints

All paths are under `/api/multiplayer/`. Room code: 12 upper-case hex characters (`/^[0-9A-F]{12}$/`,
`randomBytes(6)`). Seat token: 43-character base64url (`randomBytes(32)`), sent as
`Authorization: Bearer <token>` (`/^Bearer ([\w-]{43})$/`).

| Method & path | Body | Success | Errors |
| --- | --- | --- | --- |
| `POST create` | any JSON object (ignored) | `201 {code, token}`; caller holds **blue** (host) | 503 "All rooms are in use" (32 rooms) |
| `POST join` | `{code}` | `200 {code, token}`; caller holds **red** | 400 invalid code; 404 expired/unknown; 409 "Both seats are reserved" (red taken or a match exists) |
| `GET {code}/state` | — | `200 RoomView` | 403 no/foreign token; 404 room gone |
| `POST {code}/action` | `RoomAction` | `200 RoomView` (the post-action view is the acknowledgement) | see §4 |
| `GET {code}/replay` | — | `200 MatchRecording` (verified once by re-simulation, then cached) | 409 "The replay is available after the battle" |

Common request rules (checked in this order):
1. Per-IP fixed 60 s windows keyed `ip:create` (12), `ip:write` (1200 POSTs), `ip:read` (9600 GETs). Over budget →
   `429 "Too many requests"`. More than 4096 live windows → `503 "Request capacity reached"`.
2. POST with an `Origin` header: its host must equal `Host` or `ECHELON_DEV_ORIGIN`, else 403. POSTs without
   `Origin` are accepted (non-browser clients).
3. POST bodies: `Content-Type` exactly `application/json` (415), ≤ 4096 bytes (413), a JSON object (400).
4. Unknown path 404, wrong method 405, any non-`RoomError` exception → `500 "Multiplayer service error"`.

Every response is JSON with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Vary: Accept-Encoding`;
bodies over 2048 characters are gzip level 1 when `Accept-Encoding` lists gzip. Errors are `{error: string}`.
**[B-addition]** Errors may carry extra machine-readable fields next to `error` (e.g. `reason`); old clients ignore them.

## 3. Types (`protocol.ts`)

```ts
type RoomSettings = { size: 4 | 8 | 15; map: "crossroads" | "orchard" };
type Seat = { army: UnitKind[]; ready: boolean; connected: boolean };
type RoomView = { code: string; side: "blue" | "red"; settings: RoomSettings;
  seats: Partial<Record<Side, Seat>>;
  match: null | { id: number; frame: Frame; events: Event[] } };   // events: last 48 within 40 ticks
  // [B-addition] optional `ruleset?: "v6"` and `version: "field-v6-online-v1"`, only on a v6 server (§11)
type MatchRecording = { version: "field-v5-online-v1"; setup: Setup;
  commands: { tick: number; side: Side; action: Command }[]; final: Frame; digest: string };
```

`connected` = the seat made any authenticated request in the last 10 s. `frame` is the authoritative `FieldV5`
frame (both armies). On eb2b527 it was sent in full, including the enemy's queued orders and charge/approach
targets. **[B-addition]** During the battle the enemy's intent is hidden per seat (§4 "Hidden enemy intent");
after the result the full frame is sent again.

## 4. Room actions (`POST {code}/action`)

| `type` | Who / when | Fields | Effect / errors |
| --- | --- | --- | --- |
| `settings` | host, lobby | `size` 4/8/15, `map` | Changing size redrafts both armies (Vanguard/Bulwark defaults); clears both ready flags. 400 invalid; 403 not host; 409 match exists |
| `army` | either, lobby | `army: UnitKind[]` | Must pass `legalArmyV3(army, size, size×115)`; clears own ready. 400 otherwise |
| `ready` | either, lobby | `ready: boolean` | 400 if not boolean |
| `start` | host, lobby | — | Both seats ready **and** connected (409); fewer than 8 battles running server-wide (503). Creates `OnlineMatch`, `match.id` = room serial (1, 2, …), first tick 200 ms later |
| `command` | either, battle | `match: id`, `action: Command` | 409 if `match` ≠ current id or no match; 429 "Orders are arriving too quickly" over 10 accepted-or-rejected commands per second per seat; 422 "Order rejected by the battlefield" when the engine refuses |

**[B-addition] Command acknowledgement and rejection reasons.** A successful `command` response is the usual
`RoomView` plus `ack: {tick, accepted: number[], ignored: Refusal[]}` where `tick` is the tick the command was
recorded at, `accepted` the ids that obey and `ignored` the ids the engine silently skips (`Refusal = {id, reason}`,
e.g. a routing regiment in a move order). A refused command is still `422`, and the body becomes
`{error, reason, refused}`: `error` keeps the old prefix and appends a sentence (`"Order rejected by the battlefield:
Charge: 2 of 8 regiments. 6 are not cavalry."`), `reason` is a code (`invalid_command` for malformed input, a group
code such as `no_room`/`invalid_target`, the first unit reason such as `not_cavalry`, or `engine_refused` if the
engine disagreed with the mirror) and `refused` lists `{id, reason}`. Reasons come from
`web/src/gameplay/order-feedback.ts`, a read-only mirror of FieldV3–V5 validation that is property-tested against
the engine; the engine remains the authority and still decides every command.

| `lobby` | host, after result | — | Drops the match and replay, clears ready flags. 409 before the result |

**[B-addition] Hidden enemy intent.** While `frame.phase === "battle"`, each seat's view blanks the opposing units'
`orders` (`[]`) and `chargeApproachTarget` (`null`), and removes `target` from the opponent's `charge_prepare`
and `charge_failed` events in `match.events` (a failed approach was never launched, so its target was never
visible). Positions, facing, formation and visible state are unchanged; a launched charge
(`charge` event, the charging unit's movement) stays visible. After the result the full frame is shown again (it
equals the replay's `final`). Recordings and digests are not affected: hiding is applied only when building the
view, and WebSocket deltas are computed between two already-hidden views.

### Commands (`OnlineMatch.submit`)
`Command` is any `FieldV5` action except `begin`: `order` (move/attack, optional `target`, `facing`, `queue`),
`hold`, `formation`, `skirmish`, `entrench`, `rally`, `charge`, `bayonet`, etc. The server:
- accepts only ids that belong to the caller's side, unique, at most `size` of them;
- clamps nothing: points must lie in `[2, width-2] × [2, height-2]`, `|facing| ≤ 2π`, `queue` boolean, or the order is rejected;
- dispatches to the authoritative `FieldV5` immediately (the response view already shows the new orders); the
  command is recorded with the current tick and therefore takes effect on the next tick;
- records at most 4000 commands per match;
- runs `classic` mode only, `stableMovement`, `difficulty: "Officer"`.

Validation in the engine is **all-or-nothing**: one ineligible id rejects the whole command (see
`docs/workstreams/b-tactics.md`, weakness W1).

### Replays
`MatchRecording.digest` = SHA-256 of `JSON.stringify({version, setup, commands, final, events})`. `verifyOnline`
re-simulates from `setup` + `commands` and refuses any mismatch. Clients never submit results; the winner is
whatever the server simulation produced.

## 5. Room lifecycle

```mermaid
stateDiagram-v2
  [*] --> Lobby: POST create (blue seat)
  Lobby --> Lobby: join (red) / settings / army / ready
  Lobby --> Battle: start (both ready + connected, < 8 battles)
  Battle --> Paused: no seat seen for 10 s
  Paused --> Battle: any seat request
  Battle --> Result: victory / time limit
  Result --> Lobby: host "lobby"
  Lobby --> [*]: 30 min without any request
  Battle --> [*]: 30 min without any request
  Result --> [*]: 30 min without any request
```

- **Disconnect**: a seat is disconnected after 10 s without requests. While at least one seat is connected the
  battle keeps running; when both are away the room is paused (time does not advance), so nobody loses a battle
  to a dropped Wi-Fi link.
- **Resume**: the token is the seat. Any client presenting it resumes the seat, mid-battle included.
- **Expiry**: 30 min after the last request of either seat the room and its replay are deleted (`404`).
- **Capacity**: 32 rooms and 8 running battles per process.

## 6. Client behaviour (`main.tsx`)
- Polls `GET state` every **200 ms** during a battle, **600 ms** in lobby/result, **1000 ms** after any failure;
  `fetch` timeout 8 s; `cache: "no-store"`.
- Seat credentials are stored in `sessionStorage["echelon-online-seat"]`: they survive a reload of the same tab
  but not a new tab, another browser, or a closed tab. `?room=CODE` must match the stored code.
- Invitation link: `multiplayer.html?room=CODE`; the guest presses "Join room".
- Commands: `POST action {type:"command", match, action}`; the UI receives the error string, not a reason code.
  **[B-addition]** Before sending, the client trims the command to the regiments that can obey
  (`prepareCommand` in `orders.ts`), so a mixed selection still acts and the player reads e.g. "Charge: 2 of 5
  regiments. 3 are not cavalry.". The server stays strict (all-or-nothing), so recordings keep their meaning. A
  `422` shows the server's sentence instead of the generic "That order is unavailable here."
- Any transient request error shows "Connection lost. Reconnecting automatically…" and retries every second.
  `403` (seat not valid) and `404` (room expired) on `state` are final: polling stops and the page shows "This
  seat is no longer valid. The room has closed or expired." with a way back to the landing page (review fix D6;
  before it, those errors also retried forever).

## 7. Measurements

Tool: `web/scripts/load-multiplayer.mjs` (run after `npm run build:online`). It starts `dist-online/server.js` with
`ECHELON_MULTIPLAYER_METRICS=1` (once-a-second process CPU, RSS, heap and `rooms.pump()` time on stdout), opens
N rooms over real loopback HTTP with a separate source address per room (so per-IP budgets behave as for real
players), plays both seats like the browser does (poll `state` every 200 ms, gzip accepted, one order or hold
per seat every 2 s), and prints one JSON object. Raw outputs are not committed; the numbers below are copied from
them.

Conditions: 2026-12-09, Windows laptop shared with rendering and test jobs (heavily loaded, so latency tails are
pessimistic), Node 26, server and load client on the same machine, branch `feat/ws-b-tactics-network` (the B
changes are view-only: hidden enemy intent and reason codes; the tick loop is unchanged from eb2b527).

| Run | Rooms (clients) | Server CPU | RSS max | Heap max | `pump()` mean | `state` p50 / p95 / p99 | `action` p50 / p95 | Order visible to opponent p50 / p95 | New frames per client/s | Repeated / skipped | Down per client (wire / raw) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 × 4v4, 8 s | 1 (2) | 1.9 % | 71 MB | 10.4 MB | 1.6 ms | 2.1 / 89 / 107 ms | 2.2 / 43 ms | 246 / 348 ms | 4.56 | 5.2 % polls / 0.50 ticks/s | 4.8 / 31.6 KB/s |
| 8 × 15v15, 30 s | 8 (16) | 7.3 % | 104 MB | 16.8 MB | 4.2 ms | 17.6 / 148 / 238 ms | 17.4 / 106 ms | 244 / 431 ms | 4.45 | 6.9 % / 0.55 | 7.9 / 110.8 KB/s |
| 9 requested × 8v8, 10 s | 8 (16); 9th start → `503` | 6.6 % | 84 MB | 12.9 MB | 9.0 ms | 30.6 / 193 / 289 ms | 25.7 / 257 ms | 249 / 490 ms | 4.33 | 4.3 % / 0.73 | 5.7 / 57.0 KB/s |

Reading the numbers:
- **Update frequency**: the tick is 200 ms, so 5 frames/s is the ceiling; clients saw 4.3–4.6 new frames/s, with
  4–7 % of polls returning an already-seen tick and 0.5–0.7 ticks/s never seen (weakness 3). No requests failed;
  224 + 80 commands were all accepted (0 rejected, no 429).
- **Latency**: a command reaches the opponent's screen ~245 ms after it is sent (p50), ~430–490 ms at p95. Most of
  that is the 200 ms tick plus the 200 ms poll, not the network or the server: `action` p50 is 2–26 ms.
- **CPU / memory**: 8 concurrent 15v15 battles with 16 polling clients cost ~7 % of one core and ~104 MB RSS. The
  simulation `pump()` (every 40 ms, all rooms) averaged 4–9 ms; the server is far from CPU-bound at the 8-battle cap.
- **Bandwidth**: full frames are large but compress well: a 15v15 frame is ~23 KB of JSON and ~1.7 KB gzipped
  (110.8 vs 7.9 KB/s per client). Gzip, not deltas, is what keeps the wire small today (weakness 4).
- **Capacity**: the limits are policy, not load: `maxMatches = 8` (9th `start` → `503 "Battle capacity reached"`)
  and `maxRooms = 32` (probe: after 8 battle rooms, 24 more `create` → `201`, the next 16 → `503`).

Reproduce: `cd web && npm run build:online && node scripts/load-multiplayer.mjs --rooms 8 --size 15 --seconds 30
--port 8795 --probe`.

## 8. Known weaknesses (ranked)

1. **Information leak**: `frame` exposes the enemy's queued orders, move destinations and charge targets to the
   opponent's browser. Any player with dev tools can read the other side's plan. **Fixed on this branch** (hidden
   enemy intent, §4).
2. **Opaque rejections**: 422 carries only "Order rejected by the battlefield"; neither the player nor the UI can
   tell which unit failed and why. **Fixed on this branch** (reason codes, ack, client trimming, §4/§6).
3. **Polling cadence equals tick cadence**: 200 ms polls against a 200 ms tick alias; clients repeatedly see the same
   tick or skip ticks (measured below), producing visible stutter and up to ~400 ms command-to-opponent delay.
   **Addressed by the opt-in WebSocket transport** (§9): the server pushes each tick once.
4. **Full frames every poll**: the whole frame (all units, all fields) is re-sent five times per second per player
   even when nothing changed. **Addressed by §9** (per-seat field-level deltas, permessage-deflate).
5. **Fragile resume**: per-tab `sessionStorage`; expired rooms are retried forever instead of returning to the menu.
   Partly addressed by §9 (automatic resume with exactly-once resend; `4403`/`4404` stop retrying).
6. **Single process, in-memory**: restart loses rooms; capacity 8 battles. Unchanged.

## 9. WebSocket transport [B-addition, opt-in, not deployed]

Source: `web/src/multiplayer/{ws,delta,socket-client}.ts`; tests `ws.test.ts`, `delta.test.ts`, `socket-client.test.ts`.

**Enable**: server env `ECHELON_MULTIPLAYER_WS=1` (otherwise every upgrade gets `404` and nothing changes);
client `multiplayer.html?transport=ws`. HTTP polling stays complete and is the fallback: `create`/`join` are
always HTTP, and a client that cannot open the socket twice in a row (server without the flag, proxy without
upgrades) silently starts polling. The Vite dev proxy forwards upgrades (`ws: true`).

**Design rule**: the socket is a push layer over the same `Rooms` object. Clients send exactly the room actions of
`POST {code}/action` (§4) and receive exactly the per-seat `RoomView` of `GET {code}/state` (enemy intent hidden).
Clients never send state, frames or results; the server never accepts them. A test drives a battle over the
socket and checks the client-reconstructed view equals `rooms.view()` for that seat.

### Handshake and limits

| Item | Value |
| --- | --- |
| URL | `GET /api/multiplayer/{code}/socket` with `Upgrade: websocket`, `Sec-WebSocket-Version: 13` |
| Origin | same check as HTTP writes (`checkOrigin`: absent, same host, or `ECHELON_DEV_ORIGIN`), else `403` |
| Room | unknown or expired code → the upgrade completes and the server immediately closes with `4404`. Browsers report a refused upgrade only as close `1006`, which a resuming client cannot tell from a network drop, so an HTTP `404` here made it retry forever (review fix D6). |
| Budgets | per IP: 120 upgrades / 60 s (`:socket`), inbound messages share the HTTP `:write` budget (1200 / 60 s) |
| Capacity | 256 sockets per process, 16 per IP → `503` / `429` |
| Frames | text only (binary → close `1003`); client frames must be masked (`1002`); fragments allowed; message ≤ 4096 bytes after decompression (`1009`); invalid UTF-8 `1007` |
| Compression | `permessage-deflate; server_no_context_takeover; client_no_context_takeover` when offered without `server_max_window_bits`; server compresses messages > 1 KiB |
| Liveness | server pings every 4 s; a socket silent (no frame, no pong) for 10 s is closed `1001`; no `hello` within 5 s → `4408` |
| Slow consumers | unsent backlog > 512 KiB → close `1013`; the client resumes with a snapshot |

Seat tokens are never put in the URL (logs, referrers); the first message carries them.

### Messages

Client → server (JSON text):

| Message | Effect |
| --- | --- |
| `{type:"hello", token}` | must be first; token must hold a seat **in this room** (`rooms.seat`), else `error{status:403}` + close `4403` (`4404` if the room expired) |
| `{type:"act", seq, body}` | `body` is any §4 action. Reply `ack{seq, ack?}` (`ack` = `CommandAck` for commands) or `reject{seq, status, error, reason?, refused?}` (same fields as the HTTP error body) |
| `{type:"resync"}` | server answers with a fresh `snapshot` |
| `{type:"ping", at}` | `pong{at, tick}` (browsers cannot send protocol pings) |
| `{type:"replay"}` | `replay{recording}` after the battle, else `error{status:409}` |

Server → client:

| Message | When |
| --- | --- |
| `snapshot{rev, view}` | after `hello`, on `resync` |
| `delta{base, rev, delta}` | whenever the seat's view changed (each tick in battle; lobby edits immediately) — `base` is the `rev` it applies to |
| `result{match, tick, result}`, `replay_ready{match, path}` | once per match per connection, including after a reconnect into a finished match |
| `error{status, error}` | before a policy close |

Unknown or malformed messages close the socket with `4400`.

**Deltas** (`delta.ts`): top-level view fields that changed; for the match, changed frame fields, units by id
with only their changed fields (new units whole), removed optional fields, id order when it changed, and the
event window as `{from, add}`. `applyDelta(prev, diffView(prev, next))` is JSON-equal to `next` (tested over a
whole lobby → battle → result → lobby sequence for both seats). A client whose `rev` differs from `base` sends
`resync`.

**Exactly-once actions across reconnects**: the client numbers actions from a random base and keeps unanswered
ones; after reconnecting (backoff 250 ms doubling to 4 s) it gets a snapshot and resends them with the **same
`seq`**. The server keeps the last 64 replies per seat and answers a repeated `seq` with the stored reply plus
`duplicate:true`, without running it again. `429`/`503` rejections are not stored, so they can be retried.

**Connected flag and pauses**: an open, answering socket refreshes its seat's `seen` (the server re-reads the
view at least once a second), so `connected` and the "both seats gone → pause" rule (§5) behave as with polling;
a dropped socket shows the seat disconnected after the usual 10 s.

**Room lifecycle over the socket**: invite links and `join` are unchanged (HTTP). Settings, army, ready, start,
commands and return-to-lobby are `act` messages; their effect reaches both seats immediately (the server pushes
to every socket of the room after an accepted action) instead of at the next poll.


## 10. WebSocket measurements

Tool: the same `web/scripts/load-multiplayer.mjs` with `--transport ws` (server started with
`ECHELON_MULTIPLAYER_WS=1`). The load client uses its own raw RFC 6455 client: masked frames, permessage-deflate,
one source address per room. Node's built-in `WebSocket` cannot bind a source address, and the per-IP cap of 16
sockets would otherwise limit the run. Each seat sends one order or hold every 2 s, as in §7, and checks that
every command is acknowledged exactly once. `--drop 3000` makes every client cut its TCP connection without a
close frame every ~3 s and then reconnect and resume.

Conditions: 2026-12-09, on the same shared Windows laptop as §7 (22 logical CPUs, other agents' test jobs running
alongside), Node 26, branch `feat/ws-b-tactics-network`. The HTTP row was re-measured in the same session so the
two transports can be compared directly.

| Run | Rooms (clients) | Server CPU | RSS max | Heap max | `pump()`+push mean | Command ack p50 / p95 / p99 | Order visible to opponent p50 / p95 | Frame interval p50 / p95 / p99 | New frames per client/s | Skipped ticks/s | Down per client (wire / raw) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HTTP polling, 8 × 15v15, 30 s | 8 (16) | 8.0 % | 92 MB | 15.3 MB | 2.9 ms | `action` 13.6 / 94.6 ms | 215 / 407 ms | — (`state` 10.7 / 116 / 237 ms) | 4.44 | 0.53 | 7.9 / 110.6 KB/s |
| WebSocket, 1 × 4v4, 8 s, drops every 3 s | 1 (2) | 1.4 % | 69 MB | — | 0.38 ms | 1.4 / 2.3 ms | 114 / 114 ms | 187 / 237 / 450 ms | 5.38 | 0.13 | 1.5 / 3.5 KB/s |
| WebSocket, 8 × 15v15, 30 s | 8 (16) | 7.3 % | 104 MB | 21.7 MB | 14.9 ms | 8.3 / 82 / 123 ms | 145 / 247 ms | 197 / 260 / 302 ms | 5.16 | 0.00 | 1.4 / 2.1 KB/s |
| WebSocket, 8 × 15v15, 30 s, drops every 3 s | 8 (16) | 7.2 % | 124 MB | 29.8 MB | 19.4 ms | 38 / 239 / 484 ms | 181 / 539 ms | 198 / 428 / 715 ms | 4.82 | 0.36 | 1.7 / 8.9 KB/s |

Reconnect reliability (8 × 15v15 with drops): 144 forced drops, **144 resumed** (resume = TCP drop until the
next snapshot: p50 298 ms, p95 660 ms). Of 224 commands, 224 were acknowledged and the server ran 224
(`rooms.stats().commands`). 6 commands were in flight at a drop and were resent with the same `seq`; the server
answered each from its reply cache (`duplicate:true`) and did not run them again. 0 rejected, 0 slow-consumer
closes, 0 idle closes. Without drops, all 16 sockets stayed on one connection for the whole run (16 snapshots,
2911 deltas).

Reading the numbers:
- **Latency: comparable to polling, no confirmed advantage.** In the run above an order reached the opponent in
  145 ms at p50 and 247 ms at p95, against 215 / 407 ms with polling. That p95 advantage was measured once, on a
  quieter host, and it did **not** reproduce under load. In verifier-2's independent re-run on the contended
  laptop (review of `fce319b`), WebSocket order-to-opponent was 153 / 720 ms and 260 / 2398 ms (p50 / p95, two
  runs) against 240 / 427 ms for HTTP polling. Under contention the WebSocket push competes with the per-socket
  view/diff/deflate work after each tick, so its tail can be worse than polling. Most of the remaining delay is
  waiting for the next 200 ms tick. The command ack does not wait for a tick, so it measures only the round trip and
  server queueing (8 ms at p50 here). When a drop interrupts a command, the ack also includes the outage and the
  resume. What *is* confirmed by both runs is lower bandwidth and reliable resume (below and above).
- **Update rate**: the server pushes every tick once, so a client sees 5.16 new frames/s with 0 skipped ticks
  (polling: 4.44 and 0.53 skipped), with frame intervals tightly around the 200 ms tick. The stutter of §8 item 3
  is gone.
- **Bandwidth**: deltas plus permessage-deflate cut the downstream to 1.4 KB/s per client on the wire (polling
  with gzip: 7.9). The uncompressed volume drops from 110.6 to 2.1 KB/s, which also saves client parse time.
  Snapshots after reconnects raise this to 1.7 / 8.9 KB/s.
- **CPU / memory**: total server CPU is about the same as polling (7.3 % vs 8.0 % of one core). The work moves
  out of request handlers into the push after each tick: building the view, diffing, JSON and deflate for every
  socket. That is why the `pump()`+push wall time is 15–19 ms against 2.9 ms with polling. This time is spread
  over 25 pumps/s on a loaded machine, and the 40 ms pump is never late enough to drop a tick (0 skipped). RSS is
  +12 MB, for the per-socket last-sent view and reply cache. Neither limits capacity, which is still set by policy:
  8 battles, 32 rooms, 256 sockets.
- **Concurrent rooms**: 8 rooms of 15v15 (the `maxMatches` cap) with 16 sockets, at both drop rates, with no
  errors. A 9th battle gets the same `503` as with polling, because the transports share `Rooms`.

Reproduce: `cd web; npm run build:online; node scripts/load-multiplayer.mjs --rooms 8 --size 15 --seconds 30
--port 8795 --transport ws [--drop 3000]`.

## 11. Experimental ruleset rooms [B-addition, opt-in, not deployed]

By default, online play uses only `field-command-v5`, and everything above is unchanged. A server started
with `ECHELON_MULTIPLAYER_RULESET=v6` creates every room with `field-command-v6-experimental` (`FieldV6`;
rules and measurements in `docs/workstreams/b-tactics.md` §7). Any other value, or no value, means v5. The
setting applies per server process, not per room.

| What | v5 server (default) | v6 server |
| --- | --- | --- |
| `RoomView.ruleset` | absent (the wire format is unchanged) | `"v6"` |
| `MatchRecording.version` | `"field-v5-online-v1"` | `"field-v6-online-v1"` |
| Frame units | v5 fields | v5 fields + `regroupClear`, `chargeSector` |
| Commands, actions, errors, transports | unchanged | identical (the same `Command` set; the WebSocket deltas carry the extra fields like any other) |

`verifyOnline` maps the recording version to its ruleset and re-simulates it. A v6 replay relabelled as v5
(or the other way round) fails with "Online replay mismatch", and an unknown version fails with "Unsupported
online recording". Whichever ruleset it runs, the server's `/arena-local/verify` endpoint accepts both
versions. Clients that ignore `ruleset` still work, but they cannot tell the player which rules apply.

The bundled client (M-B2) reads `ruleset`: the lobby and the battle header show "Experimental rules v6", and
regiment names, the inspection panel and the range ring use `FieldV6` values (`orders.ts` `fieldVersionFor`), so
what the player inspects matches the rules the server applies. Online armies contain only the core regiment types
(no special regiments such as rifles), so no special-regiment range ever appears online. On a v5 server nothing is
shown and online inspection is unchanged. Staging checks: [`STAGING_TEST_PLAN.md`](STAGING_TEST_PLAN.md).

## 12. Seamless rooms [B-addition, M-B3, opt-in, not deployed]

Everything in this section is off by default. With none of the flags below set, the wire format,
pacing and room lifecycle are exactly §1–§11; the tests in `rooms-seamless.test.ts` pin that.

| Env flag | Effect |
| --- | --- |
| `ECHELON_MULTIPLAYER_CLOCK=catchup` | Tick pacing policy `catchup` instead of `legacy` (below). |
| `ECHELON_MULTIPLAYER_SEAMLESS=1` | Spectator seats, disconnect pause, rematch votes, `view.room` extras. |
| `ECHELON_MULTIPLAYER_MAX_BATTLES=n` | Concurrent battle cap, 1–32 (default 8). For local soak tests only. |

### 12.1 Pacing (`clock.ts`)

The simulation is a pure function of (armies, seed, ruleset, commands with their arrival tick), so
pacing only changes *when* ticks run in wall-clock time, never what they compute. Archived replays
and `verifyOnline` are unaffected by either policy.

- `legacy` (default, unchanged): each pump runs at most 3 due ticks per room; debt beyond that is
  dropped (the battle runs slower than real time). Dropped time is counted in `stats().droppedMs`.
- `catchup`: each pump runs up to 4 due ticks per room, so a late pump is repaid over the next ones
  while the debt stays under 2000 ms; debt beyond that (a host stall or suspend) is dropped, so the
  battle degrades to slower than real time instead of fast-forwarding. `Rooms.pump` also caps the
  *catch-up* CPU per pump at 25 ms (`pumpBudgetMs`): every room always runs as many due ticks as
  `legacy` would (up to 3), and only the 4th tick, which repays debt, waits for the budget. Rooms that
  miss it are counted in `stats().deferred` and repaid on later pumps. The starting room rotates on each
  pump so the same rooms are not always last. (Before the soak in §12.7 the budget gated the whole
  room. It is measured in wall time, so on a CPU-starved host the first room's ticks used it up and the
  other battles stalled, slower than `legacy`.) Every room settles its clock after its step, deferred or
  not, so debt above 2000 ms is dropped on every pump.
- Per-tick lateness goes into a histogram: `stats()` reports `lagP50/lagP95/lagP99/lagMax` (ms,
  cumulative since server start), `ticks` (live ticks run), `clock`.

### 12.2 Disconnect pause (SEAMLESS)

A seat counts as away after 10 s without a request (unchanged rule). With SEAMLESS, when exactly one
seat is away during a battle, the battle **pauses** instead of running on: the clock is held, no
ticks run, and `view.room.pause = {side, remainingMs}` is sent to both. Each seat has a 90 s grace
budget per battle, consumed only while paused for that seat and not refilled. The pause ends when the
seat returns or its grace runs out; the battle then resumes (with no fast-forward, because the clock
was held). If both seats are away, the clock is held as before.

While the battle is paused for one seat, the **other seat's orders are refused** with 409 `The battle is
paused while your opponent reconnects` (`reason: "paused"`). This is a deliberate choice. Otherwise a pause
would be free planning time for the player who stayed: they could queue a whole manoeuvre against a
frozen enemy while the opponent cannot answer. That is unfair, and it would reward a player whose
opponent has a bad connection. The returning seat may order at once (its request is what ends the pause on
the next pump). Lobby actions, `ping` and `state` are unaffected.

### 12.3 Rematch (SEAMLESS)

`POST {code}/action {"type":"rematch","want":true|false}` from either seat on the result screen.
`view.room.rematch = {blue, red}` shows the votes. The second `true` vote starts a new battle with the
same settings and armies. Errors: 400 `Unknown room action` (flag off), 409 `The battle must finish
first`, 400 `Invalid rematch vote`, 409 `Both players must be connected` (on the deciding vote).
`lobby` still works as before and clears the votes.

### 12.4 Spectators (SEAMLESS)

`POST /api/multiplayer/spectate {"code"}` → `{code, token, role:"spectator"}`. Errors: 404 `Unknown
multiplayer endpoint` (flag off), 404 for an unknown room, 409 `This room has no spectator places
left` (4 per room). Spectators that make no request for 60 s are pruned.

The spectator token works on `GET {code}/state` and `GET {code}/replay`, and over WebSocket
(`hello` with the spectator token). It returns a `SpectatorView`:

- `side: null`; `seats` and `settings` as for a seat.
- `match`: a **delayed** copy of the battle, never the live frame. The server replays the live
  command log into a second match `spectatorDelayMs` (30 s default) behind live, with the same
  loop as `verifyOnline`; it starts when the first spectator arrives and is dropped when the last
  one leaves. While the battle runs, `hideIntent` is applied for **both** sides, so a spectator
  cannot relay either player's orders.
- `spectator: {delayMs, tick, behindTicks, catchingUp}`. A spectator joining mid-battle sees the
  delayed copy catch up from tick 0, at most 50 ticks per pump and always within the 25 ms pump
  budget, whichever clock is used, so a late joiner cannot delay live ticks. `behindTicks` is the
  nominal delay plus any catch-up left (0 once the feed shows the result). It is never computed from
  the live tick, which stops at the result and would announce the end early.
- `room`: the same `RoomExtras` as seats, except that live-only facts follow the battle the feed
  shows: `pause` only for that battle, and `rematch` votes only once the feed itself shows the result.
  For the same reason, `settings` and the seats' `army`/`ready`/`connected` stay as they were when that
  battle started (both connected), until the feed shows its result. Otherwise a return to the lobby, or a
  player closing the tab, would announce the end.
- After a rematch or a new start, spectators keep the previous battle until their feed has shown its
  result for 5 s, then switch to the new battle, which catches up.
- If the delayed copy ever diverged from the log (impossible while the engine is deterministic), only
  the copy is dropped and logged (`stats().shadowFailures`). Separately, any error inside one room's
  pump closes that room alone (`stats().roomFailures`; its players get 404, as for an expired room),
  so one room can never stop the others.

Every action is refused with 403 `Spectators cannot give orders`. The replay is available only once
the *delayed* copy shows the result (409 before), so the delay cannot be skipped through it. It is
verified once per battle and cached.

### 12.5 `view.room` extras (SEAMLESS)

`RoomExtras = {spectators, spectatorDelayMs, pause?: {side, remainingMs}, rematch?: {blue, red}}`.
It is present only with SEAMLESS, so clients gate all M-B3 UI on `view.room`: the connection
indicator, pause/reconnect banner, rematch panel and spectator link appear only on such servers.

### 12.6 Round-trip measurement

The WS client sends `{type:"ping", at}` every 2 s; the server's existing `pong {at, tick}` gives the
round trip. On polling, the client times each `/state` request. Both feed an EWMA (weight 0.25):
good < 150 ms, fair < 400 ms, poor above, offline while the link is down (`presence.ts`).

### 12.7 Soak measurements (tick lag under load)

`web/scripts/load-multiplayer.mjs` starts its own server on a load-test port and plays N rooms of
scripted 15v15 battles. Every room has two seats that poll (or hold a socket), issue orders and check
that the opponent sees them. It reports the following from the server's `stats()` and its own clients:

- the ratio of battle time to wall time (`realTime`)
- per-tick lag p50 / p95 / p99 / max
- time dropped by the clock, and debt-repaying ticks deferred by the budget
- the server's CPU (% of one core), RSS and mean `pump()` time
- order-visible latency
- errors, room failures and shadow failures

**Conditions: these numbers are throttled, not benchmarks.**

- Soak #1 ran on the night of 9–10 Dec 2026 on the 22-thread development laptop. Other agents' jobs were
  running at the same time, including the integration gate and 3–4 vitest runs.
- The verifier's host audit (board #441) then found that processes the agents start are CPU-throttled.
  A single-thread busy loop got about 0.5% of one core while the machine was about 94% idle.
- In these runs the server got 4–13% of a core, while one `pump()` took 7–440 ms. On the quiet baseline
  (§10), 8 battles used about 7% of a core and a pump took 4–9 ms.
- Read the table for robustness: whether rooms fail or diverge, and how each policy degrades. Do not
  read it for capacity.
- `lagP95 = 5000` is the top bucket of the histogram, so it means "5 s or more".

Soak #1: 60 s per run with `--size 15 --maxBattles 32`. The spectator runs last 120 s, and spectators
join at 90 s. All runs used the **pre-fix** catchup budget, before commit 6d9d27a.

| run | realTime | lag p50/p95/p99/max ms | dropped s | deferred | CPU % | RSS MB | pump ms | order visible p50/p95 ms | errors |
|---|---|---|---|---|---|---|---|---|---|
| legacy-http-8 | 0.568 | 45/2510/5000/7593 | 210 | 0 | 4.5 | 93 | 14.7 | 480/5623 | 1 ECONNRESET |
| catchup-http-8 | 0.988 | 50/890/2975/3663 | 5 | 261 | 7.2 | 97 | 7.1 | 261/915 | 0 |
| legacy-http-16 | 0.684 | 175/1420/4275/4470 | 308 | 0 | 8.3 | 115 | 30.1 | 658/2565 | 0 |
| catchup-http-16 | 0.549 | 1425/5000/5000/12226 | 413 | 1070 | 7.9 | 131 | 37.3 | 1099/3474 | 2 |
| legacy-http-24 | 0.693 | 185/1455/5000/7013 | 451 | 0 | 11.5 | 119 | 38.2 | 713/2193 | 33 |
| catchup-http-24 | 0.730 | 700/4645/5000/8829 | 338 | 1328 | 13.3 | 123 | 20.1 | 602/2450 | 0 |
| legacy-ws-16 | 0.194 | 1130/5000/5000/11567 | 784 | 0 | 3.6 | 140 | 442 | 2485/7315 | 26 socket, 1 closed |
| catchup-ws-16 | 0.647 | 1045/5000/5000/10918 | 352 | 968 | 6.6 | 143 | 142 | 998/2316 | 0 |
| catchup-ws-24 | 0.564 | 1360/5000/5000/17678 | 666 | 1766 | 8.6 | 148 | 184 | 770/1954 | 0 |
| legacy-http-16-stress4 | 0.448 | 455/3725/4690/4885 | 530 | 0 | 5.5 | 130 | 120 | 1358/3811 | 0 |
| catchup-http-16-stress4 | 0.114 | 2140/5000/5000/31326 | 783 | 557 | 5.2 | 122 | 98 | 2041/4331 | 0 |
| legacy-spec-8 | 0.894 | 50/600/1775/3550 | 92 | 0 | 6.5 | 136 | 13.9 | 292/1177 | 0 |
| catchup-spec-8 | 0.863 | 55/3000/5000/10549 | 129 | 868 | 7.5 | 136 | 9.5 | 275/1584 | 0 |

Spectator runs (2 per room, 16 in total):

- **Legacy:** 16/16 joined, state p95 887 ms, delayed view caught up at p50 3656 ms (max 5448 ms),
  3213 shadow ticks.
- **Catchup:** 16/16 joined, state p95 1576 ms, caught up at p50 22841 ms (max 29141 ms), 2985 shadow
  ticks.
- No spectator failed under either policy.

**Reading**

- **Robustness held throughout.** No run had a room failure or a shadow failure, and no order was
  refused. Every spectator joined and reached the live delayed view. Under overload the server slows
  down; it does not lose rooms or diverge.
- **The pre-fix budget was wrong under starvation.**
  - At 8 rooms, catchup did what it was built for: 0.988 against 0.568 real time, and 5 s dropped
    against 210 s.
  - At 16 rooms and above, and under `--stress 4`, the 25 ms wall-clock budget was used up by the first
    room's ticks, so the other rooms were deferred. Catchup then ran *slower* than legacy (0.114 against
    0.448 real time with stress 4). The slow spectator catch-up in the catchup run comes from the same
    cause.
  - Fix (6d9d27a, §12.1): every room always runs legacy's ticks, and the budget limits only the
    debt-repaying 4th tick. Catchup therefore runs at least as many ticks per room per pump as legacy.
    `clock.test.ts` pins this down with a starved budget.
- **Overload errors are counted.** Under overload the server can reset kept-alive sockets during an
  event-loop stall (ECONNRESET), and in WS-16 legacy, sockets dropped. The harness now records these as
  errors and keeps polling. It used to crash.
- **Re-soak after the fix: deferred.** The paired runs (legacy/catchup at http-16, http-16-stress4 and
  ws-24, plus catchup-spec-8) are scripted. The coordinator deferred benchmarks until the host throttle
  is lifted (board #442), so they have not been run. Expected result: catchup's `realTime` is no lower
  than legacy's in each pair. Until those numbers exist, `ECHELON_MULTIPLAYER_CLOCK=catchup` stays
  opt-in, and the soak gives no capacity figure.

Reproduce from `web/`. Run one soak at a time, with nothing else heavy on the host. `--stress n` adds n
busy-loop processes to imitate a contended host.

```
node scripts/load-multiplayer.mjs --size 15 --port 8795 --maxBattles 32 --seconds 60 --rooms 16 --clock catchup [--transport ws] [--stress 4]
node scripts/load-multiplayer.mjs --size 15 --port 8795 --maxBattles 32 --rooms 8 --clock catchup --spectators 2 --seconds 120 --joinAt 90
```

## 13. Quick match, battle list and abuse limits [B-addition, M-B4, opt-in, not deployed]

Design and rationale: [MATCHMAKING.md](MATCHMAKING.md). With none of these variables set, every endpoint,
response and limit above is unchanged.

| Variable | Default | Effect |
|---|---|---|
| `ECHELON_TRUSTED_PROXY_HOPS=n` (1–4) | 0 | Per-address limits (the HTTP budgets, the WS per-IP cap and the arena) key on the n-th `X-Forwarded-For` entry from the right; malformed or short headers fall back to the socket address |
| `ECHELON_MULTIPLAYER_LIMITS=1` | off | A room closes when no seat has made a request for 2 min (`stats().reaped`). With hops > 0, `create` also returns 429 `{reason:"rooms-per-client"}` once the client holds `ECHELON_MULTIPLAYER_ROOMS_PER_CLIENT` (2) open rooms. Quick-match rooms count against both players, and the queue POST returns the same 429 |
| `ECHELON_PROXY_PROBE=1` | off | Staging probe: logs `PROXY {peer, forwarded, hops, key}` for the first 16 room-creating requests (STAGING_ROLLOUT.md step 2). The lines contain client addresses |
| `ECHELON_MULTIPLAYER_MATCHMAKING=1` | off | The quick-match queue. With `ECHELON_MULTIPLAYER_SEAMLESS=1` as well, the public battle list and the `listing` action |

### 13.1 Quick match

```
POST   /api/multiplayer/quick   {size?: 4|8|15}                  -> 201 {ticket}
GET    /api/multiplayer/quick   Authorization: Bearer <ticket>   -> 200 QuickStatus
DELETE /api/multiplayer/quick   Authorization: Bearer <ticket>   -> 204
QuickStatus = {status:"waiting", size, waitingMs, full?: true} | {status:"matched", code, token, side}
```

- POST spends the `create` budget and checks the origin. GET and DELETE spend `read`. DELETE checks the origin.
- 400 for a bad size, 403 without a ticket, 404 for an unknown or expired ticket, and 503 when 64 tickets
  are already waiting. All paths return 404 when the flag is off.
- Waiting tickets that stop polling for 10 s are dropped. A matched ticket answers for 60 s, then is forgotten.
- `code` and `token` are an ordinary seat credential for every endpoint above, including `?transport=ws`.
- With trusted hops, a client with a waiting ticket gets that same ticket back from a second POST.
- With LIMITS and trusted hops, POST returns 429 `{reason:"rooms-per-client"}` when the client is at its cap.
  A poll returns the same 429 (and the ticket ends) if the client reached the cap while waiting.

### 13.2 Battle list (MATCHMAKING + SEAMLESS)

```
GET /api/multiplayer/rooms   -> 200 {rooms: [{code, size, map, ruleset?, spectators, maxSpectators, startedAgoS}]}
POST {code}/action           {type:"listing", listed: boolean}   (host only, any phase)
```

- The list holds listed rooms whose battle is still in progress as spectators see it: until the spectator
  copy shows the result or, without one, `spectatorDelayMs` after the live result. It is newest first.
- `startedAgoS` is rounded down to 10 s. `ruleset` appears only for non-v5 servers. The list is rebuilt at
  most once a second, spends the `read` budget, and needs no credential.
- Quick-match rooms are listed. Other rooms are listed only after the host's `listing` action. While a
  room is listed, `view.room.listed` is `true` (absent otherwise). Without the list, `listing` is a 400
  "Unknown room action", like any unknown action.

### 13.3 Measurements

None yet. The load harness has no queue mode, and benchmarks wait for the host throttle to lift (board
#442). The planned soak is in MATCHMAKING.md §7.
