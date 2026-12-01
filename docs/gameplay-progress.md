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

## Production integration

- The integration branch starts at `e831f62`, the fetched `origin/main`. Its four gameplay cherry-picks match the original patches in order.
- The production build emits `index.html` and `field-command.html`. The existing FastAPI static mount serves both, and each entry loads its own stylesheet.
- Home and Setup offer primary Field Command play and a direct Quick Battle link. Field Command links back to Home, the Laboratory, and privacy settings. The Replays page links to the dedicated v1/v2 reader. Direct challenge links preserve the recorded rules version.
- Analytics reuse the existing site consent and privacy signals. Field Command sends named events and allowlisted game metadata after opt-in. It makes no analytics configuration request while consent is off.
- Research could overlap the navigation changes in `App.tsx` and `Setup.tsx`, the metadata allowlist in `analytics.ts`, or the entry list in `vite.config.ts`. Preserve both HTML entries and route families when reconciling those files. The Field Command workflow is separate from `web.yml`.

### Local production launch

```powershell
docker build -t echelon-field-command .
docker run --rm -p 127.0.0.1:4190:10000 echelon-field-command
```

Open `http://127.0.0.1:4190/`. To run the full Field Command browser suite against this build, set `FIELD_BASE_URL=http://127.0.0.1:4190` and use `npx playwright test -c playwright.field.config.ts` from `web`.

### Phase 27 scale diagnostic

Eight exact-spend Officer matches per size sampled both maps and both side assignments. At 8v8, the heavy-cavalry and heavy-artillery mixes won all four of their respective pairings. At 15v15, heavy cavalry split 2–2 with infantry and the field-artillery mix beat the heavy-artillery mix 3–1. Three grand matches reached the 255-second cap. These results cover four specific compositions and do not motivate a rules change on their own.

In one local Node run, p95 for a full tick including both commanders and snapshot storage was 0.258 ms at 8v8 and 0.431 ms at 15v15. Interpolation p95 was 0.012 ms and 0.018 ms respectively. The largest grand recording was 11.1 MB in compact JSON, so production replay downloads use compact JSON. Reports remain formatted for reading.

Two headless Chromium samples against the production container at 1280×800 measured 40.5 and 60 FPS, with p95 intervals of 49.9 and 16.7 ms. Each sample covered 120 frames during early 15v15 movement. These samples describe one machine and do not cover a full battle.

Local regression coverage passed 84 Python tests, 33 Vitest tests, all 24 legacy browser cases including ONNX, and eight Field Command browser checks against the production image. The legacy browser cases were split across local servers to respect the API's per-IP session quota.

### Phase 28 player experience

The HUD labels objective progress and shows roster strength. Deployment previews distinguish legal slots from blocked placements, and the map shows queued orders immediately. Escape clears selection and gesture modes. Stop clears orders. Pointer zoom stays anchored, and a full draft supports replacing a single slot. The report compares personnel and offers an optional rating using the existing feedback endpoint.

The production-browser profile drove complete 4v4 and 15v15 battles at 4×, at 1440×900 in headless Chromium. Before and after, 4v4 averaged 59.6 and 59.9 FPS, and 15v15 averaged 60.0 FPS in both runs. All four p95 frame intervals were 16.7 ms. The settled deployment sample dropped from 61 map paints to zero in one second at both sizes. Reproduce with `node scripts/profile-field-command.mjs` from `web` while the production application is serving on `FIELD_BASE_URL` (defaults to localhost port 4192).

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
