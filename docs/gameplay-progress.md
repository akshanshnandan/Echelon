# Gameplay experience

Field Command v1 runs in the browser on authoritative 200 ms simulation ticks. Rendering buffers one tick and interpolates position and facing between snapshots. Personnel losses, morale, orders, sound triggers, and results come from authoritative state. Command v3/v4 retain their rules, replay formats, and research comparability.

## Local harness

Run the following from `web`.

```powershell
npm ci
npm run dev -- --port 4182 --strictPort
```

Open `http://127.0.0.1:4182/field-command.html`. The draft includes quick battles, training, and two handcrafted challenges. On the battlefield, right-drag to set facing, Alt-hover to preview, Shift-right-click to queue, and Ctrl+1–5 to save groups. On touch, use Order and Pan.

```powershell
npx vitest run src/gameplay/field.test.ts --reporter verbose --silent=false
npx playwright test -c playwright.field.config.ts
npx vite build --config vite.field.config.ts --outDir node_modules/.cache/field-build
$env:FIELD_URL = 'http://127.0.0.1:4182/field-command.html'
node scripts/capture-field-command.mjs
```

The balance diagnostic runs both orientations and two deployment offsets for each of four 4v4 compositions, including mirrors. All teams operate under the same budget cap, with different actual spending. It also profiles five deterministic 15v15 matches including snapshot recording. These are scripted development matchups using only Field Command scenarios.

Field reports count killed, wounded, and fit survivors as disjoint personnel totals. Routed formations can retain fit personnel. Imported recordings reconstruct the battle from ordered inputs and verify events and snapshots before the replay viewer reads them.

## Coordinated integration checklist

- After the research merge and explicit coordination, add `field-command.html` as an additional production build entry and link to it from the app and setup. Keep the stylesheet in the standalone document.
- Keep Field Command reports and recordings versioned independently. Add a replay entry for this format while preserving existing dispatch.
- Verify integrated production build, legacy replay playback, browser regressions, and the full Python suite before deployment.

## Progress

- The isolated branch is based on cb6dcc5. Drafting, deployment, controls, audio, training, reporting, challenge sharing, and verified replay import are implemented in the standalone harness.
- Of 32 scripted 4v4 battles, 24 were non-mirrors. Infantry won 11, mixed and battery won five each, and mounted won three. One mirror drew. The battery used one heavy artillery formation, the artillery cap for 4v4. The infantry-heavy draft led this small sample.
- The 4v4 matches took 50–175 simulated seconds with an 83.5s median, equivalent to 5m34s at 0.25×. In the 15v15 movement benchmark, matches lasted 132 simulated seconds and simulation plus recording took 64–78 ms on this machine. Early routs and time-limit matches can fall outside the target. Human playtesting is still needed to assess pacing and difficulty.
- The full Python suite passed 84 tests. Vitest passed 25. Playwright passed four standalone scenarios and all 24 legacy scenarios across the regular suite and the separate opt-in ONNX run. The legacy and standalone production builds passed.
- A 15v15 session in headless Chromium at 1440×900 on the standalone production build averaged 58.6 animation frames per second with a 16.8 ms p95 interval during capture. The 26-second WebM was decoded in Chromium with audible stereo Opus. See [deployment](field-command/deployment.png), [engagement](field-command/engagement.png), [trailer](field-command/crossroads-trailer.webm), and the [asset manifest](field-command/ASSETS.md).
- Shared-file wiring is pending the coordinated integration stage.
