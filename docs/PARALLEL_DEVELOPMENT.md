# Echelon parallel development plan (M9 onwards)

Status: **draft for owner approval**. Nothing in this document has been executed. No branches or worktrees exist yet, and nothing has been merged or deployed.

## 1. Purpose and the release-first rule

Milestones M0–M8 of the player-first redesign are finished on `feat/phase40b-directed-redesign` (worktree `C:\Users\aksha\Desktop\Echelon-phase40b`). This document splits the next milestones (M9–M15) into five parallel workstreams. It sets out who owns which files and which contracts must be frozen first, so that the streams can run side by side without breaking each other.

**Release first.**

1. The M8 release candidate (RC) goes to staging (`echelon-multiplayer-staging`) and then to real players **before** any workstream starts.
2. The owner approves one RC commit. Every workstream branches from that commit: **RC = annotated tag `v0.11.0-rc.1`** on `feat/phase40b-directed-redesign` (the M8 checkpoint commit; `git rev-parse v0.11.0-rc.1^{commit}` prints its SHA). If players force RC fixes before approval, the owner approves a later tag (`v0.11.0-rc.2`, …) instead.
3. Nothing merges to `main` and nothing deploys (production deploys from `main` through `render.yaml`) without explicit owner approval.
4. RC fixes found by players land on the RC line first and are then merged forward into `integration/next`. They are never cherry-picked around it.

**Getting the RC to players (owner checklist, before any worktree is created)**

1. Review the M8 report: [`docs/phase40b/m8/README.md`](phase40b/m8/README.md) and the M8 section of [`docs/PROGRESS.md`](PROGRESS.md).
2. Approve staging. Follow [`docs/phase39b/README.md`](phase39b/README.md): point `echelon-multiplayer-staging` at `feat/phase40b-directed-redesign` (tag `v0.11.0-rc.1`) and trigger one manual deploy. Auto-deploy stays off. Rollback: redeploy `dep-dc9eq73rjlhs73810i10` (`27e0b5d`).
3. Smoke-test staging with the same journeys as `web/e2e/m8-player-journey.spec.ts` (Quick Battle to a result, custom army, a two-browser room, Arena, Research, replays) on a desktop and a phone.
4. Invite a small first group of players (existing playtest signups) and collect feedback through the in-game battle rating and the signup contact. Rooms live in memory and the free plan's disk is ephemeral: tell players that rooms do not survive a restart.
5. Only then create the worktrees below. Production (`main`, `echelon-browser`) stays untouched until a separate approval.
## 2. Branches and worktrees

| Stream | Branch | Worktree |
| --- | --- | --- |
| Integration | `integration/next` | `C:\Users\aksha\Desktop\Echelon-integration` |
| A · 3D battlefield | `feat/ws-a-3d-battlefield` | `C:\Users\aksha\Desktop\Echelon-ws-a-3d` |
| B · Tactics and networking | `feat/ws-b-tactics-network` | `C:\Users\aksha\Desktop\Echelon-ws-b-tactics` |
| C · Live AI and Arena | `feat/ws-c-live-ai` | `C:\Users\aksha\Desktop\Echelon-ws-c-ai` |
| D · Grand Campaign | `feat/ws-d-campaign` | `C:\Users\aksha\Desktop\Echelon-ws-d-campaign` |
| E · Community and trailer | `feat/ws-e-community` | `C:\Users\aksha\Desktop\Echelon-ws-e-community` |

None of these names collide with the 21 worktrees that `git worktree list` shows today.

The owner runs these commands from the main repository (`C:\Users\aksha\Desktop\Echelon`) after approving the RC. **They have not been run.**

```powershell
$RC = "v0.11.0-rc.1"   # the approved RC tag
git fetch origin
git worktree add -b integration/next         C:\Users\aksha\Desktop\Echelon-integration    $RC
git worktree add -b feat/ws-a-3d-battlefield C:\Users\aksha\Desktop\Echelon-ws-a-3d        $RC
git worktree add -b feat/ws-b-tactics-network C:\Users\aksha\Desktop\Echelon-ws-b-tactics  $RC
git worktree add -b feat/ws-c-live-ai        C:\Users\aksha\Desktop\Echelon-ws-c-ai        $RC
git worktree add -b feat/ws-d-campaign       C:\Users\aksha\Desktop\Echelon-ws-d-campaign  $RC
git worktree add -b feat/ws-e-community      C:\Users\aksha\Desktop\Echelon-ws-e-community $RC
git push -u origin integration/next   # then once per branch, when its first commit is ready
```

Each new worktree needs its own `npm ci` in `web/` (plus `web/experimental/battlefield/` for A). Python environments can be shared.

**Branch rules**
- Workstreams merge **into** `integration/next` through pull requests. They take updates **from** `integration/next` with `git merge` (or a local rebase of commits not yet pushed). Never force-push, and never rewrite a pushed branch.
- `integration/next` is the only branch that becomes a `main` candidate, and only with owner approval.
- Long-lived streams (A, D) merge `integration/next` into their branch at least weekly.

## 3. Ownership matrix

**Owns** means the stream may change these paths freely, within the AGENTS.md rules. **Interface** means the stream may change the path only through the designated contract and in a small additive PR that the path's owner reviews. **Read-only** means the stream must not edit the path. (new) marks a path that does not exist yet.

### A · 3D battlefield
- **Owns:**
  - `web/experimental/battlefield/**`: `render.js`, `scene.js`, `motion.js`, `main.js`, `index.html`, `style.css`, `serve.mjs`, and its own `package.json` and lockfile.
  - `web/src/gameplay/soldier-model.ts`, shared by the 2D painter and the Three.js renderer.
  - The 2D painter: `web/src/gameplay/map.ts`, `soldiers.ts`, `terrain-art.ts`, `effects.ts`.
  - `web/src/battlefield3d/**` (new).
  - `web/scripts/benchmark-battlefield.mjs` and `capture-phase40b-graphics.mjs`.
  - `docs/workstreams/a-3d.md` (new).
- **Interface:**
  - `web/src/gameplay/Battle.tsx`: only the renderer mount point and the existing `window.__echelonPaintTimes` hook.
  - `web/src/multiplayer/OnlineBattle.tsx`: renderer mount only (owned by B).
  - `web/package.json`: `three` is already pinned at `0.180.0`.
- **Read-only:** `field*.ts`, `rules-v*.ts`, `terrain.ts`, `battlefield-generator.ts`, `recording.ts`, `session.ts`, `web/src/multiplayer/*` apart from the mount, and `echelon/**`.

### B · Tactics and networking
- **Owns:**
  - The TypeScript simulation: `web/src/gameplay/field.ts`, `field-v2.ts` … `field-v5.ts`, `rules-v2.ts` … `rules-v5.ts`, `formation-movement.ts`, `terrain.ts`, `battlefield-generator.ts`, `catalog.ts`, `factions.ts`, `recording.ts`, `session.ts`, `commander*.ts`.
  - Multiplayer: `web/src/multiplayer/**` (`server.ts`, `rooms.ts`, `match.ts`, `protocol.ts`, `orders.ts`, `OnlineLobby.tsx`, `OnlineBattle.tsx`), `web/vite.online.config.ts`, and `web/scripts/benchmark-multiplayer.mjs`.
  - New code: `web/src/gameplay/field-v6.ts` and `rules-v6.ts` (new, if a ruleset revision is needed), and `web/src/resolution/**` (new).
- **Interface:** `web/src/gameplay/Battle.tsx` and `Game.tsx` for new orders (shared with A), and `echelon/web_api.py` (shared).
- **Read-only:** the Python research engines `echelon/command_engine.py` (v3, frozen by its docstring), `command_engine_v4.py`, `engine.py` and `expanded.py`, unless C requests a change.

### C · Live AI and Arena
- **Owns:**
  - Python research: `echelon/command_research/**`, `echelon/field_learning/**`, `command_general*.py`, `ppo_general.py`, `command_live_arena.py`.
  - Models: `models/*.onnx`. Add files only; never replace an existing file.
  - TypeScript Arena: `web/src/arena-v2/**` and `web/src/field-arena/**`.
  - Arena tooling: `web/field-arena/*.mjs` (excluding the cinematic files, see E) and `web/experimental/battlefield/serve.mjs` Arena endpoints. Coordinate both with A.
  - Research UI: `web/src/ResearchLab.tsx` and the `*Study.tsx` views.
  - `docs/command_*`, `docs/phase38*`, and `docs/workstreams/c-ai.md` (new).
- **Interface:**
  - The `TRUSTED_MODELS` registry in `echelon/command_research/onnx_general.py` and the `/api/config` opponent lists in `web_api.py`.
  - The Dockerfile `COPY models/...` lines.
  - The Arena routes in `server.ts` (`/arena-local/*`, owned by B).
- **Read-only:** reserved final-test pools (see §7) and all simulation files owned by B.

### D · Grand Campaign
- **Owns (all new):**
  - Campaign rules and state: `web/src/campaign/**` (deterministic state, economy, diplomacy, saves) or, if the owner prefers Python, `echelon/campaign/**`.
  - UI: `web/src/campaign-ui/**` (parchment map) and `web/campaign.html`.
  - Tests and docs: `tests/test_campaign_*.py` or `web/src/campaign/*.test.ts`, `docs/campaign/**`, and `docs/workstreams/d-campaign.md`.
- **Interface:** the B resolution API (§4), `navigation.ts` and `App.tsx` for one entry route, and `vite.config.ts` for one new rollup input.
- **Read-only:** every simulation file. D never imports `Field*` directly; it goes through `resolveBattle`.

### E · Community and trailer
- **Owns:**
  - Signup: `echelon/playtest_signup.py`, the signup UI in `web/src/LaunchHome.tsx` and `App.tsx` (interface), and `web/e2e/playtest-signup.spec.ts`.
  - Analytics and telemetry: `web/src/analytics.ts`, `gameplay/telemetry.ts`, `gameplay/BattleRating.tsx`.
  - Launch media: `web/public/launch/**`, `docs/launch/**`, `docs/phase40b/promo/**`.
  - Trailer tooling: `web/scripts/render-cinematic.mjs`, `edit-cinematic.mjs`, `edit-launch-media.mjs`, `promo-cards-lib.mjs`, `make_trailer.py`, `make_advanced_trailer.py`, and `web/field-arena/*cinematic*.mjs`.
  - New: `docs/workstreams/e-community.md` and `docs/privacy/**`.
- **Interface:** the `/api/feedback` and `/api/playtest-signup` routes and the analytics config in `web_api.py`.
- **Read-only:** all simulation, AI and multiplayer code. The trailer may only capture real builds.

### Shared and contested files

| File | Why it is contested | Owner | Rule |
| --- | --- | --- | --- |
| `web/src/App.tsx` (690 lines) | Site shell. D, E and C all want routes or dialogs here | Integration owner | Small additive PRs. New surfaces live in their own module and are only mounted here |
| `web/src/navigation.ts` (`AppView` union) | New views (campaign) | Integration owner | Add union members only. Keep `navigation.test.ts` green |
| `web/src/main.tsx`, `gameplay/main.tsx`, `multiplayer/main.tsx` | Entry points | Integration owner | Touch only to mount a flag-gated surface |
| `web/src/gameplay/Battle.tsx` (766 lines) | A wants the renderer slot; B wants new orders | B | A gets one renderer-switch seam (first PR); later A work stays behind it |
| `web/src/multiplayer/OnlineBattle.tsx` | Same split as `Battle.tsx` | B | Same seam rule as `Battle.tsx` |
| `web/src/command-ui.css` and `docs/DESIGN_SYSTEM.md` | Design tokens; `designSystem.test.ts` checks each token has one definition | Design-system owner (integration owner) | New tokens go through a PR to this file only. Route stylesheets may not redefine tokens |
| `web/package.json`, `web/package-lock.json` | Dependency drift and lockfile conflicts | Integration owner | One dependency change per PR, rebased on the latest `integration/next`. Regenerate the lockfile with `npm install`, never by hand-merging. `posthog-js`, `three` and `react` versions stay pinned |
| `web/vite.config.ts` | Rollup inputs (`index`, `fieldCommand`, `multiplayer`, arena in unified preview) | Integration owner | Add inputs only |
| `echelon/web_api.py` (599 lines) | `/api/config`, feedback, signup, Command and Arena routes | Integration owner | Route groups are owned per stream (signup and feedback: E; command and arena: C). `/api/config` keys are additive |
| `web/src/multiplayer/server.ts` | Multiplayer, Arena and the Python relay share one HTTP server | B | C's Arena changes need B's review |
| `Dockerfile`, `render.yaml`, `.dockerignore` | One image builds `dist`, `dist-unified-preview` and `dist-online`, and copies specific models and docs | Integration owner | Any change needs a green Docker CI job. Do not add `runs/` or large media |
| `.github/workflows/web.yml`, `field-command.yml` | Push-branch lists and path filters | Integration owner | See §7 |
| `docs/PROGRESS.md` | Every stream reports progress | Integration owner | Streams write to `docs/workstreams/<x>.md`; the integration owner summarises them into PROGRESS.md at merge time |
| `web/e2e/unified-preview.spec.ts`, `web/src/gameplay/browser/field-command.spec.ts` | Cross-feature browser suites | B (gameplay flows) | Add tests in new spec files where possible |

## 4. Shared contracts to freeze or define first

| Contract | Exists today | Owner | Versioning rule | Consumers |
| --- | --- | --- | --- | --- |
| **Battle state and event stream** | `Frame`, `Event`, `Setup`, `Action`, `Unit` in `web/src/gameplay/field.ts`; `sample()` and `snapshot()` in `recording.ts` | B | Add fields only, and only as optional fields. A field removal or meaning change needs a new ruleset | A (both renderers), `battle-hud.ts`, replays, D (results) |
| **Ruleset versions** | `field-command-v1` (`field.ts`), `-v2`, `-v3`, `field-command-v4-experimental`, `field-command-v5-experimental` (`rules-v*.ts`); Python Command v3 (frozen) and v4 | B (TS), C (Python) | A rule change creates a new version (`v6`). Existing versions are frozen and their replays must re-verify unchanged | Everyone |
| **Single-player recording** | `Recording` in `gameplay/recording.ts` (version, setup, actions, frames, events), re-verified by simulation | B | Version string per ruleset. Loaders keep accepting every old version | Replays, E (capture), A |
| **Online recording and digest** | `MatchRecording` `field-v5-online-v1` in `multiplayer/protocol.ts`; SHA-256 over body plus events in `match.ts`; `verifyOnline`; at most 4000 commands; sizes 4, 8 and 15 only | B | New wire version (`field-v6-online-v1`); never change the v1 digest input | Server, `/arena-local/verify`, D |
| **Arena recording** | `arena-v2-match-v1` (`arena-v2/runner.ts`), digest-checked on reproduction | C | Same rule as the online recording | Arena UI, E (trailer captures) |
| **Multiplayer HTTP protocol** | `POST /api/multiplayer/create\|join`, `GET\|POST /api/multiplayer/{code}/state\|action\|replay`, bearer seat token, 4 KB bodies, per-IP rate windows, 30 min room TTL, in-memory `Rooms` | B | Document the protocol in `docs/multiplayer/PROTOCOL.md` (new) before changing transport. A WebSocket transport is added beside polling and must not replace it until the evidence gate passes | Multiplayer client, D/M14 later |
| **Command validation** | `legalArmyV3` (budget `size × 115` online), `OnlineMatch.submit`, `field-arena/protocol.ts` `decodeChoice` / `legalActions` | B (C for the Arena protocol) | Validators are versioned with their ruleset | Multiplayer, C, D |
| **Headless battle resolution** | **Does not exist.** Closest pieces: `verifyOnline` and the Arena worker (`runArena` in `server.ts`) | B provides, D consumes | `resolveBattle(encounter) -> { result, recording, digest, rulesetVersion }`, deterministic for a given encounter, server-side only. Each encounter carries `rulesetVersion` | D, M12 verification, M14 |
| **General / decision interface** | TS: `arena-v2/general.ts`, `field-arena/agents.ts`, `commander-v5.ts`. Python: `CommandGeneral*`, `OnnxGeneral.decide(battle)` | C | Observation and action encodings are versioned (`field-observation-v1`, `field-action-v1`); AGENTS.md keeps the old encodings intact | B (AI opponents), D (strategic AI later) |
| **ONNX trusted registry** | `TRUSTED_MODELS` (code → id, path, SHA-256) in `onnx_general.py`; `docs/command_model_registry_v1..v3.json`; Dockerfile copies three `.onnx` files | C | Add entries only. Hash-pinned. No model loads without a registry entry | `web_api.py`, Docker CI check |
| **Campaign save schema** | **Does not exist** | D | `campaign-save-v1` JSON with schema version, seed and event log. The state must be reproducible from seed plus event log | D UI, M14 persistence |
| **Feature flags and routes** | Env flags: `ECHELON_UNIFIED_PREVIEW`, `ECHELON_ENABLE_COMMAND_ONNX`, `ECHELON_PLAYTEST_SIGNUP` (+ `_DB`), `ECHELON_START_PYTHON`. Vite modes: `unified-preview`, `local-preview`. Query flags: `?v2preview=1`, `?view=…`, `?arena=v2` | Integration owner | Every new surface ships behind a flag that is off by default, listed in `docs/phase40b/ROUTES.md` | All |
| **Design tokens** | `web/src/command-ui.css`, documented in `docs/DESIGN_SYSTEM.md`, enforced by `designSystem.test.ts` | Design-system owner | New tokens go only into `command-ui.css` | A, D, E UIs |
| **Telemetry and feedback** | `analytics.ts`: consent-gated PostHog, fixed `EventName` union, allow-listed properties, `$geoip_disable`. `/api/feedback`: fixed vocabulary, no identifiers or free text. Signup: opt-in, consent version `v2-playtest-2026-12`, 90-day retention, SQLite outside the repo, off unless configured | E | New events need an entry in `docs/privacy/` (new) and an allow-list update. No free text, no personal data without a privacy plan | All UIs |

**Freeze order:** battle state and events, ruleset versions, online recording, multiplayer protocol (B, week 1) → `resolveBattle` signature (B with D, before D writes battle code) → decision interface and registry (C) → campaign save schema (D) → telemetry schema (E, before signup changes).

## 5. Dependencies and integration order

```mermaid
flowchart LR
  RC["M8 RC (approved SHA)"] --> STG["Staging + real players"]
  STG --> INT["integration/next"]
  INT --> E["E: signup, feedback, trailer"]
  INT --> B["B: ruleset v6, protocol, transport"]
  B --> RES["B: resolveBattle API"]
  B --> A["A: 3D renderer behind flag"]
  B --> C["C: live AI on stable interface"]
  RES --> D["D: Grand Campaign"]
  C --> D2["M13: strategic AI"]
  D --> D2
  D2 --> M14["M14: persistent multiplayer + delegation"]
  A --> M15["M15: integration and release"]
  E --> M15
  M14 --> M15
```

**Integration order and why**
1. **RC to staging.** Player feedback decides priorities before any parallel code lands.
2. **E (signup, feedback, privacy plan).** Lowest coupling, touches no simulation, and starts community growth early. The trailer lands later, once A and D have real footage.
3. **B contracts (protocol document, state and event freeze, then ruleset v6 and transport).** Every other stream reads B's types.
4. **A renderer behind a flag.** Presentation only. It can land at any time after the B state freeze, with the 2D painter as the default.
5. **C live AI.** Needs B's stable decision cadence and validators, plus latency measurements on the hosted server.
6. **D campaign.** Last. Depends on B's `resolveBattle` and, for M13, on C's agents.

### Merge gates (every PR into `integration/next`)

| Gate | A | B | C | D | E |
| --- | --- | --- | --- | --- | --- |
| `npm test` (Vitest) and `tsc` (`npm run build`) | ✔ | ✔ | ✔ | ✔ | ✔ |
| `build:unified-preview` and `build:online` | ✔ | ✔ | ✔ | ✔ | ✔ |
| pytest suites from `web.yml` (backend, research, inference) | if `echelon/` changed | ✔ | ✔ | if Python | if `web_api` changed |
| Production e2e plus legacy `playwright.field.config.ts` | ✔ | ✔ | — | ✔ | ✔ |
| **No digest change** for existing recordings: sample replays, `docs/phase38*/showcase.json`, online v1 fixtures | ✔ | ✔ | ✔ | ✔ | ✔ |
| `benchmark-battlefield.mjs`: 2D paint p95 ≤ 3 ms at 25v25 (M6 baseline 2.5 ms); 3D report for 4v4 to 25v25 | ✔ | if the painter changed | — | — | — |
| `benchmark-multiplayer.mjs` plus a two-browser e2e | — | ✔ | — | — | — |
| ONNX: hash check, `torch` and `gymnasium` not imported at inference, latency and validity report | — | — | ✔ | — | — |
| Docker CI job (container health, ONNX image, preview Arena) | ✔ | ✔ | ✔ | ✔ | ✔ |
| Visual review (before/after captures in `docs/workstreams/`) | ✔ | UI changes | UI changes | ✔ | ✔ |
| Privacy review (§8 and `docs/privacy/`) | — | — | — | — | ✔ |

## 6. Workstream briefs

### A · Fully 3D soldiers, terrain and battlefield
- **Goal:** a playable 3D battlefield for single-player and multiplayer. It reads authoritative `Frame` and `Event` data only. The 2D canvas painter (`map.ts` with `soldiers.ts`) stays as the tactical and low-end fallback.
- **Starting point:** `web/experimental/battlefield/` already has `webglRenderer` and `spriteRenderer` in `render.js`, and imports `soldier-model.ts` and the 2D `paint` function.
- **First deliverable:** the renderer-switch seam in `Battle.tsx` (2D by default, 3D behind `?renderer=3d`), with the 3D view showing a real Quick Battle without input. Benchmarks for both.
- **Out of scope:** any rule, pathing, line-of-sight or terrain-effect change. A can ask B for these.
- **Acceptance criteria:**
  - Identical replay digests with either renderer.
  - Click-to-command parity with 2D, including touch.
  - No 2D regression in the benchmark.
  - The 3D frame budget is documented per army size.
  - Automatic fallback to 2D when WebGL is unavailable.
- **Risks:** bundle size (Three.js is already a dependency), mobile GPUs, terrain shown in 3D that implies effects the rules don't apply (keep the `terrain-art.ts` "inside authoritative ellipse" rule), and conflicts in `Battle.tsx`.

### B · Tactical gameplay and multiplayer networking (M9)
- **Goal:** deeper tactics through a **new** ruleset revision, plus a reliable, authoritative multiplayer service.
- **First deliverable:**
  - `docs/multiplayer/PROTOCOL.md`.
  - Reconnection and seat-resume tests for the current polling client (every 200 ms in battle, 600 ms elsewhere).
  - Measured latency and bandwidth for polling, from `benchmark-multiplayer.mjs`.
- **Then:**
  - A WebSocket prototype behind a flag, adopted only if measurements show a gain on Render's free plan.
  - Room cleanup audit (30 min TTL, `maxMatches`).
  - The `resolveBattle` module for D.
- **Out of scope:** changing v1–v5 behaviour, renderer art, AI policies.
- **Acceptance criteria:**
  - Every existing recording re-verifies.
  - The new ruleset has its own version string and tests.
  - Server-authoritative results only.
  - Documented rule changes and their effect on prior comparisons (AGENTS.md).
- **Risks:**
  - Rooms live in process memory, so a restart or a free-plan spin-down drops matches.
  - One Node process serves multiplayer, the Arena workers and the Python relay.
  - The production multiplayer ruleset is still named `field-command-v5-experimental`.

### C · Live trained AI and competitive Arena (M10)
- **Goal:** trained opponents playable live, with measured decision latency and action validity, and better learning, all under the AGENTS.md evaluation rules.
- **First deliverable:** a latency and validity report for the existing trusted ONNX models (`ppo_b_seed1`, `ppo_fixed_seed1_50k`, `ppo_mixed_seed1_50k`) on the hosted image, plus a plan for live inference on the player-facing FieldV5 path.
- **Out of scope:** simulation changes (ask B), renderer work, and committing `runs/` (git-ignored) or large checkpoints without a distribution plan.
- **Acceptance criteria:**
  - Models are hash-pinned in the registry, and new checkpoints are added rather than replacing old ones.
  - Reserved pools are untouched: `field-arena/scenarios.ts` reserved `[1_000_000, 1_999_999]` (sealed by the runner), and `scenario_plan.py` `reserved-final-v1` (seed start 200 000). See `docs/command_final_freeze_v1.json`.
  - Model choices are frozen before any new final-test pool is opened.
  - No `torch` or `gymnasium` import at inference.
- **Risks:** player-facing battles run the TypeScript FieldV5 engine, while the trained ONNX models target the Python Command v4 simulator, so there is an engine mismatch. The free-plan CPU budget is also tight.

### D · Grand Campaign (M11–M13)
- **Goal:** a deterministic single-player campaign: 4–6 countries, 20–30 provinces, cities, forts, roads, rivers, treasury, food, manpower, upkeep, supply, war, peace, alliances and trade, saves, event logs, and a parchment map that dominates the screen. Campaign battles resolve through B's API, and results are verified on the server (M12).
- **First deliverable:** a headless campaign core that needs no UI. It has a seeded map of about 20 provinces, an economy tick, a save/load round trip, and determinism tests (same seed and orders give the same state hash). Battles are stubbed with a clearly marked placeholder until `resolveBattle` lands.
- **Out of scope:** multiplayer persistence and delegation (M14), changes to tactical rules, and 3D.
- **Acceptance criteria:**
  - Deterministic replay of a campaign from seed plus event log.
  - The campaign never trusts a client-reported battle outcome.
  - The map UI uses design tokens only.
- **Risks:**
  - The engine choice (TypeScript, which matches the player game and the multiplayer server, or Python) must be decided first.
  - There is no persistent storage today; Render's free plan is ephemeral.
  - Scope creep.

### E · Early Access, community, feedback and trailer
- **Goal:** an Early Access signup that respects privacy, a feedback loop with players, and an honest cinematic vision trailer.
- **Starting point:** signup already exists, feature-gated and opt-in, with removal tokens (`playtest_signup.py`, `e2e/playtest-signup.spec.ts`). It is off unless `ECHELON_PLAYTEST_SIGNUP=1` and a database path outside the repo are set. Analytics is consent-gated PostHog.
- **First deliverable:**
  - A privacy plan (`docs/privacy/EARLY_ACCESS.md`, new) that names the data controller, the storage host (persistent, not the ephemeral free plan), retention and deletion.
  - A non-personal feedback form on the existing `/api/feedback` vocabulary.
  - A trailer script and shot list labelled shot by shot (§8).
- **Out of scope:** collecting email in production before the privacy plan is approved, and any gameplay code.
- **Acceptance criteria:** the signup e2e passes, the analytics allow-list is unchanged or reviewed, and the trailer passes §8.
- **Risks:** an ephemeral disk on Render loses signups; future features could be presented as real; large media files bloat the repository.

## 7. Coordination rules

**AGENTS.md recap.**
- Read the architecture and documents before changing code.
- Keep the deterministic engine unless the owner asks for a rule change, and document any rule change and its effect on prior comparisons.
- Keep the research environment, encodings, sparse reward and checkpoint compatibility intact.
- Never use reserved final-test scenarios for training, tuning or checkpoint selection, and freeze model choices before opening a new pool.
- Keep simulation, commanders, training, evaluation, recording and visualisation in separate modules. Viewers read recordings and never run combat.
- Add meaningful tests and run them before committing. Run the full suite at the end of each phase.
- Do not commit when tests fail. Never force-push, expose secrets, remove other people's remote work, or commit large training runs.
- Report push blocks exactly.
- Every summary states the branch, SHA, push status, tests run and files changed.

**Progress reporting.**
- Each stream keeps `docs/workstreams/<a-3d|b-tactics|c-ai|d-campaign|e-community>.md` (new) with its status, decisions, tests run and open questions.
- Streams do not edit `docs/PROGRESS.md`. The integration owner adds one row per merged milestone.
- Rule changes are additionally logged in `docs/workstreams/b-tactics.md` under "Ruleset changes".

**Weekly sync (written).** Each stream posts which contracts it consumes, any proposed contract change, and which contested files it plans to touch next week.

**CI suggestions** (the integration owner edits the workflows):
- Add `integration/next` and the five `feat/ws-*` branches to the `push.branches` lists in `web.yml` and `field-command.yml`. Today, new branches only get CI through pull requests.
- Narrow jobs with path filters:
  - Docs-only changes (`docs/**`) skip the build.
  - `echelon/command_research/**` and `models/**` run the research and inference jobs.
  - `web/experimental/battlefield/**` runs the frontend job plus the preview-Arena Docker check.
  - `web/src/multiplayer/**` runs the two-browser e2e.
- Keep the Docker job mandatory for any change to `Dockerfile`, `web/package*.json`, `echelon/web_api.py` or `web/src/multiplayer/server.ts`.

**Large files.** Commit no new binary media above 10 MB without an agreed plan (release assets or Git LFS). Existing videos under `docs/phase40b/promo/` and `web/public/launch/` show how quickly the repository grows.

## 8. Trailer honesty checklist (E)

- [ ] Every shot is tagged in the shot list as **Gameplay (real build, commit SHA)**, **Recorded replay (digest)**, or **Concept / Future vision**.
- [ ] Every shot of an unimplemented feature carries an on-screen **"Concept"** or **"Future vision"** label for its full duration, readable on a phone (no smaller than the M1 v2 caption sizes). This covers the persistent wars, human commanders, delegated AI generals, the campaign map, and 3D soldiers until they ship.
- [ ] Real gameplay is labelled **"Gameplay footage"** or **"Recorded battle replay"**, and replay digests are re-verified before rendering (as the M1 promo scripts do).
- [ ] No invented numbers: no player counts, frame rates, army sizes or AI win rates beyond verified sources (for example the Phase 38C 0/64 → 70/72 → 61/72 record and its caveats; quote distinct games with it: 0/56, 62/64, 53/64, per [the claims audit](workstreams/c-ai-claims.md)).
- [ ] No implied release dates or platforms that the owner has not approved.
- [ ] AI shown on screen is described accurately: programmed general, trained policy, or recorded playback (not live inference) as applicable.
- [ ] Audio, fonts and art are original or properly licensed (OFL fonts are in `web/public/fonts/`).
- [ ] Provenance for every clip is recorded in `docs/phase40b/promo/README.md` or `docs/launch/`.
- [ ] Captions are provided (a `.vtt` like `web/public/launch/echelon-trailer.vtt`) and include the concept labels.
- [ ] The owner signs off before anything is posted.
