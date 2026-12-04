# Phase 34B implementation review

Branch: `feat/v2-tactical-engine`, isolated worktree. Checkpoint tag `checkpoint/phase34a-v4-foundation` points to `f4c21d9`. No production settings, live deployment, Python research engine, Arena, or graphics prototype files were changed. Owner playtesting remains the integration gate.

## Local preview

From the repository root:

```powershell
npm --prefix web ci
npm --prefix web run build:local-preview
npm --prefix web run preview:local
```

Open `http://127.0.0.1:4181/field-command.html?v2preview=1&army=custom` for recruitment, or `http://127.0.0.1:4181/field-command.html?v2preview=1&quick=1` for a quick battle. The preview flag requires both a local host and the explicit query parameter. The normal production build sets the feature flag to zero and defaults to v3. The optimized preview is built to ignored `web/dist-local-preview/`; it does not deploy. Normal development comparison: `npm --prefix web run dev`, then open `http://127.0.0.1:5173/field-command.html?v2preview=1&quick=1`.

## Implemented and checked

- Reproduced the column-infantry bayonet rejection in a headed browser before the fix. V5 now shows specific eligibility reasons and available targets. Distant infantry and cavalry orders approach a moving target before activating, without spending resources during preparation. A burst starts only inside its activation distance; impact, miss, cancellation and recovery have separate events or status. Tests cover stationary and displaced targets, cavalry and cancellation.
- Corrected the allied-rout morale floor only in v5. V4 replay behavior stays unchanged. Preserved gradual facing at a destination, formation transitions, directional engagement and square counterplay from v4.
- Added hold, coordinated advance, defend, archer skirmish, and bounded infantry earthworks. The UI exposes contextual tactical orders, group selection, charge target lists, facing drag, and current status. Earthworks take four seconds, use a finite per-side budget, protect mostly from frontal fire, and are lost on movement.
- Added deterministic seeded maps in seven archetypes, recruitment preview, manual seed and regeneration. Classic Crossroads and Orchard Vale remain available. Added three-point control and elimination alongside classic objective control. Added separate faction and opponent doctrine selectors, common roster plus one special variant each for France, Britain and Prussia, saved army presets, and a 25v25 engine prototype.
- Validation ran across 1,000 development seeds (100 through 1,099) per archetype and 4/8/15 sizes: 21,000 generated cases, zero invalid or regenerated maps. These are development seeds, not reserved research evaluation cases. Because terrain is traversable, this validator does not prove varied path quality or balanced win rates.

## Headed browser performance

`node web/scripts/benchmark-local-preview.mjs` runs headed Chromium at 1440 × 900, at 1× battle speed. It compares the Vite server with the optimized local preview on the same machine. Each cell is one four-second battle sample; see `phase34b-browser-performance.json` for raw data and method. Input latency is a single pointerdown-to-next-frame sample, so interpret it cautiously.

| Battle | Build | FPS | p95 / worst frame | Main thread busy | JS script time / 4 s | Canvas call time / 4 s | Input to next frame |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4v4 | Vite dev | 60.2 | 17.0 / 17.6 ms | 20.4% | 640 ms | 50 ms | 12.4 ms |
| 4v4 | Optimized | 60.1 | 17.3 / 18.5 ms | 11.7% | 221 ms | 50 ms | 6.7 ms |
| 15v15 | Vite dev | 60.2 | 17.1 / 18.5 ms | 28.0% | 891 ms | 81 ms | 14.8 ms |
| 15v15 | Optimized | 60.1 | 17.2 / 18.1 ms | 15.4% | 371 ms | 96 ms | 4.6 ms |

No long tasks appeared in this final pass. An earlier dev 15v15 pass under higher host load fell to 55.4 FPS with an 84 ms worst frame and 61% main-thread busy time, while the optimized preview held about 60 FPS. This variance matters: the owner's slow experience can arise from development build overhead and host load. The prior experimental preview also started at 0.25× simulation speed; v5 now starts at 1×. Canvas call time changes little between builds; JS time, which includes React rendering, simulation and other scripting, falls substantially. React commit cost was not separately instrumented, so this benchmark cannot assign the improvement to React alone.

## Simulation benchmark and balance probe

`node web/scripts/benchmark-field-v5.mjs` runs two development seeds, classic and generated forest, mirrored starting sides, and France/Prussia roster pairings for each v5 doctrine. The table gives mean simulation milliseconds per tick; v3 is the baseline where its 25v25 rules do not apply. Raw scores and time limits are in `field-v5-benchmark.json`.

| Size | V3 baseline | V5 aggressive | V5 balanced | V5 defensive |
| --- | ---: | ---: | ---: | ---: |
| 4v4 | 0.019 | 0.027 | 0.020 | 0.019 |
| 8v8 | 0.029 | 0.037 | 0.035 | 0.035 |
| 15v15 | 0.062 | 0.094 | 0.094 | 0.095 |
| 25v25 | unavailable | 0.298 | 0.250 | 0.258 |

This is a small smoke comparison, not a balance certification. It uses only 8 battles per v5 doctrine and size. 15v15 still shows side/doctrine variation; the scripted commander remains largely v4-based. 25v25 is substantially costlier and is deliberately not enabled in recruitment.

## Captures

- `phase34b-preview/recruitment-map-factions.png`
- `phase34b-preview/battle-targeting-desktop.png`
- `phase34b-preview/battle-charge-preparation.png`
- `phase34b-preview/battle-mobile.png`
- `phase34b-preview/generated-battle-gameplay.mp4` (8-second headed Chromium capture, transcoded to MP4)

The screenshots were reviewed at full size. The mobile command row was reduced to one horizontally scrollable row after that review, preserving more battlefield area. The video and captures show the actual local preview, not generated gameplay.

## Final validation

- Production build and optimized local preview build: passed.
- Web unit suite: 79 passed, including v5 replay, mechanics, faction setup and 21,000 generated-map cases.
- Field Command browser suite: 16 passed, including the real-browser column bayonet regression and mobile controls.
- Full site browser suite against the FastAPI-served production build: 26 passed, 2 opt-in learned-opponent cases skipped. Its production-isolation test passed.
- Python `pytest`: 191 passed, 1 skipped, 7 subtests passed. Python `unittest`: 87 passed.
- MP4 decoded with FFmpeg without errors; `git diff --check` passed.

## Incomplete or requiring owner playtest

- Terrain does not yet have true rivers, bridges, elevations, mountains, fences, barricades or anti-cavalry obstacles. The river and pass archetypes are playable terrain abstractions. Map validation checks deployment and a continuous central road but does not perform a pathfinding or win-rate fairness audit.
- Attack-and-defend is absent. Asymmetric recruitment scenarios and a full Napoleonic common roster are absent. The three faction variants reuse legacy base unit identifiers and art, including the rifle infantry's `archer` base.
- The only prepared structure is an earthwork. Artillery deployment remains mostly inherited. The v5 AI adds mode goals, limited defensive entrenchment and avoiding woods for guns, but objective coordination, flank exploitation and large-army command still need dedicated tuning.
- Division controls are basic saved groups (number keys / Ctrl+number) rather than a hierarchical command system. 25v25 has no UI switch and no headed-browser benchmark. Touch accessibility, ability readability and balance need owner playtesting before any integration decision.
