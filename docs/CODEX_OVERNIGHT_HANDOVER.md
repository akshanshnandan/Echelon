# Codex recovery handover — 18–19 December 2026

## State and recovery

Development began from the clean `C:\Users\aksha\Desktop\Echelon-integration`
worktree at `9e14be3`, already 52 commits ahead of remote `integration/next`
(`43609ae`). The older `Desktop\Echelon` checkout was not used. All eight
Antigravity worktrees and their untracked files were preserved. Named worker
branches matched their remote tips; the complete inventory, implementation
assessment and limitations are in [CODEX_RECOVERY_AUDIT.md](CODEX_RECOVERY_AUDIT.md).
The initial integration build already had a functioning Imperial homepage,
3D/2D battle renderer, online multiplayer, trained-policy preview and campaign
prototype. There was no reason to reconstruct them.

Git author was configured. A dedicated recovery worktree was created at
`C:\Users\aksha\Desktop\Echelon-codex-recovery`. The branch
`feat/codex-imperial-recovery` is pushed. Changes include four reviewed worker
fixes (scoped Imperial CSS, phone campaign prompt, touch HUD, multiplayer 3D
spectator/camera), same-tick comparison tooling, a soldier animation fix,
campaign preview access/navigation/leave confirmation, and 3D browser-test
sequencing. Checkpoints are `930da66`, `6487bd6`, `df1ba97`, `db0833f`,
`d4f26a3`, `51eca60`, `387178c`, `df2b320`, `b9418da`. No worker tip was
blindly merged; no history was rewritten. M-C4 research and the untracked
worker preview/probe files remain unintegrated.

The separately pushed `release/imperial-next-rc` branch points to the verified
recovery checkpoint `c9a4c4f`. It has not been merged into `main` or deployed.
The isolated hotfix branch points to `c4fd415`. The recovery branch may gain
documentation-only handover commits after the release checkpoint; use
`git rev-parse origin/feat/codex-imperial-recovery` for its final tip.

## What now works

- **Imperial UI:** The approved cinematic homepage artwork, genuine six-entry
  menu and shared interior header are implemented. Current screenshots of Home,
  Settings, Replays and Campaign vision were visually inspected at 1920×1080,
  1440×900, 1280×720, 390×844 and 844×390. Home closely matches the approved
  composition; no tagline or page-level horizontal overflow appeared. Settings
  and Replays use global navigation. The Vite-only Replays capture showed an
  API 502 because that capture had no Python backend; do not treat it as a
  verified integrated Replay journey. See `C:\Users\aksha\Desktop\Echelon-media\codex-recovery\ui\`.
- **Playable 3D:** Existing live renderer, picking, camera controls, terrain,
  effects and 2D fallback were retained. The presentation layer now derives
  gait from current-frame displacement, so a stationary rank preparing/firing
  cannot keep marching from smoothed prior speed. The regression test covers
  the state transition. The authoritative battle rules were not changed.
  Screenshots show the renderer but an older capture script failed to select
  an army; its movement-labelled frames are **not evidence of movement**.
- **Multiplayer:** With local unified preview, seamless rooms and WebSocket
  flags enabled, two browser contexts created/joined a private room, issued
  orders and reconnected (2/2 tests). Separate 3D browser tests verified Blue's
  server-acknowledged army movement, both players' regiment picking and camera
  reset, and a delayed read-only spectator 3D view with 2D switch (2/2; 4.0m).
  The original three-WebGL-context test ran long enough for the battle to end;
  splitting it removed that test timing failure. No hosted-internet performance
  measurement or human playtest was performed.
- **Campaign:** The existing deterministic Five Crowns prototype is reachable
  via `?campaign-dev=1` in unified preview. The Campaign page labels it as a
  prototype; production excludes the prototype route/chunk. The prototype
  uses the shared header and confirms before abandoning unsaved progress. A
  built-preview browser test opened it, advanced a turn, downloaded a versioned
  save and loaded it (1/1). Battle handoff/return has core and component tests,
  but a complete real browser tactical battle-return journey remains unverified.
  The map dominates desktop; the phone map pans horizontally without page
  overflow. Captures: `C:\Users\aksha\Desktop\Echelon-media\codex-recovery\campaign\`
  and `...\campaign-preview\`.
- **Live trained AI:** M-C1/M-C2 implementation and registry are integrated.
  The recorded 80/90 vs scripted, 43/90 scripted comparison, and 0/60 vs
  Bulwark are *prior artifact results*, not fresh Codex trials. The preview is
  correctly scoped to 4-unit Vanguard. Older heldout reports contained duplicate
  seeds, so no broad superiority claim is warranted. No new training ran.
- **Community:** Playtest, marketing, feedback and attribution material exists.
  Early Access collection is off by default; no production email collection
  was enabled. Durable storage, privacy/consent and removal support remain
  release gates. No explicit project license was added; see the existing
  licensing recommendation.

## Confidentiality hotfix

The isolated `release/v0.11.2-confidentiality-rc` branch is pushed at
`c4fd415`, based on the v0.11.1 hotfix with the `charge_failed` event leak fix
and additional regression tests. Its source change is limited to room intent
filtering; it contains no Imperial development. Initial/action/reconnect room
views, recent events, opposing command ownership and a built HTTP server probe
were verified. It passed 193 web Vitest tests, targeted room tests and production
and online builds. The production Render service still served `eb2b527` when
checked; it does **not** include this fix. The current production service is
Docker-based, tracks `main`, and has automatic deploy enabled. Staging was at
`b75ffa7` with automatic deploy off. A GitHub draft-PR request returned 403
(`Resource not accessible by integration`), so candidate CI has not run.
Do **not** merge or deploy until owner review. Exact stage/production commands,
rollback reference and flags are in
`C:\Users\aksha\Desktop\Echelon-codex-hotfix\docs\HOTFIX_CONFIDENTIALITY_RC.md`.

## Verification and evidence

| Gate | Result |
| --- | --- |
| Web Vitest | 731 passed, 1 environment-gated skip at final integrated checkpoint |
| Python pytest | 239 passed, 1 skipped, 131 subtests passed |
| Production, unified-preview, online builds | All passed; production campaign prototype excluded |
| Same-tick comparison tooling | 4 Node tests passed |
| Campaign built-preview browser | 1 passed |
| Unified multiplayer browser | 2 passed, including guest reload/reconnection |
| Opt-in online 3D browser | 2 passed after splitting player and spectator test load |
| Isolated hotfix | 193 web tests passed, builds and built HTTP probe passed |
| CI | Not run on candidate branches; GitHub connector PR creation returned 403 |
| Hosted multiplayer, Docker, full player journeys | Not run in this recovery |

Actual browser screenshots and an Imperial navigation recording are in
`C:\Users\aksha\Desktop\Echelon-media\codex-recovery\`. The recorded
`walkthrough\imperial-homepage-walkthrough.webm` is genuine local UI footage
at 1440×900. The `battle\` and `battle-fixed\` files are diagnostic only:
selection/movement/fire were not established in those captures, and the 8v8
WebM must not be labelled as verified combat footage. The two owner-approved
flagship trailers were untouched. No new footage was published. Suggested X
caption for the walkthrough: “Been rebuilding Echelon’s menus around the old
campaign art. Here’s the current game running locally; still polishing the
battles and campaign.”

No trustworthy 4v4, 8v8, 15v15 or 25v25 FPS/frame-time/memory benchmark was
collected. This laptop's software WebGL made three concurrent 3D browser views
slow and one screenshot readback stalled. Do not repeat a large parallel browser
capture or quote unmeasured performance. The default 3D soldiers still appear
small in a full 1600×900 view; visual scale and animation need a real gameplay
recording and further review.

## Release-readiness matrix

| Item | Exact checkpoint | Status / test | Dependencies and flags | Recommendation |
| --- | --- | --- | --- | --- |
| Confidentiality hotfix | `c4fd415` (isolated) | Candidate green locally; CI unavailable | Based on `eb2b527`; no new flags | Owner review, stage, then production release separately; urgent |
| Imperial homepage/shared UI | `6487bd6` plus integrated base `9e14be3` | Screenshots inspected at five sizes; web suite/build green | Standard routes | Suitable for UI staging after full journeys |
| Complete Imperial UI | `b9418da` | Shared header, Home/Settings/Replays/Campaign captures; remaining routes not all visually checked | Backend for Replays | Continue visual route sweep before claim of completeness |
| Playable 3D | `387178c`, `d4f26a3` | Soldier test green; live online 3D browser green | Browser WebGL; 2D fallback | Preview staging only; capture actual combat and benchmark |
| Tactical improvements | integrated `9e14be3` | Web/Python suites green; no new rule changes | V6 opt-in | Keep flags scoped until broader replay verification |
| WebSocket multiplayer | integrated `9e14be3` | Local two-context and 3D tests pass | `ECHELON_MULTIPLAYER_WS=1`, seamless flag; HTTP fallback | Stage/soak; preserve fallback |
| Live trained AI | integrated `9e14be3` | Registry/tests green; prior bounded experiment artifact | 4-unit Vanguard preview | Keep preview scope; diagnose Bulwark before retraining |
| Grand Campaign | `df2b320` | Save/turn browser test and core tests pass | `?campaign-dev=1`, unified preview only | Continue prototype; no public campaign release yet |
| Community infrastructure | `51eca60` plus integrated base | Capture-tool tests green; signup disabled | Durable storage/privacy before collection | Publish neither signup nor footage automatically |

## Recommended next steps

1. Review and release the isolated confidentiality hotfix through its documented
   staging process. Production remains vulnerable until a verified release;
   `main` and production were deliberately untouched tonight.
2. Stage the recovery branch's Imperial UI as an independent checkpoint after
   running the remaining player journeys against the integrated server.
3. Record a true 10–20 second 3D battle clip with a verified move, volley and
   event-driven effect; create the same-tick 2D/3D comparison using the recovered
   tooling. Inspect infantry, cavalry and artillery at normal battle scale.
4. Run a complete campaign battle-return browser journey and validate the
   resulting strategic state/save. Keep the campaign behind its preview gate.
5. Measure 4v4, 8v8, 15v15 and 25v25 on a suitable GPU, one workload at a
   time. Soak WebSocket transport on staging, including disconnect and privacy.
6. Re-run CI through a reviewer with PR permission. No CI result, production
   deployment or human playtest should be inferred from this handover.

No production setting, Render service, `main` branch, paid resource or
unrelated local process was changed. No accounts or email collection were
activated.
