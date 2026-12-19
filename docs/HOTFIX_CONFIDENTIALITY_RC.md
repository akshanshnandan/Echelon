# Multiplayer confidentiality release candidate

Branch: `release/v0.11.2-confidentiality-rc`. Production base: `eb2b52745eace52714c6c0719227fcc4e70ce8c9`.
The candidate contains the two isolated v0.11.1 fixes (`46af226`, `68382d9`)
and the later `charge_failed` target fix (`0a992d0`, cherry-picked from
`e87e84b`), plus a test timeout correction. The code delta from the production
base is limited to `web/src/multiplayer/rooms.ts` and its regression tests.
The HTTP probe script and this release note are the only other additions.

## Production state (read-only Render check, 18 December 2026)

`echelon-browser` is live at `eb2b527` (deploy `dep-dccp9j49v7es73e72qe0`).
That commit predates the intent fixes, so production is **not fixed**. It is a
Docker service on `main`, one free-plan instance in Oregon, with automatic
deploys on commits. Its health check is `/api/health`. The current rollback
reference is the same `eb2b527` deploy and the preceding deploy was
`cb7dffc`. The staging service is live at `b75ffa7` with auto-deploy **off**.
No service setting or deployment was changed for this candidate.

## Confidentiality contract

- During a battle each seat sees the enemy's position, strength and visible
  activity, but receives no queued orders, unlaunched charge target, or target
  in an enemy `charge_prepare`/`charge_failed` event.
- The owner still sees their own orders and targets. Launched charges, hits and
  the verified result replay retain legitimate combat information.
- The HTTP `state` and `action` routes both return `Rooms.view`, which clones
  and filters the battle view. Repeated polls and a reconnect using the same
  seat token get the same filter. Opposing-army commands are rejected.
- This production-base server has HTTP polling only. WebSockets and spectator
  seats are later, flag-gated integration work and are **not** in this hotfix.

## Local validation

- `npm ci --prefix web`: passed.
- Targeted `rooms-intent`, `rooms-intent-failed`, `rooms` tests: 9 passed.
- Full web Vitest: 193 passed, 38 files.
- `npm --prefix web run build`: passed, including TypeScript.
- `npm --prefix web run build:online`: passed.
- `node web/scripts/probe-confidentiality.mjs` after online build: passed
  against the built HTTP server (action response, two polls, reconnect-style
  token reuse and command ownership).
- CI: pending branch PR checks; branch push alone does not trigger this
  workflow because the workflow push filter omits release branches.

## Release sequence for owner review

1. Confirm the candidate branch's GitHub CI and its exact commit SHA. Review
   the three-file code/test diff against `eb2b527` and this note.
2. For staging, explicitly select the candidate commit on the staging Render
   service (auto-deploy is off), deploy manually, then repeat the HTTP probe
   against staging with two separate browser seats and inspect the live JSON
   from both sides. Record the staging deploy ID and rollback config.
3. Only with explicit owner approval, merge the hotfix PR into `main`. **A
   merge to `main` automatically deploys production.** Confirm Render's new
   deploy is live at the merged SHA. Re-run two-seat polls and command
   rejection against production without logging bearer tokens.
4. If the deployed version fails, redeploy `eb2b527` from Render's deploy
   history. Preserve the incident details and do not force-push `main`.

No production merge or deployment is authorized by this document.
