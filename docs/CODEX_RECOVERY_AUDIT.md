# Codex recovery audit — 18 December 2026

## Starting point

The primary development base is the clean `Echelon-integration` worktree at
`9e14be3` (`integration/next`), 52 commits ahead of `origin/integration/next`
(`43609ae`). The older `Desktop/Echelon` checkout is on another branch and has
untracked `.github` files; it was not used for development. This recovery uses
the new `Echelon-codex-recovery` worktree and `feat/codex-imperial-recovery`.
`origin/main` is `eb2b527`. Git author is configured as Akshansh Nandan.

`git fetch origin --prune` completed. No named worker branch has unpushed
commits. All named worktrees remain intact. The untracked files below remain
in their original worktrees and are excluded from this branch.

| Workstream | Local / remote tip | Uncommitted work | Implemented and integrated at starting head | Verification and limitations | Remaining work |
| --- | --- | --- | --- | --- | --- |
| Integration | `9e14be3` / `43609ae` | None | M-C2, Imperial UI, M-A3/A4, M-B3/B4 and M-D3–D6 are merged; current head is ahead by 52 | Earlier verifier results in `OPERATION_IMPERIAL.md`; fresh recovery gate pending | Push recovered baseline, run integrated journey and build gates |
| A — 3D | `510f5a2` / same | `web/scripts/record-3d-hud.mjs` | Playable 3D and fallback, camera, picking, soldiers, terrain, effects and HUD through M-A4 | Earlier M-A3 accepted; contended 25v25 performance is inconclusive | Review unmerged M-A5 spectator/camera and `4b135be` touch polish; verify animation visually |
| B — tactics/network | `f1baea0` / same | None | V6 opt-in, WS opt-in with polling fallback, seamless rooms and matchmaking flags off, M-B4 merged | M-B3 accepted; hosted clock re-soak and proxy hop check outstanding | Two-browser and confidentiality checks; staged rollout only with owner approval |
| C — live AI | `0dcf29f` / same | None | M-C1 live trained general and M-C2 Arena preview integrated | Prior 80/90 result is bounded to a specific 4v4 evaluation; Bulwark gap and sizes 8/15 remain | Verify packaged inference; M-C4 plan is branch-only; no fresh training yet |
| D — campaign | `f8794fc` / same | None | Deterministic campaign, map, governors, save, battle prompt/handoff through M-D6 integrated | Prior campaign tests and verifier reviews; development route only | Include phone prompt fix; exercise full battle-return loop; no persistent server world |
| E — community | `b6452cb` / same | None | Playtest materials and provenance present; trailers retained outside this worktree | Signup durability and consent must be checked before activation | Recover same-tick 2D/3D capture tools; confirm collection remains disabled |
| F — Imperial UI | `5bb3abe` / same | Untracked preview HTML/JSON/TSX and probe scripts | Homepage, shared navigation, route styling, HUD kit and follow-ups integrated | Earlier five-viewport capture process documented; fresh screenshots pending | Include final scoped CSS fix and compare actual captures with references |
| Phase 40b | `b75ffa7` / same | Untracked `docs/design-references/` | Pre-Imperial playable release baseline; included in main | M8 journeys previously passed; its local original reference images are preserved | No merge needed |
| Confidentiality hotfix | `68382d9` / same | None | Isolated two-commit branch from `eb2b527`; equivalent filtering exists in integration | Branch changes only `rooms.ts` and its intent tests; production deploy unconfirmed | Run isolated tests and record release instructions; do not merge/deploy main |

## Recovery decisions

- Preserve the three sets of untracked source/reference material in place. The
  F preview/probe files and A script are not verified product code; do not add
  them automatically.
- Review the small branch-only commits individually. No blanket merge: worker
  branches have diverged from integration and a tip merge would risk dropping
  later integrated work.
- Approved committed references are in `docs/design-references`. The phase40b
  folder contains local original mockups, but no dedicated campaign or Battle HUD
  original was found in the prior reference inventory.
- Production answered HTTP 200 on 18 December. A read-only Render deploy query
  confirmed `echelon-browser` is live at `eb2b527`, so it does **not** contain
  the confidentiality fix. The isolated hotfix candidate is
  `release/v0.11.2-confidentiality-rc` (see its release note); neither service
  was changed. A draft PR attempt returned GitHub API 403, "Resource not
  accessible by integration", so CI has not run on that candidate.

## Recovery checkpoints

- `930da66`: pushed recovery inventory and clean baseline. Targeted tests 35/35,
  production build and type check passed.
- `d4f26a3`: pushed four small verified worker fixes (scoped CSS, campaign
  phone prompt, touch HUD polish, M-A5 online/spectator 3D camera). Full Vitest
  729 passed, 1 skipped; unified-preview build passed. No blanket branch merge.
- `51eca60`: recovered same-tick 2D/3D capture tooling; its four Node tests pass.
- An additional presentation fix was verified: the 3D soldier's pose and
  gait now follow displacement in the current frame so smoothed prior speed
  cannot keep a stopped firing rank marching. Its targeted test passed (19/19)
  and the production build passed; the full web suite passed (730/730, one
  environment-gated skip).
- Five viewport screenshots of Home, Settings, Replays and the Campaign vision
  page were captured under `Echelon-media/codex-recovery/ui`. No horizontal
  overflow was reported. The Home art and menu closely follow the approved
  composition. The Replays Vite-only capture showed an expected API 502 because
  the Python backend was not running; it needs a unified-server check.
- The existing live 3D capture script produced deployment and selection images
  but its click/drag sequence did not select an army, so the movement claim in
  its filenames is unverified. A second attempt hit a WebGL `ReadPixels` stall.
  No valid firing animation clip has been produced yet; do not publish either
  attempt as gameplay evidence.
- The existing Five Crowns campaign prototype is now reachable by an explicit
  link in the unified-preview Campaign page and `?campaign-dev=1`; the
  production build excludes its route and chunk. It has the shared navigation
  and confirms before leaving unsaved progress. A built-preview browser test
  advanced a turn, downloaded a versioned save and loaded it again (1/1).
  Campaign battle handoff and return are covered by component/core tests; a
  full human browser playthrough of that path remains open. Five-viewport map
  captures and two built-preview captures are under `Echelon-media/codex-recovery`.
  Full Vitest after this checkpoint: 731 passed, 1 skipped.

## Final recovery verification

- The isolated confidentiality candidate is pushed at `c4fd415` on
  `release/v0.11.2-confidentiality-rc`. It passed 193 web Vitest tests, its
  targeted room tests, both production and online builds, and an HTTP probe of
  the built server. Production remains at `eb2b527`; release is pending owner
  approval and CI could not be triggered through the available GitHub connector.
- Recovery's final complete web suite passed 731 tests (one environment-gated
  skip), Python passed 239 tests (one skip) and 131 subtests, production,
  unified-preview and online builds passed, and the same-tick capture tooling
  passed four Node tests. Two-context browser room creation, joining, ordering
  and reconnection passed. Opt-in 3D browser tests were split to avoid a third
  software WebGL context delaying the battle: both player picking/ordering and
  delayed read-only spectator 3D passed (2/2). The first combined attempts timed
  out after matches ended on this host; no product defect was inferred.
- A genuine local Imperial navigation walkthrough was captured at
  `Echelon-media/codex-recovery/walkthrough/imperial-homepage-walkthrough.webm`.
  The attempted 3D battle capture still does not show verified movement or fire;
  its files remain diagnostic only. No performance claim or battle clip is made.
- The recovery branch remains isolated from main and production. The campaign
  prototype is opt-in for unified preview, and multiplayer/AI experimental
  flags remain off in the production build.

## Resume point

Read `docs/CODEX_OVERNIGHT_HANDOVER.md` and continue from its release matrix.
The next highest-value checks are a complete campaign tactical battle-return
browser journey, actual frame-time measurements on a suitable GPU, and a valid
event-driven 3D combat recording. Do not deploy either branch without the
owner's approval.
