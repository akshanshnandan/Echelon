# WebSocket default-on readiness (M-B3)

Status: **not ready to flip; keep HTTP polling as the default.** This report gives the evidence
and the exact conditions under which `transport=ws` could become the default. No default is changed
by M-B3. The transport is described in [PROTOCOL.md §9–§10](PROTOCOL.md); the seamless-room
additions are in §12.

## Recommendation

Keep `ECHELON_MULTIPLAYER_WS` off in production and polling as the client default. Turn WebSocket on
in **staging only**, opt-in through `?transport=ws`, and collect the field evidence listed under
"Blocking" below. Flip the client default only when every blocking criterion has passed **on the
real host behind the real proxy**, never on laptop numbers alone.

## Criteria and evidence

| # | Criterion | Evidence so far | Verdict |
| --- | --- | --- | --- |
| 1 | Same authority: clients send only room actions; server state is never trusted from the client | One `Rooms` object behind both transports. `ws.test.ts` checks the client-reconstructed view equals `rooms.view()` for each seat; spectators over WS get the delayed view and every `act` is refused with 403 (`socket-client.test.ts`). | Pass |
| 2 | Correctness of deltas | `delta.test.ts`: `applyDelta(prev, diff(prev, next))` equals `next` over lobby → battle → result → lobby for both seats. | Pass |
| 3 | Reconnect and resume | 8 × 15v15 with a forced TCP drop every 3 s: 144/144 drops resumed (p50 298 ms, p95 660 ms to the next snapshot). All 224 commands were acknowledged exactly once, and 6 in-flight resends were answered from the reply cache (§10). | Pass (laptop) |
| 4 | Update smoothness | 5.16 new frames/s, 0 skipped ticks, against 4.44 and 0.53 skipped with polling (§10). | Pass |
| 5 | Bandwidth | 1.4 KB/s per client on the wire, against 7.9 KB/s for polling with gzip (§10). | Pass |
| 6 | **Tail latency under contention** | Order visible to opponent, p50 / p95. Quiet host: WS 145 / 247 ms, HTTP 215 / 407 ms. Contended re-run by verifier-2: WS 153 / **720** and 260 / **2398** ms over two runs, HTTP 240 / 427 ms. The per-tick push (view, diff, JSON, deflate per socket) competes with other work on the host. | **Fail: blocking** |
| 7 | Server CPU / memory | Same total CPU as polling (7.3 % vs 8.0 % of one core). `pump()`+push takes 15–19 ms against 2.9 ms. RSS is +12–20 MB for the per-socket state (§10). | Pass, with a watch item: the push is inside the pump |
| 8 | Capacity | Limited by policy, not load: 8 battles, 32 rooms, 256 sockets, 16 per IP (§10). Soak with more battles (§12.7, throttled host): 0 room or shadow failures at 16–24 rooms on both transports, but no capacity figure yet. | Pass (policy) |
| 9 | Proxy / host upgrade support | The Vite dev proxy forwards upgrades. **Not yet verified** on the production host and proxy: idle timeouts, upgrade headers, permessage-deflate pass-through. | **Unknown: blocking** |
| 10 | Fallback | A client that fails to open the socket twice in a row starts polling silently. `create`/`join` are always HTTP. Close codes `4403`/`4404` stop the retries. | Pass |
| 11 | Browser coverage | The two-browser e2e passes on both transports (`demo-multiplayer.mjs`, integrator gate). Only Chromium has been tested; Firefox and Safari have not. | Partial |

## What must happen before a flip

1. **Fix or bound the tail (criterion 6).** Choose one, then re-measure on the contended laptop with
   the verifier's method:
   - Move the per-socket diff and deflate out of the pump: push after the pump yields
     (`setImmediate`), so the tick never waits on sockets.
   - Share one diff per room and side (the two seats and the spectators see different views, so
     cache per view key, not per socket).
   - Pass condition: WS order-to-opponent p95 ≤ the HTTP p95 measured in the same session, in
     3 out of 3 contended runs.
2. **Verify on staging (criterion 9).** Run the two-browser e2e with `?transport=ws` against staging
   behind its real proxy. Check that sockets survive a 5-minute idle lobby, that `4404` and `4403`
   close cleanly, and that the polling fallback happens when upgrades are stripped.
3. **Field telemetry for one week of staging play.** Track the share of sessions that fall back to
   polling, resumes per session, and the client-side rtt p95 from the connection indicator (§12.6).
   Flip only if fallback is under 2 % and the resume success rate is at least 99 %.
4. **Firefox and Safari smoke test** of the WS client and of the fallback.
5. **Flip procedure.** Change only the client default (`transport` defaults to ws when the server
   advertises it). Keep `?transport=http` and the automatic fallback, and keep the server flag so it
   can be turned off without a client release. Document this in PROTOCOL.md §9.

## What M-B3 adds to the evidence

- The seamless-room logic (spectators, pause, rematch) lives in `Rooms`, which both transports share,
  so neither transport can bypass it (`rooms-seamless.test.ts`). Over WebSocket, only the spectator path
  has its own test (`socket-client.test.ts`); pause and rematch reach WS clients as ordinary actions and
  views, but no WS-level test covers them yet. The flip decision does not interact with these features.
- The connection indicator measures rtt on both transports, so staging can compare them in the field
  (§12.6).
- Tick-lag soak (PROTOCOL §12.7), first run, on a throttled host:
  - At 16–24 rooms, both transports lost no rooms and no shadows diverged.
  - The legacy clock over WS degraded worst. At 16 rooms it ran at 0.19× real time with a 442 ms mean
    pump and 26 socket errors. HTTP ran at 0.68×.
  - These numbers come from a throttled host, so they are no capacity figure. A post-fix re-soak waits
    for the throttle to be lifted. Until then, they add to the tail-latency concern in criterion 6 and do
    not settle it.
