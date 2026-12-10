# Workstream B — tactics, controls and multiplayer

Owner: `tactics-network` · Branch: `feat/ws-b-tactics-network` · Baseline: `origin/main` eb2b527.

This file is the Workstream B record required by `docs/PARALLEL_DEVELOPMENT.md`: audit, decisions,
tests, measurements, open questions and ruleset changes. Multiplayer transport details live in
[`docs/multiplayer/PROTOCOL.md`](../multiplayer/PROTOCOL.md).

## 1. Method

All combat numbers below come from **controlled, deterministic simulation runs** of the production
online ruleset (`field-command-v5-experimental` with `stable-v1` movement, as used by
`web/src/multiplayer/match.ts`). Nothing in the engine was changed to produce them.

* Scenario code: [`web/src/gameplay/audit/tactics-audit.ts`](../../web/src/gameplay/audit/tactics-audit.ts)
* Characterization test (pins the findings so later rulesets show deliberate differences):
  [`tactics-audit.test.ts`](../../web/src/gameplay/audit/tactics-audit.test.ts)
* Raw output: [`b-tactics-audit.json`](b-tactics-audit.json) — regenerate with
  `cd web; $env:ECHELON_AUDIT_OUT="..\docs\workstreams\b-tactics-audit.json"; npx vitest run src/gameplay/audit`
  (≈3 s of simulation, light CPU).

Controlled scenarios place formations by hand on a 4-formation field (elimination mode, so the
objective timer never cuts a measurement short), then step a fixed number of 0.2 s ticks. The
"commander batch" is 21 full battles where both sides use the shipped coordinated scripted commander
(`commandV5`) on generated maps: the 3×3 stock presets (Vanguard/Bulwark/Outriders) at 8v8 in
classic and elimination modes, plus three 15v15 classic battles. Commander-vs-commander results
describe the rules *as exercised by the current AI*; they are evidence about the ruleset, not
about human play.

## 2. Gameplay systems — where they live and how well they work

| System | Where | Status in v5 | Evidence / note |
| --- | --- | --- | --- |
| Formations (line/column/square) | `field-v4.ts` `commandFormation`, `rules-v4.ts` | Present. 8 ticks to change, 14 involving square; Prussia −2 ticks. Column ×1.28 pace, ×0.78 own fire, ×1.14 incoming; square immobile, ×0.55 own fire. | Column takes 46 vs 41 losses from a frontal heavy-cavalry charge; square 21. |
| Morale | `field-v2.ts` `resolve` | Drops only from hits: `2 + losses×78/people + shock`. Wavering (≤40) is an event with no mechanical effect; rout at ≤24. Recovery only in hold/defend stance with no orders and no enemy within 14 (+0.05/tick). | 8v8: 11.7 route events per battle (211 in 18 battles, of 16 formations each); 15v15: 21.3 (64 in 3, of 30). |
| Fatigue / energy | `field-v3.ts` | Present: move −0.18, charge-move −0.65, fought −0.35 per tick; damage ×(0.72…1) and pace scale with energy. | Energy 10 vs 100: −9 % damage output in an even duel (70 vs 77 enemy losses), −26 % march distance (13.0 vs 17.5 units in 10 s). Small in firefights. |
| Cohesion | — | **Absent** as a separate stat. Formation spacing is cosmetic/movement only. | — |
| Flanking | `rules-v4.ts` `engagementSector`, `field-v4.ts` `shot` | Front/flank/rear ×1 / 1.18 / 1.35 damage, +0/+2/+4 morale shock; squares always count as front. | Works only when the target is **pinned**: rout at 35.2 s (two frontal lines) → 28.2 s (one on the flank) → 21.2 s (one in the rear). An unpinned target pivots to face within 1.6 s (flank) / 3.6 s (rear): +4 % / +17 % damage only. 86 % of all commander-batch losses are frontal. |
| Charge / counter-charge | `field-v3.ts` `commandCharge`, `field-v5.ts` approach, `field-v4.ts` bayonet | Ordered cavalry charge (−30 energy, 12-tick burst ×1.55 speed, ×1.65 hit, shock 7, 65-tick cooldown, blocked from woods/marsh), bayonet (line/elite, ≥45 energy, 90-tick cooldown); distant targets get an approach order. No explicit counter-charge; passive momentum shock ×1.65 for moving cavalry. | Heavy cavalry vs line, front: 41 infantry losses / 10 cavalry losses in 12 s, no rout. **Flank charge = front charge (41/41)** because the infantry turns before impact. Charge hit rate in the batch: 60 % (5.3 charges per battle). |
| Terrain modifiers | `terrain.ts`, `field-v2.ts` | Road 1.15 / marsh 0.56 / woods 0.83 pace (cavalry 0.64 in rough); woods cover ×0.72 vs ranged; artillery cannot fire from woods; no elevation or line of sight. | — |
| Ranged fire | `field-v2.ts` `shot` | Range, cooldown and ammunition per kind; line/elite ×0.74 when moving. | Silent stationary target, per minute: line 72 losses (9 volleys), elite 99, archers 70, rifles 80. |
| Artillery | `field-v2.ts` `range`/`shot` | Min range 6 (field) / 9 (siege), must be stationary 6/10 ticks, ×1.25 vs squares, 0.55 fatality. | Field gun 105 losses/min vs line, 120 vs column or square. **11 % of formations inflict 36 % of all battle losses** (3.3× their share); infantry is 51 % of formations and 32 % of losses. |
| Retreat / rout / regroup | `field-v2.ts`, `field.ts` `rally`, `field-v3.ts` withdraw | Routing units run to their own edge at ×1.35. Manual `rally` only, once per formation ever, only with no enemy within 13; sets morale 45. Withdraw = 16 ticks of ×0.9 outgoing / ×1.18 incoming. | A routed formation left alone for 120 s is **still routing** at the map edge (controlled test; the rule evidence). In the batch 275 of 275 routed formations stayed routed, but that measures the AI: no scripted commander (`commander*.ts`) ever dispatches `rally` (finding for ai-generals). |
| Ammunition | `catalog.ts` | Finite, no resupply; at 0 ammo melee at power 5, range 2.8. | 14 % of ranged formations are empty at battle end. |
| Objectives | `field.ts` `finishTick`, `field-v5.ts` | Classic: centre circle r=10, cumulative hold 85/110/135 s; multiple: 3 points; elimination. | 8v8 classic: 5/9 battles reach the time limit. Elimination: 7/9 decided by a broken army in 98–172 s. |
| Faction differences | `factions.ts`, `field-v5.ts` | France (+7 % pace during bayonet, bayonet fatigue), Britain (−5 % pace, +8 % stationary fire), Prussia (−5 % fire, −2 tick formation change); Guard/Rifles/Landwehr variants. | Small, symmetric modifiers. **Bug:** rifles advertise range 21 but fire no further than archers (17) — `specialRegiments.rifles.range` is never read. |

## 3. Controls — single player (`Battle.tsx`) vs multiplayer (`OnlineBattle.tsx`)

| Control | Single player | Multiplayer | Note |
| --- | --- | --- | --- |
| Click select / Shift add-remove | yes | yes | |
| Box select | yes | yes | |
| Right-click move / attack | yes | yes (`orders.ts` `resolveClick`) | |
| Destination markers (slot preview, blocked ✕) | yes | **no** → yes (B step 3: `orders.ts` `destinationPreview`, exact `Field.slots` mirror) | online map drew only `unit.orders` from frames |
| Drag facing (right-drag) | yes | **no** → yes (B step 3, ground moves only) | |
| Width / depth control | no | no | `slots()` keeps current relative layout rotated; converged groups get a 5-deep grid |
| Attack targeting | yes | yes | |
| Control groups | 1-9 (Ctrl/Shift+digit) | **no** → yes (B step 3: `controlGroupKey`, `recallGroup`; own active formations only) | |
| Order queues (Shift / Queue toggle, ≤12) | yes | Shift+right-click queues (`resolveClick` sends `queue: shift`; there is no Queue toggle). Correction to the audit row, which read the `queue:false` argument only. B step 3 adds a Shift preview of the queued slots | |
| Contextual commands | charge/bayonet target lists, tactics menus | buttons with reasons (`orderReasons`) | |
| Accepted / rejected / pending feedback | client-side guesses; engine returns `boolean` only | server returns **422 "Order rejected by the battlefield" with no reason**; client shows "That order is unavailable here."; no pending state during the POST → B step 3: ack `{tick, accepted, ignored}`, 422 `{reason, refused[]}` plus a readable sentence, client trims to the eligible subset first | |
| "Why isn't my unit doing X" | partial (first failing reason) | partial | see §4.1 |
| M-B2: single-player rejection reasons | v5 sessions now use the same `orderFeedback` as online (`explainAction`): mixed selections act with the eligible regiments and refusals name the reason, e.g. "Rally refused. 3 are not routing." instead of "That order is unavailable here." | unchanged (already had it) | §9 |
| M-B2: keyboard/mouse help | "Keyboard and mouse controls" in the battle briefing (`controls-help.ts`, `ControlsHelp.tsx`) | same panel, multiplayer bindings only | §9 |

## 4. Weaknesses ranked by player impact

Impact = how often a player meets it × how much it changes the outcome or their understanding.
Items 1–5 need **no rule change** (Workstream B step 3/4). Items 6–10 would change rules and can
only ship as a new versioned ruleset (§7).

1. **Mixed selections silently reject every special order.** With "Select all" on any stock preset,
   18/18 all-or-nothing special orders (square, column, bayonet, charge, skirmish, earthworks) are
   rejected outright although 1–6 formations were individually eligible for each. (`rally` is not
   all-or-nothing — it acts on the safe routed subset — and was refused only because nobody was
   routing.) Validation is
   all-or-nothing in the engine; neither client applies an order to the eligible subset or says
   which formation blocked it. *Fix (no rule change):* a pure order-feedback module that returns
   per-formation reason codes and the eligible subset; clients issue to the eligible subset and
   report "applied to 3 of 8 — cavalry cannot form square".
   *Status (B step 3):* `gameplay/order-feedback.ts` (`orderFeedback`, `describeFeedback`) mirrors
   every engine check and is property-tested against the engine; the online client sends the
   eligible subset and reports the rest. Single player is unchanged in this checkpoint.
2. **Online rejections carry no reason and there is no acknowledgement.** The server answers 422
   with a generic message, so the client cannot tell "on cooldown" from "routing" from "blocked by
   marsh"; nothing shows a command is in flight. *Fix:* reason codes in the 422 body, command
   acknowledgement (`accepted`, `tick`) and a pending indicator.
   *Status:* done (ack + reason codes + sentence; see `docs/multiplayer/PROTOCOL.md`). The error
   prefix is unchanged so older clients still match it.
3. **Online controls lag single player.** No control groups, drag facing or destination preview
   (Shift+right-click queueing does exist online — corrected after the audit). These are
   input-logic features (Workstream B) that the renderer only draws. *Fix:* shared pure input
   helpers + destination-slot data, used by both clients. *Status:* done in `orders.ts`; the 2D
   online map draws the markers, and a 3D renderer can call `destinationPreview` for the same data.
4. **Opponent orders leak online.** `view()` sends the full frame, including the opponent's
   `orders` (destinations and targets). A modified client can read enemy intent. *Fix:* strip
   enemy `orders` (and approach targets) per seat in the view; the simulation is unchanged.
   *Status:* fixed as hotfix e38969e + c78e7d5 (also strips the target from enemy
   `charge_prepare` events). Follow-up for v0.11.2 (verifier-2 #251 obs. a): the target is also
   stripped from enemy `charge_failed` events, since an aborted approach or refused launch was never
   visible (`rooms-intent-failed.test.ts`).
5. **Group moves run at the slowest member's pace without saying so.** Light cavalry ordered
   alone: 16.4 s for the test march; with one infantry formation selected: 33.0 s (2.0×). This is
   deliberate cohesion, but invisible. *Fix:* preview label ("marching at infantry pace") now; an
   optional "independent pace" modifier would be a client choice of separate orders.
   *Status (online):* `orders.ts` `marchNote` reports "The group keeps the pace of <regiment>, its
   slowest regiment (2.0× slower than its fastest)" after a mixed-speed ground move or advance;
   tested against the engine's order pace.
6. **Rout is effectively final.** A formation left alone for 120 s never regroups and a rally works
   once (controlled runs). The scripted commander never issues `rally`, so in AI battles every routed
   formation stays out (275/275); with ~12 route events per 16-formation battle, most units fight one
   engagement. Manual rally helps attentive humans but
   punishes multitasking. *Candidate v6:* automatic regroup once a routed unit is clear of enemies
   for a period, at reduced morale, at most once — compared against v5 by controlled runs.
   *Status:* `autoRegroup` in `field-command-v6-experimental` (§7).
7. **Artillery out-earns its cost.** 11 % of formations, 36 % of losses (field gun cost 130 vs line
   100). Per minute in isolation it is only 1.46× line infantry; the excess comes from range 27
   letting it fire for most of the battle unopposed. *Candidate v6:* range falloff or ammunition
   cap, measured with the same batch.
   *Status:* `artilleryFalloff` in v6 (§7): artillery share of losses 36 % → 30 %.
8. **Squares shelter cavalry as well as infantry.** A square halves the charge damage (21 vs 41)
   but its own fire is ×0.55, so cavalry takes **fewer** losses attacking a square (6) than a line
   (10). Squares should punish cavalry that stays engaged. *Candidate v6:* no fire penalty for
   squares against mounted targets.
   *Status:* `squareVolley` in v6 (§7): cavalry losses against a square 6 → 11.
9. **Flanks matter only when pinned; cavalry flank charges equal frontal ones.** Targets pivot to
   face a flank threat in 1.6 s. *Candidate v6:* resolve the charge sector at charge start, and/or
   slow pivoting while engaged frontally.
   *Status:* `chargeSector` in v6 (§7): flank charge 41 → 46 infantry losses (rear stays 51).
   Pivot speed is unchanged.
10. **Rifles range bug** (21 advertised, 17 actual). *v6:* honour `specialRegiments.rifles.range`.
    *Status:* `specialRange` in v6 (§7): rifles now fire to 21.

Lower impact: fatigue is mild in firefights (−9 % damage at 10 energy); wavering has no mechanical
effect; no ammunition resupply (14 % run dry); no cohesion stat; no elevation or line of sight.
These are documented but not proposed — none showed a large effect in the measurements.

## 5. Decisions

* D1 (this milestone): the audit uses the production online ruleset; v1–v4 are historical and
  unchanged.
* D2: control and feedback fixes (items 1–5) come before any rule change, per the brief.
* D3: rule changes, if any, ship only as `field-command-v6` behind a flag, with v5 replays and
  online `field-v5-online-v1` recordings verifying unchanged.
* D4: the WebSocket transport is a push layer over the same `Rooms` object as HTTP polling; the
  authoritative simulation, room lifecycle and seat tokens are shared, so both transports can
  serve one room at once. Server side it is off unless `ECHELON_MULTIPLAYER_WS=1`; the client uses
  it only with `?transport=ws` and falls back to polling after two failed connection attempts.
  Seat tokens travel in the first message, never in the URL. Details: PROTOCOL.md §9.
  Measured effect (PROTOCOL.md §10): lower bandwidth (1.0–1.5 vs 7.9 KB/s per client) and
  reliable resume (144/144 here, 141/141 in verifier-2's re-run, every command run exactly once)
  are confirmed. Latency is comparable to polling: a p95 advantage was measured once on a quieter
  host and did not reproduce under load (verifier-2: 153/720 and 260/2398 ms p50/p95 vs HTTP
  240/427 ms). A 4403/4404 close (seat or room gone) ends in a terminal "seat no longer valid"
  screen, never an endless "Reconnecting…"; polling does the same on HTTP 403/404.
* D5: order acknowledgement and rejection reasons are additive response fields; the 422 error
  prefix is unchanged so older clients still recognise it.
* D6: the five rule changes for items 6–10 ship together as `field-command-v6-experimental`. It
  is opt-in for online rooms only (`ECHELON_MULTIPLAYER_RULESET=v6`) and stays off by default.
  Single player, arena-v2 and every older version are unchanged. Each change can be switched off
  separately for measurement. Recordings always replay with all five on.

## 6. Tests and measurements

| Check | Result | Commit |
| --- | --- | --- |
| `npx vitest run src/gameplay/audit` | pass (characterization of §2/§4 findings) | 364c1a7 |
| `rooms-intent.test.ts` (enemy orders, approach targets, `charge_prepare` targets hidden in battle; full frame after result equals replay final) | pass, 20/20 `src/multiplayer` on eb2b527 + hotfix | e38969e, c78e7d5 |
| `order-feedback.test.ts` (per-formation reasons and eligible subset agree with the engine for every special order on every stock preset) | pass | this checkpoint |
| `orders.test.ts` (control groups, destination preview equals `Field.slots`, march note equals engine pace, armed-order reasons) | pass | this checkpoint |
| `rooms-feedback.test.ts`, `http.test.ts` (ack `{tick, accepted, ignored}`, 422 `{reason, refused[]}`, origin/body/budget checks of the extracted HTTP transport) | pass | this checkpoint |
| `delta.test.ts` (diff/apply round-trip over a whole battle; deltas < 50 % of full views) | pass | this checkpoint |
| `ws.test.ts` (RFC 6455 framing, masking, fragments, size cap, permessage-deflate; hello/snapshot/delta/ack/reject; exactly-once resend after reconnect; room isolation; seat-token ownership; idle close; result + replay) | pass | this checkpoint |
| `socket-client.test.ts` (reconnect + resume, pending resend with the same seq, fallback to polling, no retry on 4403/4404, terminal seat state when the room expires while disconnected, unanswered-order warning) | pass | this checkpoint, review fixes |
| HTTP and WebSocket load runs | see PROTOCOL.md §7 and §10. WS: lower bandwidth and reliable resume confirmed by verifier-2; latency comparable to polling (p95 advantage not reproduced under load) | this checkpoint |
| Full web suite: `tsc -b`, `vitest` (44 files / 220 tests), `build`, `build:unified-preview`, `build:online` | pass | this checkpoint |
| `pytest` web subset (`test_web_load_probe`, `test_proxy_rate_boundary`, `test_command_v4`, `test_command_result`, `test_command_recording_v5_web`) | 26 passed | this checkpoint |
| Archived online replay `docs/phase37a/demo-replay.json` through `node dist-online/server.js` | `Verified b7a11d2f…` (same digest as on eb2b527) | this checkpoint |
| `field-v6.test.ts` (all changes off = v5 tick for tick; v6 recording verifies only as v6; each change moves its controlled finding and is a no-op when off) | 9 pass | v6 checkpoint |
| `match-v6.test.ts` (v6 online match and room replay verify as `field-v6-online-v1` and fail as v5; v5 stays the default with an unchanged recording shape; `ruleset` is only in v6 room views) | 4 pass | v6 checkpoint |
| v5-vs-v6 comparison (`ECHELON_AUDIT_V6_OUT`, 8 commander batches, about 2 min), incl. all-off v6 batch == v5 batch | pass, `b-tactics-v6-comparison.json` | v6 checkpoint |
| Full web suite at the v6 checkpoint: `tsc -b`, `vitest` (46 files / 233 tests + 1 env-gated skip), `build`, `build:unified-preview`, `build:online`; pytest subset 26 passed; demo replay `Verified b7a11d2f…` (unchanged) | pass. Long whole-battle tests now carry explicit 120 s timeouts (verifier-2 #132) | v6 checkpoint |
| Two-browser multiplayer e2e `scripts/demo-multiplayer.mjs` (headless Chromium, two independent contexts, built `dist-online/server.js` with `ECHELON_MULTIPLAYER_WS=1`) | was already broken on eb2b527 (it predates the button-based lobby); script updated. Polling run: both order streams, seat isolation and reconnect verified; blue Victory / red Defeat mirrored; replay `Verified 1b81e84b…`; both returned to lobby. WS run (`ECHELON_DEMO_QUERY=?transport=ws`, host on the socket): same checks pass, replay `Verified e63213e9…` | review fixes |

## 7. Ruleset changes

Production rules are **unchanged**. `field-command-v5` (and stable-v1 movement) stays the default
everywhere. It remains the only ruleset for single player, arena-v2 and the online default.

**`field-command-v6-experimental`** (`web/src/gameplay/rules-v6.ts`, `field-v6.ts`, `FieldV6 extends FieldV5`)

* *Enable:* only on the online server, with `ECHELON_MULTIPLAYER_RULESET=v6`. Rooms then start
  `FieldV6` battles. Their views carry `ruleset: "v6"`, and finished replays carry version
  `field-v6-online-v1`. `verifyOnline` and the server's arena verify endpoint (`POST /arena-local/verify`) accept both versions and
  re-simulate each with its own ruleset. A dev build's replay reader also opens single-player v6
  recordings (`version: "field-command-v6-experimental"`). The single-player UI cannot start a v6
  battle yet.
* *Unit state:* v6 adds two unit fields, `regroupClear` (ticks clear of enemies while routing) and
  `chargeSector` (sector locked at charge launch). These exist only in v6 frames. The
  observation/action schema of v1–v5 is unchanged. Online views zero the opponent's `regroupClear` during the
  battle (`hideIntent`), because the regroup countdown is internal state and not visible on the field.

| Change (`RulesV6Changes`) | Rule | Controlled run v5 → v6 |
| --- | --- | --- |
| `autoRegroup` (item 6) | A routing unit that has never rallied and has no active enemy within 13 for 75 consecutive ticks (15 s) regroups at morale 35, at most once. The rally counts as its one rally, so a manual rally afterwards is refused | Lone routed unit after 600 ticks: still routing at morale 25 → regrouped at tick 75, morale 35. A routed unit with an enemy at 8 never regroups |
| `artilleryFalloff` (item 7) | Beyond half its maximum range, an artillery shot's damage falls linearly, down to ×0.6 at maximum range (field gun: from 13.5 to 27) | Field gun vs line, losses/min: gap 8 and 14: 105 → 105; gap 20: 105 → 102; gap 26: 105 → 91. Siege at 25: 104 → 84 |
| `squareVolley` (item 8) | A square that has finished forming fires at full strength (×1, not ×0.55) at mounted targets. It still takes half charge damage | Cavalry charging a square: cavalry losses 6 → 11; infantry losses 21 → 21. Line: unchanged (10) |
| `chargeSector` (item 9) | A cavalry charge keeps the sector it was launched from. The impact uses the worse (for the defender) of the launch sector and the current one, so pivoting during the approach no longer turns a flank charge into a frontal one. Squares are always charged from the front | Infantry losses to a charge: front 41 → 41; flank 41 → **46**; rear 51 → 51; square 21 → 21 |
| `specialRange` (item 10) | Rifles (and any special regiment with a longer listed range) fire to their listed range while they have ammunition | Rifles' maximum firing gap 17 → 21. `inspectUnit` now shows 21, so the display matches the rules |

Commander batch (same 21 scripted battles as §1: 18 at size 8 + 3 at size 15, fixed seeds;
`docs/workstreams/b-tactics-v6-comparison.json`). The committed JSON is the test output trimmed for size:
the per-battle `detail` arrays are removed, and `blueWins` and `generatedBy` are added. Every aggregate metric is
unchanged, so it is not byte-identical to what `ECHELON_AUDIT_V6_OUT` writes. verifier-2 regenerated the batch
and found every metric identical.

| Metric | v5 | v6 (all) | autoRegroup only | artilleryFalloff only | squareVolley only | chargeSector only | specialRange only |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Artillery share of losses (11 % of units) | 36 % | **30 %** | 34 % | 32 % | 35 % | 36 % | 36 % |
| Rallies / routed units left routing | 0 / 275 | **281 / 183** | 270 / 158 | 0 / 269 | 0 / 279 | 0 / 275 | 0 / 275 |
| Route events per battle | 13.1 | 22.1 | 20.4 | 12.8 | 13.3 | 13.1 | 13.1 |
| Charges per battle / hit rate | 5.3 / 0.60 | 8.3 / 0.59 | 8.5 / 0.60 | 5.3 / 0.60 | 5.3 / 0.60 | 5.3 / 0.60 | 5.3 / 0.60 |
| Loss share front / flank / rear | 86 / 11 / 3 % | 85 / 11 / 3 % | 85 / 12 / 3 % | 86 / 11 / 4 % | 86 / 11 / 3 % | 86 / 11 / 3 % | 86 / 11 / 3 % |
| Mean battle seconds | 185.9 | 203.2 | 202.5 | 183.2 | 180.0 | 185.9 | 185.9 |
| End: time limit / crossroads / army broken | 8 / 6 / 7 | 10 / 4 / 7 | 10 / 4 / 7 | 7 / 6 / 8 | 7 / 6 / 8 | 8 / 6 / 7 | 8 / 6 / 7 |
| Blue wins (of 21) | 14 | 14 | 13 | 13 | 14 | 14 | 14 |

What this shows:

* `autoRegroup` changes AI battles the most. Regrouped units fight again, so there are more
  route events and charges, and battles last longer. This is the intended "second engagement"
  effect.
* `artilleryFalloff` brings artillery's share of losses down. With every change on it reaches
  30 %, which is still above its 11 % of units. Item 7 is reduced, not solved.
* `chargeSector` and `specialRange` change almost nothing in the batch. The scripted commander
  rarely launches flank charges, and no stock preset fields rifles. Their evidence is the
  controlled runs above. They fix rules that were wrong for human players.
* Side balance on this batch is unchanged (14/21 blue wins in both).
* *Caveat:* 21 deterministic battles with one shipped commander. This is a sanity check, not a
  balance proof (§8).

*Effect on prior comparisons:*

* v1–v5 rules, v5 single-player recordings, `field-v5-online-v1` online recordings and every
  published v5 number are unchanged. The archived `docs/phase37a/demo-replay.json` still verifies
  with digest `b7a11d2f…`, and the v5 audit test still pins the §4 findings.
* The only edit to older code is a pure refactor in `FieldV4.shot`. The sector and own-fire
  expressions moved into two protected hooks (`attackSector`, `ownFireModifier`) that V6
  overrides, with identical arithmetic. Proof: the v5 replay digest, the existing v4/v5 tests,
  and `FieldV6` with every change off matching v5 tick for tick and batch for batch.
* v6 results are **not comparable** with v5 batch or training results. Any agent evaluated on v6
  needs its own v6 baseline.

## 8. Open questions

* Is the shipped commander representative enough for balance conclusions on artillery (item 7),
  or should the v6 comparison also include scripted human-like plans? (Commander work belongs to
  `ai-generals`, not yet launched.)
* Should automatic regroup (item 6) apply to single player and multiplayer at once, or start as
  an opt-in mode? *Current answer:* online opt-in only (D6). Wiring v6 into single player needs a
  setup option in `Battle.tsx`/`Game.tsx`, which are shared UI files.
* Promote v6 (or a subset) to the default? That needs human playtests on v6 rooms. If it happens,
  it would be a new production version string, not an in-place edit of v5.
* Item 7 remains partly open (30 % of losses from 11 % of units). Should the next step be an
  ammunition cap or a cost change? That should be decided with a stronger or more varied
  commander.

## 9. M-B2: ruleset label, controls polish, staging plan

No rule changed. Every v1–v6 recording replays unchanged, and so does every published number.

* **v6 rooms on the client.** `orders.ts` `fieldVersionFor(room.ruleset)` drives regiment names, the
  inspection panel, the regiment cards and the range ring in `OnlineBattle.tsx`. Before this, they were
  hard-coded to v5. `rulesetLabel` shows "Experimental rules v6" in the lobby eyebrow and the battle header.
  v5 rooms show nothing new. `BattleHud.tsx` now treats v6 as part of the v5 family (`rules-v3.ts`
  `v5Family`). Without that, passing v6 would have hidden faction, formation, stance, earthworks and approach
  lines. This closes the #174 nit.
* **Panel range matches the simulation.** The inspection panel showed a special regiment's advertised range
  in every ruleset. The v5 simulation and the range ring use the base kind's range (rifles 17), and only v6
  uses the advertised one (21). The panel now reads `inspectUnit().maximumRange` like the ring does. This is
  display-only. It affects single-player v5 rifles, landwehr and guard. Online armies have no special
  regiments.
* **Single-player rejection reasons.** `Battle.tsx` `issue()` runs battle-phase actions in v5 sessions through
  `order-feedback.ts` `explainAction`, the single-player counterpart of the online `prepareCommand`. The
  regiments that can obey act, and the message counts the rest ("Formation change: 3 of 8 regiments. 5 are
  not line or elite infantry."). A full refusal gives its reason ("There is no room for those formations
  there.", "Rally refused. Line infantry is not routing.") instead of the generic per-type sentence, which
  remains the fallback if the engine still refuses. Deployment, begin, v1–v4 sessions and replays are
  unchanged. Restricting an action to its eligible subset is what the engine accepts anyway: the
  `order-feedback.test.ts` property test checks this. The recorded action lists only the obeying ids.
* **Keyboard and mouse help.** The single-player and multiplayer battle briefings gain a collapsible
  "Keyboard and mouse controls" panel generated from `controls-help.ts`. It shows only the bindings that exist
  in that context: tactical hotkeys only where `Battle.tsx` handles them, 3D camera keys only in 3D, and no
  pause or keyboard camera online. `controls-help.test.ts` pins the lists. Styling hook: `.controls-help`
  (imperial-ui).
* **Staging test plan:** [`docs/multiplayer/STAGING_TEST_PLAN.md`](../multiplayer/STAGING_TEST_PLAN.md).
  It has three stages: candidate build with both switches off, WebSocket on, then v6 on. It covers owner
  steps, checks, stop criteria and rollback. Nothing is deployed.

Shared files touched (minimal edits): `gameplay/BattleHud.tsx` (v5-family checks, panel range),
`gameplay/Battle.tsx` (`issue()` explanation, one help line in the briefing; nothing in the 3D view block or
renderer wiring), `multiplayer/OnlineBattle.tsx` (room ruleset, header label, help panel; agreed with
battlefield-3d in #320), and `multiplayer/OnlineLobby.tsx` (eyebrow label).

Tests: `inspect-ruleset.test.ts` (v6 names, faction and formation in the panel; range 21 in v6 and 17 in v5,
in both reading and markup), `order-explain.test.ts` (mixed formation change restricted and accepted by a
real v5 session; reasons for full refusals; pass-through of deploy, begin and valid orders),
`controls-help.test.ts`, `online-ruleset.test.ts`.

## 10. M-B3: seamless multiplayer

### 10.1 Changelog (player-facing)

- **Single player, behaviour change since M-B2:** when a v5 selection mixes regiment types, an order now
  goes to the regiments that can carry it out. The others stay put, and a message says why (for example
  "Charge: 2 are not cavalry"). Before M-B2 the whole order was refused with "That order is unavailable
  here." and no regiment moved. Multiplayer already worked this way. Engine rules did not change; the client
  now sends only the eligible regiments.
- Replays: the keyboard and mouse help now lists only what works in a replay (click to inspect, box select,
  camera, Space). It no longer shows right-click orders, O or the 1–9 divisions, which replays disable.
- Multiplayer help prose matches the bindings: Ctrl+1–9 or Shift+1–9 stores a group.
- The protocol doc no longer uses a rifle range as its v6 example, because online armies only contain core
  regiment types.
- **Multiplayer, only on servers with `ECHELON_MULTIPLAYER_SEAMLESS=1` (off by default):**
  - A connection indicator (good / fair / poor / offline, with the round trip in ms) in the lobby and the battle bar.
  - If a player drops, the battle pauses for up to 90 s per player per battle. Both players see a
    banner with the countdown, and a player who lost their own connection sees how long they have been
    offline. While paused, the player who is still connected cannot give orders ("The battle is paused
    while your opponent reconnects"), so neither side gains time.
  - Rematch from the result screen: both players press Offer / Accept rematch and the same armies fight
    again. The host can still return both players to the lobby to change armies.
  - Spectators: "Copy spectator link" in the lobby (`multiplayer.html?spectate=CODE`). Up to 4 spectators
    per room watch a read-only map 30 s behind the live battle. Neither side's orders are shown. They can
    download the verified replay once their delayed view reaches the result. The armies, settings and
    connection status in their lobby stay as they were when the battle began until the delayed view shows
    the result, so spectators can't tell early that the battle has ended.
- **All servers, robustness:** if one room's battle throws an error, only that room is closed. Before this
  change, the error could stop the server and end every room on it. Nothing else changes.
- **Only on servers with `ECHELON_MULTIPLAYER_CLOCK=catchup` (off by default):** battles that fall behind
  under load catch up, by up to 2 s, instead of losing that time. Each room always runs at least as many ticks
  per pump as the default clock, so when the host is starved of CPU a catchup server is never slower than the
  default server.
- Servers without the flag look and behave exactly as before.

### 10.2 Design

- **Server, behind flags.** `clock.ts` adds the `catchup` pacing policy (`ECHELON_MULTIPLAYER_CLOCK`).
  `rooms.ts` adds spectators, the delayed shadow match, the disconnect pause and rematch votes
  (`ECHELON_MULTIPLAYER_SEAMLESS`), and `MAX_BATTLES` sets the soak cap. The engine is untouched: the
  shadow replays the live command log with the `verifyOnline` loop, and pacing changes only wall-clock
  timing. Protocol: [PROTOCOL.md §12](../multiplayer/PROTOCOL.md).
- **Client.** `presence.ts` holds the pure logic: link quality, RTT EWMA, countdowns, rematch state and
  spectator labels. `RoomStatus.tsx` renders the indicator, banner and rematch panel. `SpectatorBattle.tsx`
  is a read-only 2D view. `main.tsx` wires them in, only when the server sends `view.room`.
  `OnlineBattle.tsx` takes an optional `extras` slot prop, and `OnlineLobby.tsx` takes the spectator
  link and indicator props.
- **Style hooks for imperial-ui (unstyled here):**
  - `.net-indicator[data-quality]`, `.net-indicator-bars`, `.net-indicator-text`
  - `.room-banner[data-kind=pause|reconnect]`
  - `.rematch-panel`
  - `.spectator-battle`, `.spectator-chip`, `.spectator-link`, `.spectator-count`
- **Catchup floor.** The soak showed a flaw in the first catchup budget: one wall-clock budget (25 ms) was
  shared by all rooms. When the host was starved, the first room spent the whole budget and the other rooms
  were deferred, so they ran slower than they would on the default clock. Now `clock.guaranteed(now)` returns
  `min(due, 3)`, which is the default clock's per-pump cap. `stepLive` always runs those ticks. The budget only
  limits the 4th tick, which repays debt. See PROTOCOL §12.1 and §12.7.
- **WS default:** not flipped. See [WS_DEFAULT_READINESS.md](../multiplayer/WS_DEFAULT_READINESS.md).

### 10.3 Tests

- `clock.test.ts`: both policies, debt bounds, and identical recordings under steady, jittery and stalling
  pumps. A starved budget never holds a room below the default clock's pace: every room runs its guaranteed
  ticks, and only debt-repaying ticks are deferred.
- `rooms-seamless.test.ts`:
  - Flags off leaves the wire format unchanged.
  - The spectator gets the exact delayed battle, with intent hidden for both sides, and the replay only
    after the delay.
  - Spectators get 403 on act, and a full room returns 409.
  - Pause, grace and rematch.
  - During a pause, orders from the connected seat return 409 `paused`.
  - The spectator lobby keeps the armies, settings and connection flags from the start of the battle until
  the delayed result. A player who drops after the live result shows as dropped only then.
  - A room that throws is closed on its own (`roomFailures`), and a shadow that diverges is dropped
    (`shadowFailures`).
- `socket-client.test.ts`: ping RTT, and a spectator over WS.
- `presence.test.ts`.

### 10.4 Measurements

- **Soak #1** ([PROTOCOL.md §12.7](../multiplayer/PROTOCOL.md)): 8–24 rooms of 15v15 battles, both
  transports, both clocks, plus spectators.
  - The host was throttled (board #441), so these numbers measure robustness and are not a capacity
    figure.
  - No room failed, no shadow diverged, and no order was refused. Every one of the 16 spectators joined
    and caught up.
  - The soak found the catchup budget starvation that 6d9d27a fixes (§10.2).
  - Tick lag p95 was 600–2510 ms with legacy HTTP and 5000 ms or more (the top histogram bucket) in the
    most loaded runs.
- **Re-soak after the fix:** scripted (paired legacy/catchup runs) and deferred until the throttle is
  lifted (board #442).

### 10.5 Files changed in M-B3

- **Server:** `clock.ts`, `rooms.ts`, `server.ts`, `http.ts`, `ws.ts`, `match.ts`, `protocol.ts`.
- **Client:** `presence.ts`, `RoomStatus.tsx`, `SpectatorBattle.tsx`, `socket-client.ts`.
- **Shared, minimal changes:**
  - Multiplayer UI: `main.tsx`, `OnlineBattle.tsx` (the `extras` slot), `OnlineLobby.tsx`.
  - Single player: `gameplay/Battle.tsx` (1 line), `gameplay/controls-help.ts`.
- **Tests:** `clock.test.ts`, `rooms-seamless.test.ts`, `presence.test.ts`, `http.test.ts`,
  `socket-client.test.ts`, `controls-help.test.ts`.
- **Scripts:** `web/scripts/load-multiplayer.mjs` (soak options), `web/scripts/demo-multiplayer.mjs`
  (download wait).
- **Docs:** `PROTOCOL.md` §12, `WS_DEFAULT_READINESS.md`, this file.

## 11. M-B4: quick match, battle list, abuse limits

Design: [MATCHMAKING.md](../multiplayer/MATCHMAKING.md). Protocol: [PROTOCOL.md §13](../multiplayer/PROTOCOL.md).
Every feature is behind a flag that is off by default, and servers without the flags behave exactly as before.

### 11.1 Changelog (player-facing)

- **Only with `ECHELON_MULTIPLAYER_MATCHMAKING=1`:**
  - The multiplayer page gets a **Quick match** panel. Pick 4, 8 or 15 regiments and press Find an opponent.
    The next player looking for the same size is paired with you, and you both land in an ordinary battle
    room (the earlier player hosts as Blue). The line under the button counts the wait. If every room on the
    server is in use, it says "All rooms are busy. Still looking…".
  - With SEAMLESS on too, the page gets a **Watch a battle** list of public battles in progress. Each row
    shows size, map, how long ago it started (in minutes) and how many spectators are watching, with a
    Watch link to the existing spectator page. Quick-match battles are public. A host can list a private
    room through the protocol (`{type:"listing"}`); there is no lobby toggle for it yet.
  - A battle leaves the list only when a spectator would see its result (30 s after the live result), so
    the list never announces an ending early.
- **Only with `ECHELON_MULTIPLAYER_LIMITS=1`:**
  - A room closes 2 minutes after its last player request, not 30. A lobby whose host closed the tab
    frees its place quickly. Spectators don't keep a room open.
  - With `ECHELON_TRUSTED_PROXY_HOPS` set as well, one player can hold at most 2 open rooms (429 "You
    already have 2 open rooms. Close one or join a friend's.").
- **Only with `ECHELON_TRUSTED_PROXY_HOPS=n`:** per-address limits use the client address reported by the
  n trusted proxies, not the proxy's own address.

### 11.2 Design

- **Server.**
  - `quick.ts` is the queue. It pairs the two oldest live tickets per size through the normal
    `Rooms.create`/`join`, so every room rule still applies.
  - `rooms.ts` gains reaping, the per-client cap, the listing flag and `list()`.
  - `http.ts` gains `clientIp` and the `/quick` and `/rooms` routes; `ws.ts` uses `clientIp`.
  - `server.ts` maps the flags.
  - The engine, recordings and the default wire format are untouched. `listed` is a room property, not a
    `RoomSettings` field, because settings feed the battle setup.
- **Client.**
  - `matchmaking.ts` holds the logic, with an injectable fetch: probing, the ticket poll loop, cancel, and
    labels.
  - `MatchmakingPanels.tsx` renders the two panels. Each renders nothing unless the server answers that it
    has the feature, so the default page is unchanged.
  - `main.tsx` mounts both on the landing page (2 lines).
- **Style hooks for imperial-ui (unstyled here):** `.quick-match`, `.quick-match-status`, `.room-list`,
  `.room-list-row`, `.room-list-empty`. Both panels reuse `.online-dispatch`, `.muster-choice` and
  `.muster-segments`, so they pick up the existing lobby look. `.online-entry` now has up to 4 children.

### 11.3 Tests

- `limits.test.ts`:
  - `clientIp` with 0, 1 and 2 hops, and forged or malformed headers.
  - Reaping on and off; one polling seat keeps a room.
  - The per-client cap and its `reason`, the slot freed by reaping, and HTTP create with and without
    trusted hops. The quick-match POST gets the same 429 at the cap. The `ECHELON_PROXY_PROBE` report
    stops after its limit.
- `quick.test.ts`:
  - Pairing by size and first come; the older ticket hosts.
  - Stale tickets are never paired; uncollected matches are forgotten; leaving.
  - The full-server path pairs once reaping frees a room.
  - One waiting ticket per known client, bad sizes, and the queue cap.
  - Quick rooms count against both players' caps (verifier-2's alternating-tickets case from #525 opens 0
    rooms past the cap), and a client capped while waiting is refused with the 429, not paired.
  - Over HTTP: 404 when off, the Bearer ticket, the origin check, the matched seat working on `/state`,
    and DELETE.
- `roomlist.test.ts`:
  - Off unless listing and SEAMLESS are both on.
  - The row contains only spectator-visible fields.
  - Private rooms stay hidden until the host lists them, and only the host can.
  - A room stays listed until the delayed result, with and without a spectator copy and after an
    immediate return to the lobby.
  - The 1-second cache; HTTP 404 when off.
- `matchmaking.test.ts`: feature probes, the ticket poll loop with its Bearer header, cancel → DELETE,
  expired tickets, a dropped poll being retried, a full queue, and the labels.

### 11.4 Files changed in M-B4

- **Server:** `rooms.ts`, `http.ts`, `ws.ts`, `server.ts`, `protocol.ts`; new `quick.ts`.
- **Client:** new `matchmaking.ts`, `MatchmakingPanels.tsx`. Shared, minimal: `main.tsx` (import plus 2
  mounted components).
- **Tests:** new `limits.test.ts`, `quick.test.ts`, `roomlist.test.ts`, `matchmaking.test.ts`.
- **Docs:** `MATCHMAKING.md`, `PROTOCOL.md` §13, this file, and `STAGING_ROLLOUT.md` (the staging
  checklist for the M-B3 and M-B4 flags).

### 11.5 Review fix (verifier-2, #525)

- **Quick match no longer gets around the rooms-per-client cap.** `Rooms.create(client, {guest})` records
  both keys, and `Rooms.checkClientCap` is shared by `create`, `enqueue` and pairing.
- **`ECHELON_PROXY_PROBE=1`** (staging only, off by default) logs `PROXY {peer, forwarded, hops, key}` for
  the first 16 room-creating requests. This lets STAGING_ROLLOUT H0 compare the derived key with the
  tester's own public address, which is the only check that catches an edge proxy in front of Render's.
