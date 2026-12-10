# M-B4: quick match, spectator room list, abuse limits [design, opt-in, not deployed]

Owner: Workstream B (tactics-network). Status: **design**, light code behind flags. Every default stays
as it is in PROTOCOL.md §1–12. Nothing here is deployed.

## 1. What exists today (evidence from the code at e4fffcb)

| Limit | Where | Value |
|---|---|---|
| Room creation | `http.ts` `spend(ip:create)` | 12 per IP per 60 s window |
| Other POSTs (join, act) | `spend(ip:write)` | 1200 per IP per window |
| GETs (state, replay) | `spend(ip:read)` | 9600 per IP per window |
| Rate-limit table | `spend` | 4096 keys, then 503 |
| Rooms, server-wide | `rooms.ts maxRooms` | 32, then 503 "All rooms are in use" |
| Battles at once | `maxMatches` | 8 |
| Orders | `rooms.ts act` | 10 per seat per second (429) |
| Room expiry | `pump` | 30 min after the last seat request (`touched`) |
| WebSocket | `ws.ts` | 256 sockets, 16 per IP |
| Body size, origin | `readBody`, `checkOrigin` | 4 KiB; same-site POSTs only |

Two weaknesses, both found by reading the code. Neither has been tried against a live server.

1. **Anyone can fill every room for 30 minutes.**
   - A room lives until 30 minutes after its last seat request.
   - Filling all 32 rooms takes 32 `create` calls: about 3 minutes from one address at 12 per minute,
     or seconds from three addresses.
   - After that, every new player gets 503 for half an hour, and nobody has to poll to keep the rooms
     alive.
2. **On a server behind a proxy, "per IP" may mean "everyone".**
   - Every limit keys on `req.socket.remoteAddress`. Behind Render's load balancer (phase37b-staging.md),
     that address is the proxy's, not the player's, so all players might share the 12 creates per minute.
   - This is unverified. Confirming it needs a staging check, which I won't run (no deploys, no
     production config).
   - The Python service already handles this case properly (`command_http_proxy_trusted_v1.md`: forwarded
     headers are trusted only from listed peers). The Node room server has no equivalent.

## 2. Flags

| Flag | Default | Effect |
|---|---|---|
| `ECHELON_MULTIPLAYER_LIMITS=1` | off | Abandoned-room reaping and a cap on rooms each client may hold (§4) |
| `ECHELON_MULTIPLAYER_ROOMS_PER_CLIENT` | 2 | The cap, when LIMITS is on |
| `ECHELON_TRUSTED_PROXY_HOPS` | 0 | How many trusted proxies sit in front of Node. 0 keeps `remoteAddress` (unchanged) |
| `ECHELON_MULTIPLAYER_MATCHMAKING=1` | off | Quick-match queue and the spectator room list (the list also needs SEAMLESS) |

## 3. Client address (`clientIp`)

- One shared `clientIp(req, hops)` in `http.ts`, used by the HTTP transport, the WS upgrade and the
  arena budget.
- With `hops = 0` (the default) it returns `req.socket.remoteAddress`, as today.
- With `hops = n` it reads the n-th address from the right of `X-Forwarded-For`, the one the outermost
  trusted proxy saw. If the header is missing, malformed or too short, it falls back to `remoteAddress`.
  - Each trusted proxy appends the address it received from, so entries further left can be forged by
    the client and are never used.
  - The operator must set `hops` only when Node accepts traffic exclusively from those proxies, and
    should verify on staging which hop count yields the real client address.
- Limits whose key could be the proxy (any rule keyed per IP) are enforced only when the operator has
  said who the client is. For that reason, the rooms-per-client cap (§4.2) applies only when `hops > 0`.
  Otherwise the cap is skipped and only reaping applies. A loopback listener doesn't count, because
  behind the Vite dev proxy every local request comes from 127.0.0.1, and the load harness creates many
  rooms from one address.

## 4. Abuse limits (`ECHELON_MULTIPLAYER_LIMITS=1`)

### 4.1 Abandoned-room reaping

- A room closes once **no seat has made a request for 2 minutes**. Spectators don't count.
- Reaping keys on players' `seen`, not on addresses, so it is safe behind any proxy.
- Effect on players:
  - A lobby whose host closed the tab frees its slot after 2 minutes, not 30.
  - A battle where both players are gone for 2 minutes ends. The SEAMLESS pause grace is 90 s per seat,
    so no reconnect the pause would allow is lost.
  - A returning token gets the existing 404 ("Room code expired or does not exist"), and the client
    already handles it.
- Cost: one comparison per room per pump.

### 4.2 Rooms per client

- `create` records the creating client's key on the room.
- Quick-match rooms (§5) count against **both** players' keys. `enqueue` returns the same 429 when the
  client is already at its cap. A ticket whose client reached the cap while waiting (through `create`) is
  not paired, and its next poll returns the 429. (In the first M-B4 cut these rooms carried no key. That
  let two clients that alternated tickets open 10 rooms in 10 s past their caps: verifier-2, board #525.)
  The queue's one waiting ticket per client means a pairing never takes a client past its cap.
- Creating a room while the client already holds `ROOMS_PER_CLIENT` open rooms returns
  **429 `{reason: "rooms-per-client"}`**: "You already have 2 open rooms. Close one or join a friend's".
- The count drops when a room is reaped or expires.
- Joining or spectating has no cap. Those are limited by seats.

### 4.3 Not proposed

- **A failed-join counter against code guessing.** Codes are 48 bits. At the existing 1200 writes per
  minute, the chance of hitting one of 32 live rooms is about 10⁻¹⁰ per minute (32 / 2⁴⁸ per guess, 1200 guesses). A counter isn't worth
  its state.
- **Raising `maxRooms`.** Capacity is a separate decision, and the soak (§12.7) gives no capacity figure
  yet.

## 5. Quick match (`ECHELON_MULTIPLAYER_MATCHMAKING=1`)

Players who have no friend's code press **Quick match** and are paired first-come, first-served.

```
POST   /api/multiplayer/quick   {size?: 4|8|15}   -> 201 {ticket}
GET    /api/multiplayer/quick   Authorization: Bearer <ticket>
                                -> 200 {status:"waiting", waitingMs, size, full?: true}
                                 | 200 {status:"matched", code, token, side}
DELETE /api/multiplayer/quick   Authorization: Bearer <ticket>   -> 204 (leave the queue)
```

- The ticket travels in the `Authorization` header, like seat tokens, so it never appears in a URL or
  an access log. A missing header is 403, an unknown or expired ticket 404, a bad size 400.
- POST and DELETE pass the same same-site origin check as other writes.

- **Tickets:**
  - A ticket is a 32-byte base64url secret. Like seat tokens, it is the only credential.
  - The POST counts against the `create` budget (12 per window), since a match creates a room.
  - The poll and DELETE count against `read`.
- **Pairing:**
  - Runs whenever a ticket is added or polled.
  - Takes the two oldest live tickets that asked for the same size; the default size is 4.
  - The older ticket hosts (blue). The server creates the room through the normal `create` and `join`,
    so every room rule applies.
  - Both players land in the ordinary lobby. They can change armies, press Ready, and the host starts.
    Nothing about battles changes.
- **Liveness:**
  - A waiting ticket that hasn't polled for 10 s (`disconnectMs`) is dropped, so a closed tab never gets
    matched.
  - A matched ticket keeps its credential for 60 s for pickup, then is forgotten.
  - The room itself follows the normal reaping rules.
- **Limits:**
  - At most 64 waiting tickets server-wide (503 beyond that).
  - One waiting ticket per client key, when §3 identifies clients: a second POST returns the existing
    ticket.
  - A full server (`maxRooms`) leaves tickets waiting. The poll shows `status:"waiting"` with
    `full: true`, so the UI can say "All rooms are busy, still looking".
- **Ruleset:** the server's one ruleset (v5 by default) applies, as today. There is no ruleset choice in
  the queue.
- **Self-pairing:** two tabs of one player can pair with each other. That's harmless, so there is no
  check for it.
- **WebSocket:** a matched player gets an ordinary seat token, which can be used with `?transport=ws`.
  The queue itself is HTTP only.

## 6. Spectator room list (MATCHMAKING + SEAMLESS)

```
GET /api/multiplayer/rooms   -> 200 {rooms: [{code, size, map, ruleset?, spectators, maxSpectators, startedAgoS}]}
```

- **Which rooms are listed:**
  - Only rooms whose battle is in progress *and* that are listed.
  - Quick-match rooms are listed by default.
  - Rooms made with a friend's code are private unless the host sends `{type:"listing", listed:true}`
    (any phase; `listed:false` unlists). It is a separate action rather than a `RoomSettings` field, because
    settings are copied into the battle setup and must not change recordings, and changing settings resets
    Ready. Seats and spectators see `room.listed: true` in the view while a room is listed (absent otherwise).
    Without listing on the server the action is the usual 400 "Unknown room action".
- **When a room leaves:** "in progress" is judged as spectators see it. With a spectator copy running, the
  room is listed until that copy reaches the result. Without one, it stays listed for `spectatorDelayMs`
  after the live result, even if the host returns to the lobby at once. A room that closes (both players
  leave, reaping) drops out immediately; that only reveals that the players left.
- **Order:** newest battle first, since those have the most left to watch.
- **Contents:** only what a spectator would see anyway. Codes are safe to share, because both seats are
  taken and spectators are read-only.
  - No tick, no result and no armies, so nothing in the list outruns the 30 s spectator delay.
  - `startedAgoS` is rounded to 10 s and counts from the battle start, not from the result.
  - A room drops out of the list when its spectator feed shows the result, not when the live battle
    ends.
- **Cost:** built at most once per second and shared, at most 32 entries. It counts against the `read`
  budget.
- **Client:** a "Watch a battle" list in the multiplayer menu. A row opens `multiplayer.html?spectate=CODE`,
  the existing M-B3 path. It renders with imperial-ui's existing lobby classes, and adds
  `.room-list`, `.room-list-row`, `.room-list-empty`.

## 7. Tests (planned)

- `clientIp`:
  - hops 0 ignores `X-Forwarded-For`.
  - hops 1 and 2 pick the right entry.
  - Short, malformed or forged headers fall back to `remoteAddress`.
- Reaping:
  - With the flag off, a silent room lives 30 min (as today).
  - With the flag on, a silent lobby or battle closes at 2 min.
  - A room with one polling seat lives on.
- Rooms per client: 429 with its `reason` at the cap. Reaping frees a slot. The cap is skipped when
  clients can't be identified.
- Quick match:
  - First-come pairing, by size.
  - A stale ticket is never paired.
  - The matched credential works on `/state` and over WS.
  - DELETE leaves the queue.
  - The full-server path.
  - Flag off: 404.
- Room list:
  - Private rooms are hidden.
  - A room leaves the list at the delayed result.
  - The JSON has no tick, result or army fields.
  - Flag off: 404.
- Load: one soak run with MATCHMAKING+LIMITS (64 tickets pairing into 32 rooms), in an exclusive heavy
  window.

## 8. Order of work

1. `clientIp` and the LIMITS flag: reaping plus the per-client cap. This is the abuse fix and protects
   today's lobby, so it comes first.
2. Quick-match queue (server, then the lobby button).
3. Room list (server, then the menu list).
4. PROTOCOL §13 and the b-tactics §11 changelog.

Each step is a separate commit with its own tests.
