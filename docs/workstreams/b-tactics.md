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
   `charge_prepare` events).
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
7. **Artillery out-earns its cost.** 11 % of formations, 36 % of losses (field gun cost 130 vs line
   100). Per minute in isolation it is only 1.46× line infantry; the excess comes from range 27
   letting it fire for most of the battle unopposed. *Candidate v6:* range falloff or ammunition
   cap, measured with the same batch.
8. **Squares shelter cavalry as well as infantry.** A square halves the charge damage (21 vs 41)
   but its own fire is ×0.55, so cavalry takes **fewer** losses attacking a square (6) than a line
   (10). Squares should punish cavalry that stays engaged. *Candidate v6:* no fire penalty for
   squares against mounted targets.
9. **Flanks matter only when pinned; cavalry flank charges equal frontal ones.** Targets pivot to
   face a flank threat in 1.6 s. *Candidate v6:* resolve the charge sector at charge start, and/or
   slow pivoting while engaged frontally.
10. **Rifles range bug** (21 advertised, 17 actual). *v6:* honour `specialRegiments.rifles.range`.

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
* D5: order acknowledgement and rejection reasons are additive response fields; the 422 error
  prefix is unchanged so older clients still recognise it.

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
| `socket-client.test.ts` (reconnect + resume, pending resend with the same seq, fallback to polling, no retry on 4403/4404) | pass | this checkpoint |
| HTTP and WebSocket load runs | see PROTOCOL.md §7 and §10 | this checkpoint |
| Full web suite: `tsc -b`, `vitest` (44 files / 220 tests), `build`, `build:unified-preview`, `build:online` | pass | this checkpoint |
| `pytest` web subset (`test_web_load_probe`, `test_proxy_rate_boundary`, `test_command_v4`, `test_command_result`, `test_command_recording_v5_web`) | 26 passed | this checkpoint |
| Archived online replay `docs/phase37a/demo-replay.json` through `node dist-online/server.js` | `Verified b7a11d2f…` (same digest as on eb2b527) | this checkpoint |
| Two-browser multiplayer e2e `scripts/demo-multiplayer.mjs` | was already broken on eb2b527 (it predates the button-based lobby); script updated, `ECHELON_DEMO_QUERY=?transport=ws` runs the host on the socket. Rerun pending a quiet machine slot | this checkpoint |

## 7. Ruleset changes

None yet. The production rules are unchanged at this checkpoint. Any later change will be listed
here with its version string, the flag that enables it, and its effect on prior comparisons.

## 8. Open questions

* Is the shipped commander representative enough for balance conclusions on artillery (item 7),
  or should the v6 comparison also include scripted human-like plans? (Commander work belongs to
  `ai-generals`, not yet launched.)
* Should automatic regroup (item 6) apply to single player and multiplayer at once, or start as
  an opt-in mode?
