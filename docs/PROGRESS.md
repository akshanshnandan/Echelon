# Echelon player-first rebuild · progress log

Living status document for the player-first rebuild and grand strategy initiative. Update it at every milestone checkpoint.

- **Worktree:** `C:\Users\aksha\Desktop\Echelon-phase40b`
- **Branch:** `feat/phase40b-directed-redesign` (based on `main` `cb7dffc`; not merged or deployed)
- **Production / staging:** untouched. Production deploys from `main` (`render.yaml`); staging service `echelon-multiplayer-staging` is not changed by this branch.

## Milestones

| # | Milestone | Status | Commit |
| --- | --- | --- | --- |
| M0 | Recover AI Overview WIP, stabilise tests, enable CI | Done (this checkpoint) | see Git log |
| M1 | Promotional video review and two extra short videos | Next | |
| M2 | Reference analysis, design system consolidation, navigation, homepage | Planned | |
| M3 | Simple Mode and Commander Mode | Planned | |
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
