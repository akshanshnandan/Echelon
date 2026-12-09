# Echelon player-first rebuild · progress log

Living status document for the player-first rebuild and grand strategy initiative. Update it at every milestone checkpoint.

- **Worktree:** `C:\Users\aksha\Desktop\Echelon-phase40b`
- **Branch:** `feat/phase40b-directed-redesign` (based on `main` `cb7dffc`; not merged or deployed)
- **Production / staging:** untouched. Production deploys from `main` (`render.yaml`); staging service `echelon-multiplayer-staging` is not changed by this branch.

## Milestones

| # | Milestone | Status | Commit |
| --- | --- | --- | --- |
| M0 | Recover AI Overview WIP, stabilise tests, enable CI | Done (this checkpoint) | see Git log |
| M1 | Promotional video review and two extra short videos | Done | see Git log |
| M2 | Reference analysis, design system consolidation, navigation, homepage | Done | see Git log |
| M3 | Simple Mode and Commander Mode | Done | |
| M4 | Recruitment and deployment | Partly done in 40B (staged V2 recruitment) | `e72c01f` and earlier |
| M5 | Battle HUD and after-action report | Partly done in 40B (compact HUD) | |
| M6 | Battlefield graphics, soldiers, benchmark | Partly done in 40B (terrain detailing) | |
| M7 | Multiplayer war council, Arena, AI Overview, Research Lab, remaining routes | AI Overview done in M0 | |
| M8 | Player-first usability review | Planned | |
| M9–M15 | Multiplayer reliability, tactical depth, live AI, campaign, release | Planned | |

## M0 · AI Overview recovery and test stability

**Done**
- Preserved and finished the uncommitted AI Overview work found in the worktree. Learn and **AI Research** now open the overview, and `?view=lab&tab=overview` links to it directly.
- The dossier introduces all four programmed Arena generals (Balanced, Aggressive, Defensive, Maneuver). Each description is taken from the actual rules in `web/src/arena-v2/general.ts`. It also covers the trained candidate PPO policy.
- Verified figures from the [Phase 38C report](phase38c/README.md): the pilot won 0/64, the 100k candidate 70/72, the 500k continuation 61/72. The dossier states that the action menu, observations, reward and budget all changed, so more training time alone does not explain the gain. It lists the limits of the held-out grid, notes that recorded playback is not live inference, and separates this study from the Command v4 simulator study.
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
