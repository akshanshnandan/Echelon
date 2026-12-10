# Phase 39B unified online preview

The unified build hosts V2 single-player, army drafting, private multiplayer, and the competitive V2 Arena on one origin. The Arena page is built into `dist-unified-preview`; its match and replay requests go to the Node authority. The viewer reads verified frames and does not run combat. The production build and public main branch remain unchanged.

## Recovery

The Phase 39A integration worktree was clean at `8fcaf933`. The arena-learning and online-multiplayer worktrees were clean at their pushed commits. No Phase 39B stash, local commit, or staged edit survived the restart. The separate Phase 38C recovery commit `c62e1b8` and its selected 100k checkpoint, results, hashes, and local raw runs were intact. The selected checkpoint's published result is 70/72 held-out wins; opened held-out seeds 81001–81003 are not used for tuning here. The main `Echelon` worktree's unrelated untracked `.github` directories remain untouched.

> **Correction (2026-12-09).** 70/72 counts evaluation battles; seeds 81001 and 81003 produce identical games on fixed Crossroads, so it is 62/64 distinct games. See the [claims audit](../workstreams/c-ai-claims.md). The original text above is unchanged.

The Render staging service was still on `feat/online-multiplayer`, with live deploy `dep-dc9eq73rjlhs73810i10` of `27e0b5d`. No Phase 39B deployment had occurred.

## Local and online behavior

Build the preview with `npm run build:unified-preview --prefix web` and `npm run build:online --prefix web`. Run from the repository root with `ECHELON_UNIFIED_PREVIEW=1`, `ECHELON_START_PYTHON=1`, and `PORT=8791`, then open `http://127.0.0.1:8791/`. This build chooses the preview frontend only when the server environment variable is set. V2 single-player still requires its explicit `v2preview=1` query parameter, which the unified menu supplies. Production builds keep the v3 default.

The hosted Arena accepts built-in handcrafted generals only, with development seeds 1000–1999 and 4v4 or 8v8 generation. The 15v15 showcase and trained-candidate recording are saved replays. Match results are verified through the shared Field V5 online recording; imports are reconstructed and verified before frames are sent. Tournament standings and match history from the development benchmark are available. The last 20 generated online matches are also listed in memory and disappear on restart. No uploaded policy code or live learned-model inference is accepted.

Resource guards: one Arena run executes at a time in a separate Node worker with a 45-second timeout and a 160 MB old-generation heap limit; there are at most four expensive Arena requests per minute globally and per client, a 10-second generation cooldown, a 1 KB generation input limit, a 2 MB replay import limit, and a 60-per-minute read limit per client. Generated visual frames are thinned to every third tick plus the final frame; the authoritative command recording remains intact. Multiplayer keeps its separate 32-room and eight-active-match limits. A local match completed while `/api/health` answered in 93 ms, showing room HTTP traffic stays responsive during Arena computation. Watch CPU, memory, latency, and error logs after deployment.

Email signup stays disabled. The free service has no approved durable signup storage. Private rooms, replays, and generated-match history are process memory only; a restart loses them. Existing seat credentials support reload and reconnection while the process remains alive.

## Deploy to the existing free Render staging service

The Render connector can inspect and trigger deploys but cannot change this Git-backed service's source branch. Use the Dashboard for the branch change; do not merge into main or deploy to `echelon-browser`.

1. Open the **echelon-multiplayer-staging** web service (`srv-dc9eh6qfngtc73evds9g`) in the Render Dashboard. Record the current live deploy `dep-dc9eq73rjlhs73810i10` as the rollback target. Auto-deploy is currently off.
2. In **Settings → Build & Deploy**, select branch `feat/phase39b-unified-online-preview`. Keep Docker runtime, Dockerfile path `./Dockerfile`, Docker context `.`, root directory empty, one Free instance, and auto-deploy off. The image runs `node web/dist-online/server.js` with `ECHELON_START_PYTHON=1` and `PORT=10000` from the Dockerfile.
3. Set `ECHELON_UNIFIED_PREVIEW=1`. Keep existing `ECHELON_MAX_SESSIONS` and `ECHELON_SESSION_TTL` values. Keep `ECHELON_PLAYTEST_SIGNUP` unset or `0`; do not set `ECHELON_PLAYTEST_SIGNUP_DB`. Set the HTTP health check to `/api/health` if the Dashboard offers it; the existing service currently has no configured HTTP path.
4. After CI succeeds, manually deploy the final commit recorded in this branch's Git history. Confirm the deploy reports **live**, `/api/health` returns `ok`, `/experimental/battlefield/?arena=v2` loads, the Arena benchmark endpoint responds, and two independent browsers can join and reconnect to a room. Check errors and CPU/memory metrics during a generated match.
5. If the preview fails, use **Deploys → Rollback** to select `dep-dc9eq73rjlhs73810i10`, verify it becomes live, restore the source branch to `feat/online-multiplayer` and remove `ECHELON_UNIFIED_PREVIEW`, then recheck health and private rooms. Rollback creates a new deploy; it does not restore in-memory rooms or replays.

No additional infrastructure or durable store is required for this gated external playtest preview.

## Evidence and remaining limits

The unedited local browser capture [unified-arena.png](unified-arena.png) shows a generated, verified 4v4 match at 80 simulated seconds. The browser test covers V2 menu routing, recruitment, quick battle entry, Arena generation, standings, recent history, two-context multiplayer and guest reload, and desktop/mobile viewport bounds. Python regression, web unit, build, Docker CI, and live staging results should be recorded with the final commit before announcing the URL as ready for playtesters.

Live use of the Phase 38C 100k checkpoint remains deferred. A safe integration would need a pinned, lightweight model format and compatible 370-feature/91-action encoder, per-match policy state, bounded inference latency and memory, a new-human-opponent UI, and replay/authority verification. The current Docker image intentionally does not package PyTorch or the Phase 38C checkpoint.
