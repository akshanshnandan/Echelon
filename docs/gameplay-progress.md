# Gameplay experience

Field Command v2 runs new battles on authoritative 200 ms ticks. Rendering buffers one tick and interpolates position and facing. The verifier still reconstructs v1 recordings using the original movement, combat, catalog, and commander. A regression test compares the complete v1 export against a SHA-256 generated independently at `ffe1cd8`.

## Local harness

Run the following from `web`.

```powershell
npm ci
npm run dev -- --port 4182 --strictPort
```

Open `http://127.0.0.1:4182/field-command.html`. The draft includes quick battles, training, and two handcrafted challenges. On the battlefield, right-drag to set facing, Alt-hover to preview, Shift-right-click to queue, and Ctrl+1–5 to save groups. On touch, use Order and Pan.

```powershell
npx vitest run src/gameplay/field.test.ts --reporter verbose --silent=false
npx vitest run src/gameplay/refinement.test.ts --reporter verbose --silent=false
npx playwright test -c playwright.field.config.ts
npx vite build --config vite.field.config.ts --outDir node_modules/.cache/field-build
```

The v2 balance diagnostic runs 144 Officer 4v4 battles with both sides, two maps, and three roster rotations. Each matchup uses identical actual spending within its 415- or 435-crown tier. The four composition slots are infantry, heavy-cavalry mix, field-artillery mix, and heavy-artillery mix. Results apply to these scripted rosters and deployments.

Field reports count killed, wounded, and fit survivors as disjoint personnel totals. Routed formations can retain fit personnel. Imported recordings reconstruct the battle from ordered inputs and verify events and snapshots before the replay viewer reads them.

## Coordinated integration checklist

- This branch descends from research commit `cb6dcc5`. Coordinate how to land the gameplay commits after the research merge before integrating into main.
- Add `field-command.html` as an additional production build entry and link it from the app and setup. Keep the stylesheet in the standalone document.
- Add a Field Command replay entry that dispatches v1 and v2 independently of other replay formats.
- Verify integrated production build, legacy replay playback, browser regressions, and the full Python suite before deployment.

## Progress

- Phase 26 adds separation and local avoidance for moving formations, simultaneous volleys with proportional overkill attribution, and Crossroads and Orchard Vale terrain drawn from the same shapes the engine uses. Cadet holds predictable lanes and deals normal damage. Drafts can be saved locally. The report separates enemy killed from enemy wounded, and the mixer has spatial effects and independent track levels.
- In the final 144 exact-spend matches, wins by composition were 35 infantry, 40 heavy-cavalry mix, 25 field-artillery mix, and 42 heavy-artillery mix, with two draws. Blue won 73 and Red 69. Tuning raised the field-artillery mix from four wins in the first v2 candidate. The median was 98 simulated seconds, or 6m32s at 0.25×. These are scripted 4v4 results. Larger matches and sustained human play need balance validation.
- Phase 26 passed 84 Python tests, 32 Vitest tests, five standalone browser tests, and 24 legacy browser tests with ONNX enabled. Both production builds passed.

## Phase 22–25 baseline

- The isolated branch is based on cb6dcc5. Drafting, deployment, controls, audio, training, reporting, challenge sharing, and verified replay import are implemented in the standalone harness.
- Of 32 scripted 4v4 battles, 24 were non-mirrors. Infantry won 11, mixed and battery won five each, and mounted won three. One mirror drew. The battery used one heavy artillery formation, the artillery cap for 4v4. The infantry-heavy draft led this small sample.
- The 4v4 matches took 50–175 simulated seconds with an 83.5s median, equivalent to 5m34s at 0.25×. In the 15v15 movement benchmark, matches lasted 132 simulated seconds and simulation plus recording took 64–78 ms on this machine. Early routs and time-limit matches can fall outside the target. Human playtesting is still needed to assess pacing and difficulty.
- The full Python suite passed 84 tests. Vitest passed 25. Playwright passed four standalone scenarios and all 24 legacy scenarios across the regular suite and the separate opt-in ONNX run. The legacy and standalone production builds passed.
- A 15v15 v1 session in headless Chromium at 1440×900 averaged 58.6 animation frames per second with a 16.8 ms p95 interval during capture. The 26-second WebM was decoded with audible stereo Opus. See [deployment](field-command/deployment.png), [engagement](field-command/engagement.png), [trailer](field-command/crossroads-trailer.webm), and the [asset manifest](field-command/ASSETS.md).
- Shared-file wiring is pending the coordinated integration stage.
