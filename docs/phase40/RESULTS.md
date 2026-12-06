# Phase 40 — visual overhaul and validation

Branch: `feat/phase40-visual-overhaul`, based on Phase 39B `dbda86a`. The branch is pushed. Nothing was merged into `main` or deployed to the public staging service.

## What changed

- A shared command table vocabulary now defines navy ink surfaces, parchment copy, brass actions and focus, burgundy selection, Cormorant headings, compact borders, and responsive controls in `web/src/command-ui.css` and [DESIGN.md](../../DESIGN.md).
- Home now explains Echelon and prioritizes play against AI, private multiplayer, and watching AI generals. Building, learning, replays, settings, and the developer guide are grouped as secondary paths.
- Field Command gained a branded home control with a leave-battle confirmation, stronger objective and command framing, clear selected regiment cards and order states, and a compact mobile dock. The army composer has stronger muster panels, readable faction and budget controls, and a one-column mobile form.
- The battlefield renderer now uses a restrained terrain grade, stronger objective rings, selected-formation halos, destination markers, and slightly clearer smoke and dust. No simulation or command rules changed.
- Multiplayer now has consistent navigation and clearer host/guest seats, invite controls, readiness, army forms, and battle framing. Arena now has a home link, competition masthead, clearer match actions, and advanced playback display controls behind **View options**. The replay archive emphasizes upload/open actions and groups examples in a menu that closes on selection.
- Settings received a compact dialog. Existing Field Training, contextual battle guidance, and Field Manual remain the short, skippable learning path.

## Visual evidence

| Surface | Before | After |
| --- | --- | --- |
| Home desktop | [PNG](before/home-desktop.png) | [PNG](after/home-desktop.png) |
| Home mobile | [PNG](before/home-mobile.png) | [PNG](after/home-mobile.png) |
| Army builder desktop | [PNG](before/army-builder.png) | [PNG](after/army-builder.png) |
| Army builder mobile | [PNG](before/army-builder-mobile.png) | [PNG](after/army-builder-mobile.png) |
| Battle HUD desktop | [PNG](before/battle-hud.png) | [PNG](after/battle-hud.png) |
| Battle HUD mobile | [PNG](before/battle-hud-mobile.png) | [PNG](after/battle-hud-mobile.png) |
| Multiplayer lobby | [PNG](before/multiplayer-lobby.png) | [PNG](after/multiplayer-lobby.png) |
| Arena desktop | [PNG](before/arena.png) | [PNG](after/arena.png) |
| Arena mobile | [PNG](before/arena-mobile.png) | [PNG](after/arena-mobile.png) |
| Replay archive | [PNG](before/replays.png) | [PNG](after/replays.png) |

Additional captures: [single-player setup desktop](after/single-player-setup.png), [setup mobile](after/single-player-setup-mobile.png), [multiplayer mobile](after/multiplayer-lobby-mobile.png), [replays mobile](after/replays-mobile.png), [Field Manual](after/field-manual.png), and [settings](after/settings.png). The [unedited gameplay recording](after/homepage-to-battle.webm) shows home → army setup → battle. [Promo Arena screenshot](after/promo-arena.png) is suitable for an X development update.

## Validation

On the final local source, production and unified preview Vite builds passed; the online server and Arena worker builds passed. Web unit tests: 118 passed. Python: 194 passed, 1 skipped, 7 subtests passed; `unittest` also passed 88. Production browser suite: 26 passed, 8 feature-gated skips. Unified browser suite: 5 passed, including V2 navigation, online Arena match generation and history, two-browser multiplayer with guest reload, active-battle home confirmation, and mobile overflow checks. Replay sample playback, import validation, and verified archive rendering passed in the production browser suite. The screenshot capture itself exercised the lobby, Field Manual, settings, builder, battle, Arena, and replay routes at desktop and mobile sizes.

The first mixed browser run used the unified server for production-only assertions and exposed an open replay menu covering playback controls. The menu interaction and tests were corrected; the separate production and unified runs above passed.

## Known limits

- Phase 40 is only on the feature branch. The current public staging URL still serves the approved Phase 39B build until deployment is authorized.
- The battle renderer remains a legible 2D tactical field. Large terrain margins on narrow portrait screens and detailed unit art are future presentation work.
- Arena display code still produces a large bundled asset (about 1.07 MB before gzip); a later code-splitting pass would improve initial load.
- The old research laboratory and long Field Manual retain their established internal layouts. Their entry points and surrounding shell are coherent, but those dense reference screens were not fully rebuilt.
- The trained general remains a recorded Arena showcase. No live model inference, ranked system, or new gameplay mechanic was added.
