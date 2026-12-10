# Echelon player-first rebuild · progress log

Living status document for the player-first rebuild and grand strategy initiative. Update it at every milestone checkpoint.

- **Worktree:** `C:\Users\aksha\Desktop\Echelon-phase40b`
- **Branch:** `feat/phase40b-directed-redesign` (based on `main` `cb7dffc`; not merged or deployed)
- **Production / staging:** untouched. Production deploys from `main` (`render.yaml`); staging service `echelon-multiplayer-staging` is not changed by this branch.

## Milestones

| # | Milestone | Status | Commit |
| --- | --- | --- | --- |
| M0 | Recover AI Overview WIP, stabilise tests, enable CI | Done | `ff74986` |
| M1 | Promotional video review and two extra short videos | Done | `63470f5` |
| M2 | Reference analysis, design system consolidation, navigation, homepage | Done | `c88bdd7` |
| M3 | Simple Mode and Commander Mode | Done | `03363d2` |
| M4 | Recruitment and deployment | Done | `b869de7` |
| M5 | Battle HUD and after-action report | Done | `54c89de` |
| M6 | Battlefield graphics, soldiers, benchmark | Done | `71aa55e` |
| M7 | Multiplayer war council, Arena, AI Overview, Research Lab, remaining routes | Done | `80a4717` |
| M8 | Player-first usability review, release candidate `v0.11.0-rc.1` | Done | tag `v0.11.0-rc.1` (see Git log) |
| M9–M15 | Multiplayer reliability, tactical depth, live AI, campaign, release | Awaiting owner approval (see [PARALLEL_DEVELOPMENT.md](PARALLEL_DEVELOPMENT.md)) | |

## M0 · AI Overview recovery and test stability

**Done**
- Preserved and finished the uncommitted AI Overview work found in the worktree. Learn and **AI Research** now open the overview, and `?view=lab&tab=overview` links to it directly.
- The dossier introduces all four programmed Arena generals (Balanced, Aggressive, Defensive, Maneuver). Each description is taken from the actual rules in `web/src/arena-v2/general.ts`. It also covers the trained candidate PPO policy.
- Verified figures from the [Phase 38C report](phase38c/README.md): the pilot won 0/64 (0/56 distinct games), the 100k candidate 70/72 evaluation battles (62/64 distinct games; seeds 81001 and 81003 produce identical games on fixed Crossroads), the 500k continuation 61/72 (53/64 distinct). Distinct-game counts come from the [Workstream C claims audit](workstreams/c-ai-claims.md); future evaluations dedupe by replay digest. The dossier states that the action menu, observations, reward and budget all changed, so more training time alone does not explain the gain. It lists the limits of the held-out grid, notes that recorded playback is not live inference, and separates this study from the Command v4 simulator study.
- The "Experiments" tab is renamed **Research Lab**.
- New unit test file `web/src/ResearchLab.test.tsx` (3 tests).
- **Intermittent web test failures, root cause:** CPU contention pushes several deterministic full-simulation tests past Vitest's default 5 s timeout. They take 1.3–2.3 s uncontended. The failures were `TestTimeoutError`s with no assertion failures. Five tests now have explicit 30 s timeouts, following the repository's existing convention. Two Vitest runs in parallel both passed 118/118 after the change.
- **Stale browser tests:** the 40B home removed "Play against AI", "Build an army" and "Watch AI generals compete". Six production e2e tests were failing on this branch before the AI Overview work: `landing` ×2, `field-integration` ×1, `research` ×3. They are updated to the four-action menu and the new lab tabs. `unified-preview.spec.ts` is updated the same way.
- CI: `web.yml` and `field-command.yml` now run on pushes to `feat/phase40b-directed-redesign`. Before this change no CI had run on 40 or 40B pushes.

**Known limitations**
- `phase40.spec.ts` and `unified-preview.spec.ts` run only against the unified preview server (`ECHELON_UNIFIED_PREVIEW_TEST=1`).
- Running the full production e2e suite rewrites a few tracked screenshots in `docs/`. Restore them before committing unless a screenshot refresh is intended.

## M1 · Marketing checkpoint

Full provenance, timelines and captions: [phase40b/promo/README.md](phase40b/promo/README.md). Nothing has been posted.

| Video | Length | Source | Status |
| --- | --- | --- | --- |
| `echelon-learning-x-v2.mp4` | 25.0 s | Phase 38C material replay, candidate PPO vs Balanced, seed 81001 | Recommended post |
| `echelon-aggressive-vs-defensive.mp4` | 21.6 s | Phase 38A showcase, Aggressive vs Defensive, 15v15, seed 1001 | Ready |
| `echelon-redesign-before-after.mp4` | 15.4 s | Committed Phase 40 and 40B screenshots | Ready, but weak until the battle screen changes |

- All three are 1920 × 1080, 30 FPS, H.264 High (yuv420p, BT.709), AAC LC 48 kHz, faststart, and use original procedural audio.
- v1 used 36–62 px captions, which are unreadable on phones, and omitted the 500k result and the changed-setup caveat. v2 fixes both.
- The gameplay is recorded replay playback from digest-verified recordings; every card says so. The scripts re-verify the replay digest before rendering.
- Shared tooling: `web/scripts/promo-cards-lib.mjs` (Playwright-rendered Cormorant cards, procedural score, X encode settings). `capture-gameplay.mjs` gained `--clip` and `--frames-only` for choosing a window and camera from the verified showcase.

**Known limitations**
- The stock `capture-gameplay.mjs --v2` path (without `--clip`) still waits for old status text and times out. The `--clip` path is unaffected.
- The aggressive capture ends at tick 475; the final result at tick 1137 is stated from the recording, not shown on screen.

## M2 · Reference analysis

- [phase40b/REFERENCE_ANALYSIS.md](phase40b/REFERENCE_ANALYSIS.md) compares Shogun 2, Napoleon, Rome II and Empire battle and recruitment patterns with NN/g guidance, and lists ten principles Echelon adopts. It relied on manuals and text summaries rather than first-hand screenshot study.

## M2 · Design system and navigation

The design system is documented in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). Screenshots are in [phase40b/design-system/](phase40b/design-system/); regenerate them with `node web/scripts/capture-phase40b-design-system.mjs`.

**Done**
- **Two typefaces, self-hosted:** Cormorant Garamond for display and Source Sans 3 for body text. Both are OFL-licensed `woff2` files in `web/public/fonts/`. Google Fonts is no longer loaded. Every route, canvas label and the Arena now use `var(--font-display)` / `var(--font-body)`.
- **One foundation:** `web/src/command-ui.css` holds the tokens (owner palette), the parchment button and its primary, secondary, selected, disabled, focus, hover and pressed states, brass icon buttons, notices, tabs and dialogs. `headquarters.css` alone owns the site header and `.war-dialog`. A second navy `:root` theme in `headquarters.css` was removed.
- **Less CSS:** 170 unused rules removed (`style.css` 1156 → 865 lines; `phase12.css`, `field.css` and `player.css` also smaller). Broad control defaults in `player.css` now use `:where()` so they no longer override route styles. Multiplayer `online.css` was merged from two contradictory blocks into one wood-toned file, and its main actions use the parchment button. The replay archive toolbar uses parchment buttons, and its duplicated rules were merged.
- **Navigation:** every page has the same header: an **ECHELON** wordmark that returns home, then Play, Multiplayer, AI Arena, Replays and Research (formerly "Learn"). The active page is marked. The Build and GitHub header links are gone; Source code moved to the footer and the About dialog, and GitHub is also linked from the home secondary row.
- **Browser history:** the site shell writes `?view=…` into the URL (`web/src/navigation.ts`), so Back and Forward move between Echelon screens and links can be shared.
- **Leaving a battle:** an unfinished battle asks for confirmation before the tab closes or reloads (`gameplay/leaveGuard.ts`). This adds to the existing in-game "Leave the battlefield?" dialog.
- **Homepage:** four primary parchment actions (Quick Battle largest). The secondary row is trimmed to Field Manual, Replays, AI Research, Watch Trailer, Settings, About and GitHub.
- **Tests:** new `navigation.test.ts` (3) and `leaveGuard.test.ts` (2). `designSystem.test.ts` now also checks that each token is defined once and that the header and dialog have a single owner. Three e2e specs were updated for the new header.

**Verification**
- Vitest: 133/133 passed. `tsc`: clean. Production build: passed.
- Production e2e: 24 passed, 13 skipped (unified-only or opt-in), 2 failed on the first run. Both failures were stale selectors ("Learn"; the wordmark is now a link); both now pass.
- Unified preview e2e (`phase40`, `unified-preview`): 10/10 passed.

**Known limitations**
- The battle HUD (coach notice, command buttons), the replay playback controls and the multiplayer lobby and battle layouts still use their older styles. They are scheduled for M5 and M7.
- The recruitment map cards still use oval terrain (M4/M6).

## M3 · Simple Mode and Commander Mode

Screenshots are in [phase40b/interface-modes/](phase40b/interface-modes/); regenerate them with `node web/scripts/capture-phase40b-interface-modes.mjs` against a Vite dev server.

**Done**
- **One preference:** `web/src/interfaceMode.ts` stores `simple` or `commander` under `echelon-interface-mode` in localStorage. New players get Simple Mode. Unknown values fall back to Simple. Every open view updates at once, including views in other tabs.
- **Where to switch:** a Simple / Commander choice in the home **Settings** dialog, a **Commander Mode** toggle in the battle **Menu**, and the same toggle in the recruitment header.
- **Battle, Simple Mode:** the deck shows Select all, Move, Attack, Hold (V2) and Retreat. Charge, Bayonet, Advance, Defend, Earthworks, Skirmish, Line / Column / Square, Queue, Stop and Rally are all one click away under **More orders**. The regiment panel shows name, role, fit, morale, ammunition and current activity. Hidden: the V2 rules badge, the automatic dispatch panel (the full log is still under Menu → Log), formation and stance lines on unit cards, and the division bar until a division exists. Keyboard shortcuts (C, B, R, Ctrl+1–9 and others) work in both modes.
- **Battle, Commander Mode:** the full deck as before, with the Tactics, Formation and More orders menus, energy, formation, range, pace, casualties and order counts.
- **Recruitment:** Commander Mode opens each regiment's statistics and the advanced battle options by default. Simple Mode keeps them collapsed.
- **Fairness:** the mode is presentation only. It never reaches the simulation, the command validators, replays or a multiplayer server, so switching cannot change balance, reveal hidden information or invalidate a replay. Switching mid-battle keeps the clock, the selection and every regiment.
- **Fixes found during review:**
  - On screens 900 px wide or less, the order menus opened inside a sideways-scrolling bar and were clipped out of sight. In both modes, they now open as a sheet above the command deck.
  - The order-menu buttons were navy because of a high-specificity `player.css` rule. That rule now uses `:where()` and the dark-wood token.
- **Tests:**
  - `interfaceMode.test.ts` (5): default, validation, persistence, cross-tab sync, and a mid-match hook sync.
  - New `e2e/interface-mode.spec.ts` (5): the Settings choice persists into a battle; a mid-battle switch keeps the clock and roster; both modes fit 1280×720, 390×844 and 844×390.
  - `unified-preview.spec.ts` now checks that Simple Mode hides Bayonet under More orders, then switches to Commander Mode mid-battle.
- **Video:** [echelon-m3-interface-modes.mp4](phase40b/promo/echelon-m3-interface-modes.mp4) (15.4 s, 1080p, H.264/AAC), built from the real screenshots above. Caption and provenance are in [promo/README.md](phase40b/promo/README.md).

**Known limitations**
- The multiplayer battle screen has its own command bar and does not read the mode yet (M7).
- The Commander regiment panel can overflow its 148 px slot and scroll. A fuller layout comes with the M5 HUD.
- **CI regression found in M4:** M3 made Simple Mode the default, which hid controls that the legacy production suite (`src/gameplay/browser/field-command.spec.ts`, run in full by the Field Command workflow) relies on, so the `03363d2` Field Command run failed. Fixed in M4: those full-deck flows now opt into Commander Mode, and Simple Mode stays covered by `e2e/interface-mode.spec.ts`.

## M4 · Recruitment and deployment

Screenshots are in [phase40b/recruitment/](phase40b/recruitment/), with the M3 state kept in `before-m4/`. Regenerate with `node web/scripts/capture-phase40b-recruitment.mjs` against a Vite dev server (`ECHELON_BASE_URL`).

**Done**
- **One staged flow for every ruleset.** Production V3 Custom Battle now uses the same three stages as the V5 preview: **Battlefield**, **Recruit**, **Review & deploy**. Shared challenges open directly on Review.
- **Battlefield stage:** illustrated map cards drawn from the authoritative terrain geometry, each with a one-line description and terrain tags that state their effect (for example "4 woods: cover from fire; slows horse"). Army size, opponent and victory condition are segmented choices. Crown budget, opponent doctrine and faction, terrain archetype and map seed sit under **Advanced options**, open by default only in Commander Mode. V5 adds faction banners.
- **Recruit stage:** regiment cards grouped into Infantry, Ranged, Cavalry and Artillery tabs (each tab shows how many you have). Each card has a portrait, class icon, wax cost seal, role, men, morale, range and pace, with strengths and weaknesses under Details. A card that cannot be recruited says why ("Army full", "Need 15 more crowns", "Artillery limit (1)"), and pressing it explains the rule and how to fix it.
- **Army ledger, always visible:** crowns left and a treasury bar, regiments / artillery / men allowances, numbered slots (select one to replace it, × to remove), **Undo**, **Auto-complete** (a balanced fill within crowns and the artillery cap), **Clear**, presets, and **Review army**. On phones a one-line summary links to the ledger.
- **Review & deploy:** your army, the battlefield with victory and deployment notes, the enemy army, and a single **Deploy Army** button. An empty or illegal army cannot deploy and the page says why.
- **Battle selection page** restyled in dark wood with illustrated Quick Battle and Custom Battle choices and a wax "Recommended for your first battle" badge.
- **No rule changes.** Budgets, size limits, the artillery cap and `legalArmyV3` are unchanged; the new helpers only explain and assemble legal armies. Replays and challenges are unaffected.
- **CSS consolidation:** `recruitment40b.css` deleted; every recruitment rule removed from `player.css` (291 → 159 lines); `battle-selection.css` rewritten to use the shared parchment buttons; one new route stylesheet, `gameplay/recruitment.css`, owns the muster. Disabled parchment buttons now use a legible faded ink. See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md#muster-custom-battle-recruitment).
- **Tests:**
  - `recruitment.test.ts` (12): class grouping, block reasons and their order, auto-complete legality under the crown and artillery limits, undo history cap, terrain features.
  - New `e2e/recruitment.spec.ts` (4): stage navigation through one Deploy Army into the battle; block reasons, replace, undo, clear, the artillery cap and auto-complete; an empty army cannot deploy; no horizontal scrolling at 390 px.
  - The legacy production suite (`field-command.spec.ts`) was updated to the staged flow and the new labels ("Army name", "Recruit …", "Replace with …").
- **Video:** [echelon-m4-recruitment.mp4](phase40b/promo/echelon-m4-recruitment.mp4) (15.4 s, 1080p, H.264/AAC), built from the real before/after screenshots. Caption and provenance are in [promo/README.md](phase40b/promo/README.md).

**Known limitations**
- Battlefield previews still draw terrain as clean ellipses; richer, irregular terrain is M6 work and must stay inside the authoritative shapes.
- Unit portraits are shared per regiment type; faction-specific uniforms are not drawn yet.

## M5 · Battle HUD and after-action report

Screenshots and measurements: [phase40b/battle/README.md](phase40b/battle/README.md). The M4 state is kept in `phase40b/battle/before-m5/`. Regenerate with `node web/scripts/capture-phase40b-battle.mjs` against a Vite dev server.

**Done**
- **Top bar (50 px):** three groups. Left: the Echelon wordmark (home) and Menu. Centre: battlefield name, clock or Paused, the objective and both sides' hold timers. Right: help, Play/Pause, speed and View. The V2 rules badge and other developer flags are gone from the bar.
- **Command table (148 px at 1080p):** the battlefield keeps 82% of a 1920×1080 screen and 78% of 1280×720. The selected regiment panel is on the left; the order deck and regiment cards are on the right.
- **Regiment cards:** portrait, class icon, group number, a state chip (Holding, Moving, Firing, Charging, Routing and so on, colour-coded), strength, and fixed-height bars for fitness, morale and ammunition (plus reload in Commander Mode). The selected card has a brass frame. Cards stay one height whatever the regiment type. At 25v25 the cards narrow and the state chip becomes a coloured mark; on screens 800 px tall or less the cards switch to a horizontal layout.
- **Groups:** All plus one button per division, inline with the order deck.
- **Minimap:** antique frame, click to recentre, **Hide map** / **Show map**.
- **Notices:** short battle notices (a regiment routing, the objective changing hands) appear briefly over the field in a polite live region and then fade. The full dispatch log moved to **Menu → Log**.
- **After-action report:** Victory / Defeat / Draw banner with the reason and battle length; Rematch, Change army, Watch Replay and Home; a ledger for each army (started, killed, wounded, fit survivors, enemy losses, regiments routed and destroyed, objective time); key moments from the battle (routs, destroyed regiments, the result); downloads and challenge sharing; the full regiment-by-regiment table under **Full regiment ledger**.
- **Fixes:** the Commander panel no longer overflows the page; the report's Home link was unreadable (ink on dark wood) because a `.field-paper a` rule outranked the parchment button. The rating button is now a parchment button.
- **No rule changes.** The HUD reads simulation state only; commands, replays and the engine are untouched.
- **CSS consolidation:** `battle40b.css` deleted. One route stylesheet, `gameplay/battle.css`, owns the HUD and the report; `field.css` and `player.css` lost the rules it replaces (`player.css` is now 11 lines).
- **Tests:**
  - New `battle-hud.test.ts` (9): clock formatting, the most urgent regiment state, moving versus holding, notices worded from the player's side and limited to recent events, key moments (opening, decisive events, outcome, capped for long battles), and casualty and survival sums.
  - `field-command.spec.ts` updated for the Menu log, the report's Change army action and the new labels.
  - `phase40.spec.ts` "terrain detail is stable" now compares the canvas pixels (`toDataURL`) instead of an element screenshot. The old comparison failed every run because the shadow of the Dismiss parchment button overlapping the canvas antialiases differently between page loads. Terrain detail itself was unchanged.
- **Video:** [echelon-m5-battle-hud.mp4](phase40b/promo/echelon-m5-battle-hud.mp4) (21.0 s, 1080p, H.264/AAC), built from the real before/after captures. Caption and provenance are in [promo/README.md](phase40b/promo/README.md).

**Verification**
- `tsc` clean. Vitest 159/159 (32 files). pytest 194 passed, 1 skipped.
- Production build, unified preview build and online build all succeed.
- Production e2e: 35 passed, 13 skipped (unified-only or opt-in). Unified preview e2e (`phase40`, `unified-preview`, `interface-mode`): 15/15.
- Legacy suite against the production build: `field-integration` 3/3; `playwright.field.config.ts` 14 passed, 2 skipped. Legacy dev-server checks: 2/2.

**Known limitations**
- At 1280×720 the Commander regiment panel scrolls inside its slot.
- The dark margins beside the battlefield at 1920×1080 and above and below it on portrait phones are still empty (M6).
- Soldiers are still small rectangles and woods still sit in visible ovals (M6).
- The multiplayer battle screen has its own HUD and does not read the interface mode (M7).

## M6 · Battlefield graphics

Screenshots, benchmark and details: [phase40b/graphics/README.md](phase40b/graphics/README.md). The M5 renderer's captures are in `phase40b/graphics/before-m6/`. Regenerate with `node web/scripts/capture-phase40b-graphics.mjs` against a Vite dev server.

**Done**
- **Soldier figures instead of rectangles.** Regiments are blocks of soldiers drawn from the Arena's soldier model, now a shared typed module (`soldier-model.ts`) that the experimental Arena imports too. Figures are cached sprites (`soldiers.ts`). Their number follows strength and falls as the army grows (12 → 10 → 8, more when zoomed in). Lines, columns, squares and batteries each have their own layout.
- **Event-driven animation.** Marching, volleys with muzzle flashes, melee lunges, flinching under fire, routing scatter, gun recoil and fallen soldiers all come from simulation events and unit state. Nothing is invented by the renderer.
- **Ownership at a glance.** Blue coats with cream facings against red coats, regimental standards in the army colour, a faint ground tint and outline under each block.
- **Natural terrain.** Woods and marsh are irregular shapes faded at the edge; roads are meandering tracks with ruts. All clipped to the authoritative ellipses, with a faint dashed boundary showing the exact rule area.
- **Margins filled.** Wide-screen side margins and portrait top and bottom margins show dimmed ground instead of black.
- **Quieter overlays.** Type icons only when figures are too small to read, formation glyph only for column, square or a pending change, thinner morale bars, objective labels at a fixed on-screen size.
- **Benchmark.** `web/scripts/benchmark-battlefield.mjs`, which uses a paint-time hook in `Battle.tsx` that is inactive unless the benchmark sets it. Paint p95 rose from 1.4 to 2.5 ms at 25v25 and from 2.0 to 2.8 ms at 25v25 zoomed. Frame rate is unchanged within noise.
- **No rule, engine, command, recording or replay change.** Presentation only. Multiplayer uses the same painter, so it shows the figures too.
- **Tests:** new `soldiers.test.ts` (10) and `terrain-art.test.ts` (4). See the graphics README.
- **Video:** [echelon-m6-battlefield.mp4](phase40b/promo/echelon-m6-battlefield.mp4) (21.0 s, 1080p, H.264/AAC), made from the real before and after captures. Caption and provenance: [promo/README.md](phase40b/promo/README.md).

**Verification**
- tsc clean. Vitest 173/173 (34 files). pytest 194 passed, 1 skipped.
- `build`, `build:unified-preview` and `build:online` succeeded.
- Production e2e: 35 passed, 13 skipped. Unified preview e2e (phase40, unified-preview, interface-mode): 15/15.
- Legacy: field-integration 3/3; field config 14 passed, 2 skipped; dev-only v5 preview checks 2/2.

**Known limitations**
- At the full-field zoom of a 25v25 battle, figures are about 8 px tall and read as blocks. Zoom in for detail.
- One shared soldier model: no per-faction headgear or cavalry variants beyond horse colour.
- The multiplayer HUD is still separate (M7).

## M7 · Multiplayer war council, Arena and research headquarters

Screenshots and details:
- Multiplayer: [phase40b/multiplayer/README.md](phase40b/multiplayer/README.md)
- Arena and research headquarters: [phase40b/arena/README.md](phase40b/arena/README.md)

The pre-M7 screens are kept in each folder's `before-m7/`.

**Done**
- **One battle screen.** Multiplayer battles use the single-player layout: the top bar, the command table, regiment cards, the order deck, the minimap, notices, and Simple and Commander modes. The server is still authoritative; the client only turns clicks into commands (`multiplayer/orders.ts`).
- **Compact lobby.** Two seats with ready states, small field cards next to the army size, and one line explaining why Start match is unavailable. A guest sees only the field the host chose. The phone layout has no horizontal scroll.
- **Result wording.** Multiplayer results now use the FieldV5 reasons. The old "Crossroads secured" label never matched anything the engine returns.
- **Tournament Arena.** The navy dashboard is replaced by one consolidated stylesheet that imports `command-ui.css`: a wood masthead, parchment ledgers, parchment and brass buttons, and a wood-and-brass battle frame. The recent-matches table is now folded away. The renderer backdrop changed to dark earth (presentation only).
- **Research headquarters.**
  - The view tabs and the Live/Recorded switch are parchment buttons with `aria-pressed`. Three contradictory tab rule sets were deleted (`researchLab.css`, `headquarters.css`, `research40b.css`); they had made the unselected "Recorded battles" tab unreadable.
  - Start live battle, Pause/Resume, Download verified recording and Open Legacy Simulators are parchment buttons.
  - The recorded-battle panel and the legacy `phase12.css` palette moved from teal to the wood and brass tokens. The old hex values were replaced in place, not overridden.
- **Wordmark.** The header wordmark is now the title-case brass "Echelon" on every route. Before, the main site used spaced uppercase "ECHELON".
- **No rule, protocol, engine, recording or research-data change.**
- **Tests.**
  - New `multiplayer/orders.test.ts` and `multiplayer/lobby.test.ts`.
  - New two-browser e2e test in `unified-preview.spec.ts`: host at 1440 × 900 and touch guest at 390 × 844. It covers ready gating, the guest's field card, no phone overflow, the battlefield covering more than 55% of the screen, accepted orders, and the Simple/Commander switch.
  - `ResearchLab.test.tsx` asserts that the tabs are parchment buttons with the correct pressed state.
  - `designSystem.test.ts` fails if any stylesheet restyles research tab buttons again.
- **Video:** [echelon-m7-war-council.mp4](phase40b/promo/echelon-m7-war-council.mp4) (26.6 s, 1080p, H.264/AAC), made from the real before and after captures. Caption and provenance: [promo/README.md](phase40b/promo/README.md).

**Verification**
- tsc clean. Vitest 189/189 (36 files). pytest 194 passed, 1 skipped.
- `build`, `build:unified-preview` and `build:online` succeeded.
- Production e2e: 35 passed, 14 skipped (unified-only or opt-in). Unified preview e2e (phase40, unified-preview, interface-mode): 16/16. `research.spec.ts` passes against the production build (3 passed, 1 opt-in skipped). It cannot run against the unified preview, where "AI Arena" in the header is a link to the standalone Arena rather than a button.
- Legacy: field-integration 3/3; field config 14 passed, 2 skipped; dev-only v5 preview checks 2/2.

**Known limitations**
- The legacy simulators (`?view=legacy`) still have teal segmented mode buttons from `style.css`. They are a research tool, not a player route.
- On phones the multiplayer order bar scrolls sideways, as in single-player.
- Multiplayer still polls the server (M9).
- The Arena's "Experimental learning results" panel still shows the original PPO pilot data. This is accurate but dated.

## M8 · Player-first usability review and release candidate

Full report: [phase40b/m8/README.md](phase40b/m8/README.md).

**Done**
- **All fifteen Part 13 journeys are automated** in `web/e2e/m8-player-journey.spec.ts` and run on the unified preview, which is the build staging uses:
  - Quick Battle from home → move → attack → finish → after-action report → replay → home;
  - custom army and both interface modes;
  - a two-browser multiplayer room fought to a result, with the verified replay downloaded;
  - an Arena match, AI Overview, the model registry and the Research Lab;
  - sample replays, and the wordmark from every section.
- **Viewport sweep.** One test per viewport (1920 × 1080, 1440 × 900, 1280 × 720, 390 × 844, 844 × 390) fails on horizontal overflow or page errors.
- **Visual review.** 90 captures (18 surfaces × 5 viewports) with automated layout findings, all inspected. No overflow, no clipped text, and only the two design-system fonts.
- **Fixes:**
  - The leave dialog's "Return to Echelon" label was illegible.
  - A live battle ended without confirmation from Main Menu → "Draft"; it now asks, and "Draft" is renamed "Change army".
  - Attack mode now shows a target prompt.
  - The battle selection header and the Arena masthead now carry the shared site navigation; the Arena's "Build" link is gone and privacy moved to the page foot.
  - Unified-preview Play and replay links keep `v2preview=1`.
  - The contradictory `aria-pressed` was removed from Mute.
  - The home GitHub link is aligned.
  - `ROUTES.md` is updated.
- **Performance.** New `web/scripts/benchmark-m8.mjs` measures page load, battle heap, long tasks and bundles. The battlefield benchmark was re-run.
- **CI.** The unified-preview step also runs the M8 journeys and the recruitment spec. Workflows also trigger on `integration/next` and `feat/ws-*` for the parallel workstreams.
- **Handover.** [PARALLEL_DEVELOPMENT.md](PARALLEL_DEVELOPMENT.md) defines five workstreams (A 3D battlefield, B tactics and networking, C live AI and Arena, D Grand Campaign, E Early Access, community and vision trailer), with file ownership, shared interfaces and integration order. It also has an owner checklist for getting the RC to players.
- **No rule, protocol, engine, recording or research-data change.**

**Verification**
- `build`, `build:unified-preview` and `build:online` succeeded. Vitest 189/189. pytest 194 passed, 1 skipped.
- Production e2e: 35 passed, 25 skipped (unified-only or opt-in, including the 11 M8 tests).
- Unified preview e2e (unified-preview, phase40, interface-mode, recruitment, m8-player-journey): 31/31.
- Legacy Field Command config: 16/16.
- Page first contentful paint 120–300 ms on local servers.
- Battle heap: 8.6 MB for 4v4, 16.1 MB for 25v25.
- Battlefield paint p95: 1.0–3.2 ms. Headless fps was 42–57 on a loaded dev server against 60 in Field Command's own frame probes; see the report.

**Known limitations**
- The phone order bar scrolls sideways.
- In Commander mode the inspection panel scrolls at 1280 × 720.
- At 1920 × 1080 the multiplayer "Start match" button sits below the fold.
- Multiplayer polls every 200 ms; rooms live in memory on one instance.
- The Arena chunk is about 1 MB.
- The battle selection disclosures are not parchment buttons.
- The home background has a faint seam at 1920 px.
- Usability targets are unproven by human testing.

**Staging:** ready, pending owner approval. Follow "Getting the RC to players" in [PARALLEL_DEVELOPMENT.md](PARALLEL_DEVELOPMENT.md) and [phase39b/README.md](phase39b/README.md). Work stops here before M9.
