# Phase 39A · Unified V2 review

This branch combines current production main (`cb7dffc`), the internet multiplayer branch (`5be2075`), competitive Arena V2 (`9e49194`), and the separately recovered Phase 38C branch (`c62e1b8`). `release/v2-consolidation` is already an ancestor of main. The Arena branch contained the older `fc23d0e` multiplayer implementation; the online branch's later room, staging, and signup changes take precedence in the six overlapping paths. The Phase 38C learning sources, results, and compact comparison checkpoints remain research artifacts. The website never runs a Python checkpoint or accepts external policy code.

## Interrupted-work recovery

The last pushed learning commit was `9f94a64`. Across 17 worktrees, the unfinished Phase 38C edits were staged in `Echelon-arena-candidates`; `Echelon-arena-learning` was clean. There were no stashes or unpushed commits. The primary `Echelon` worktree has unrelated untracked `.github/agents`, `.github/hooks`, and `.github/skills` directories; they were left untouched. The candidate worktree now holds the clean, pushed `recovery/phase38c-interrupted` branch at `c62e1b890eaff49c596c68e04843748b8b2b4412`. The ignored raw `runs/` directory, including periodic checkpoints, logs, and about 134 MB of capture frames, remains on that machine.

The frozen 10k, 100k, and 500k training stages and held-out evaluations had completed. The interruption was in report and artifact assembly, so there is **no interrupted training command to resume**. The selected 100k material-reward checkpoint won 70/72 mirrored held-out games against the four handcrafted generals; the 500k continuation regressed to 61/72. The opened 81001–81003 held-out seed pool must not be used for further tuning. Eight selected small model archives, their hashes, result tables, replay digests, and a local viewer smoke are preserved in [the Phase 38C report](phase38c/README.md). Any new training requires a fresh frozen development/final-test plan. The exact commands to reproduce existing stages, including `--resume` from the 100k checkpoint, are in [the candidate SDK](phase38c/SDK.md); they are reproduction commands, not a pending continuation.

> **Correction (2026-12-09).** 70/72 and 61/72 count evaluation battles; seeds 81001 and 81003 produce identical games on fixed Crossroads, so they are 62/64 and 53/64 distinct games. See the [claims audit](workstreams/c-ai-claims.md). The original text above is unchanged.

## Local product preview

With Python 3.14 and Node 24 installed, from the repository root:

```powershell
python -m pip install -r requirements-web.txt
npm ci --prefix web
npm run build:local-preview --prefix web
npm run build:online --prefix web
$env:ECHELON_LOCAL_PREVIEW = '1'
$env:ECHELON_START_PYTHON = '1'
$env:ECHELON_PYTHON_PORT = '8891'
$env:PORT = '8791'
node web/dist-online/server.js
```

Open `http://127.0.0.1:8791/` for the unified site, V2 single-player and private rooms on one origin. `ECHELON_LOCAL_PREVIEW=1` selects only the explicitly built preview directory and binds the room gateway to loopback. The **Play against AI** and **Build an army** entries carry the separate `v2preview=1` gate. The public production build remains on Field Command v3 by default, and its menu does not expose V2 single-player.

For local competitive AI Arena, in another terminal:

```powershell
npm ci --prefix web/experimental/battlefield
node web/experimental/battlefield/serve.mjs
```

Open `http://127.0.0.1:5184/experimental/battlefield/?arena=v2`. The local V2 homepage links there. The viewer generates a match through the shared `OnlineMatch` authority, verifies its replay, then reads snapshots. The **Watch trained candidate policy** recording is a saved replay; it does not run inference. The main site's legacy AI Arena and Research Laboratory remain available independently.

Actual browser captures from the integrated localhost build: [desktop home](phase39a/home-desktop.png), [mobile home](phase39a/home-mobile.png), [V2 recruitment](phase39a/v2-recruitment.png), [desktop private room](phase39a/multiplayer-lobby.png), [mobile private room](phase39a/multiplayer-mobile.png), and [local Arena viewer](phase39a/arena-v2.png). The desktop lobby review revealed native selectors extending beyond their grid cells; their width is now constrained and the mobile lobby has no horizontal overflow.

## Simulation and replay boundaries

- V2 single-player, multiplayer, and competitive Arena use the TypeScript Field V5 simulation with `stable-v1` movement when configured for V2. Older Field Command v1–v3 and Command v4 recordings retain their original versions and verification paths.
- Multiplayer and Arena issue commands through `OnlineMatch.submit`, including side ownership and legality checks. The server owns combat and emits a versioned `field-v5-online-v1` recording. Arena V2 wraps that battle recording in `arena-v2-match-v1` scenario metadata. See [the participant contract](phase37a/participant-contract.md), [Arena SDK](phase38b/SDK.md), and [candidate SDK](phase38c/SDK.md).
- The multiplayer browser interpolates authoritative snapshots. The Arena viewer reconstructs verified replay frames. Neither client reports combat results to the authority.
- For large local Arena matches, the viewer response carries every third visual frame plus the final frame. The full authoritative command recording and event list are unchanged and verified before the response. In the tested 15v15 Crossroads match, the JSON response fell from 29.9 MB and 1,276 frames to 10.0 MB and 426 frames; the browser smoke then loaded the generated match. Scrubbing between transmitted frames relies on visual interpolation.
- Online rooms currently offer classic maps and the neutral roster, while local V2 single-player has seeded terrain, factions, and additional modes. These features share engine rules but do not yet have one common setup UI.

## Growth and privacy

The menu distinguishes a quick AI battle, army drafting, private room playtest, Arena viewing, developer guide, research, replays, and settings. In the optimized localhost preview, V2 battle and V2 Arena links are shown. Production builds continue to route the AI battle to the stable game and Arena viewing to the existing research Arena. Room creation and match start/completion are analytics events only after the visitor opts in; events contain map, army size, and result, never room codes, seat credentials, or emails. The existing privacy panel, Global Privacy Control / Do Not Track handling, and explicit signup consent remain in place. A returning-player event uses a local timestamp only after analytics opt-in and a gap of at least 24 hours.

The playtest email form remains disabled without both `ECHELON_PLAYTEST_SIGNUP=1` and a private absolute `ECHELON_PLAYTEST_SIGNUP_DB` path. The current free Render web service has ephemeral local storage, so enabling the SQLite form there would lose signups on restart. A Render Free Postgres instance also expires after 30 days. For durable collection using the existing code, a paid web instance plus persistent disk starts at about $7/month for compute plus $0.25/GB/month for SSD storage, subject to current Render pricing. A managed paid Postgres instance starts at about $6/month but requires a SQLite-to-Postgres adapter and a privacy review. The owner should approve a storage choice and retention workflow before enabling collection. [Render free-tier limits](https://render.com/docs/free) · [Render prices](https://render.com/pricing)

## Public beta blockers

1. The competitive V2 Arena is a localhost-only viewer and match endpoint. It needs a separately reviewed hosted read-only or bounded match service before the site can expose it publicly.
2. Private rooms and downloaded replays live in one process's memory. A restart loses them. A real two-person WAN playtest, restart recovery, and an explicit capacity target are pending.
3. V2 single-player is an opt-in local preview. Public routing and setup need a reviewed beta gate while preserving the v3 default.
4. Online recruitment offers the neutral classic roster and classic maps; generated terrain, national factions, and other modes are local single-player only.
5. Email collection lacks durable hosting and remains off. The candidate model is a research checkpoint with only three opened held-out seeds; it is not a public AI opponent.

Recommended deployment path: keep main and the current staging service untouched, review this branch locally, then deploy a new isolated preview service from this branch with email signup disabled. Test two human devices, replay downloads, and server restart behavior there before proposing a gated public beta. Do not deploy the localhost Arena endpoint as-is; it is intentionally restricted to loopback and trusted local policies.

## Validation performed

- Web unit suite: 116 passed across 24 files. Final Python regression suite: 194 passed, one skipped, seven subtests passed.
- Production frontend, optimized local preview, and bundled online server builds passed. The production browser suite confirmed that `v2preview=1` does not enable V2 in a normal build.
- Gameplay browser suite: 16 passed, including local V2 formation and bayonet controls, v1/v2 exported challenge verification, v3 charge/withdrawal playback, desktop and mobile onboarding. The mobile full-battle test needed a 90-second test limit and passed in 26.6 seconds on rerun.
- Website browser suite: 26 passed, three expected skips (disabled email signup and optional ONNX live agents). It covered Classic, Expanded, Command, legacy Arena, research, analytics consent, mobile layout, and replay routes.
- Two independent Chromium contexts completed a private multiplayer match, issued both command streams, verified seat isolation and reconnect, downloaded a verified replay with digest `2d003583ec9674fcd4072717d90cbbe087ded96f50054b48e1f5a0fc4f365b33`, and returned to lobby.
- Local unified browser smoke passed V2 recruitment, private lobby, mobile navigation, and research with no page errors. Local Arena smoke verified the candidate replay and generated a 15v15 match. The Phase 38A 15v15 showcase replay verified with digest `2b08e92ba3f1de2be15f67e5ebb74f0f07d0f5f665debe6421907ea68db49bf8`.
- Production and existing multiplayer staging `/api/health` both returned `ok`. Neither service was changed. Docker CLI is installed locally, but its daemon was unavailable, so the local Docker build could not run; use the repository's Docker CI workflow for container verification before any deployment.
