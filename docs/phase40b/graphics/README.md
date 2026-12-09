# Battlefield graphics (M6)

M6 changes how the battle canvas draws regiments and terrain. It is presentation only: the simulation, rules, commands, recordings and replays are untouched, and the same quick battle produces the same unit positions before and after the change.

## What changed

- **Soldier figures.** Each regiment is drawn as a small block of soldiers instead of a rectangle. The figures reuse the soldier model from the experimental Arena renderer (now a typed shared module, `web/src/gameplay/soldier-model.ts`), cached as sprites in 16 directions at a few pixel sizes (`soldiers.ts`).
  - Figure count follows strength: 12 per regiment in small battles, 10 at 15v15, 8 at 25v25, up to 6 more when zoomed in, and 6 with reduced effects. A regiment that is still alive always shows at least one figure.
  - Layout follows formation: lines are two ranks deep (pikes three), columns two files wide, squares face outwards, batteries show the gun with its crew behind.
  - The blue army wears blue coats with cream facings and the red army red coats, so the two never share a colour. Regimental standards in the army colour mark ownership at a distance, and a faint ground tint stays under each block.
- **Event-driven poses.** Figures only animate what the simulation reported: marching legs while a regiment moved in the last 1.5 s; front-rank firing poses and muzzle flashes for 1.2 s after a volley, arrows or cannon; lunges in melee (clash, charge or bayonet hit); flinching when the regiment took casualties; scattering when routing; gun recoil. Fallen soldiers replace the old casualty marks.
- **Natural terrain.** Woods and marsh are irregular, softly shadowed shapes with tree crowns or reeds, faded towards the edge instead of filled ovals. Roads are meandering packed-earth tracks with ruts. Every shape is clipped to the authoritative terrain ellipse from `terrain.ts`, so the art never suggests cover or roads where the rules don't apply. A faint dashed line still shows the exact boundary.
- **No more empty margins.** The dark letterbox beside the field (wide screens) and above and below it (portrait phones) now shows a dimmed continuation of the ground, so the battlefield reads as a map on a table rather than a box floating in black. The field keeps its brass edge.
- **Less clutter.** The type icon over each regiment only shows when figures are too small to recognise (and always while routing); the formation glyph only shows for column, square or a pending change; morale bars are thinner. Objective labels keep a readable on-screen size at every zoom.

## Captures

`node scripts/capture-phase40b-graphics.mjs [outdir]` from `web/`, against the Vite dev server on :5199. It plays real quick battles on Playwright's clock (speed 2×). The engagement shots send the whole army at the objective one second in.

| File | What it shows |
| --- | --- |
| `field-15-1920.png` | 15v15 full field at 1920×1080, 14 s in |
| `engagement-15-zoom.png` | 15v15 clash at the crossroads, zoomed |
| `engagement-8-zoom.png` | 8v8 clash, close zoom |
| `field-25-1920.png` | 25v25 full field during the fight |
| `field-8-1280.png` | 1280×720 |
| `field-8-mobile.png` | 390×844 portrait (margins filled) |
| `selected-8-zoom.png` | Whole army selected: selection rings stay clear over figures |

`before-m6/` holds the same captures from the M5 renderer. The before-and-after captures come from separate real-time runs, so casualty counts can differ by a few men. The order is issued against the wall clock, not by the renderer.

## Performance

`node scripts/benchmark-battlefield.mjs <label>` from `web/` runs real-time quick battles at 1920×1080, DPR 1, speed 2×, for 8 s each. It records the canvas paint time (`window.__echelonPaintTimes`, a hook in `Battle.tsx` that only collects when the array exists) and rAF frame intervals. The test machine was headless Chromium on Windows.

| Battle | Paint p95 before | Paint p95 after | Paint median after | FPS before → after |
| --- | --- | --- | --- | --- |
| 4v4 | 0.7 ms | 1.0 ms | 0.5 ms | 59.9 → 60.0 |
| 8v8 | 1.0 ms | 1.3 ms | 0.7 ms | 59.9 → 60.1 |
| 15v15 | 1.1 ms | 1.9 ms | 1.0 ms | 59.4 → 59.4 |
| 25v25 | 1.4 ms | 2.5 ms | 1.3 ms | 59.6 → 57.0 |
| 25v25 zoomed (2.4×) | 2.0 ms | 2.8 ms | 1.5 ms | 44.0 → 53.6 |

The worst paint is under 3 ms, well inside a 16.7 ms frame. Frame-rate differences at 25v25 are within the run-to-run noise of headless Chromium: the zoomed run was faster after the change, the unzoomed one slightly slower (occasional 33 ms frames in both runs). Raw results: `benchmark-before-m6.json` and `benchmark-after-m6.json`.

Costs stay bounded because sprites are drawn from a cache (at most 1,400 tiles), shadows and muzzle flashes are batched into single paths, and the figure budget falls as army size rises.

## Tests

- `soldiers.test.ts`: the figure budget by size, zoom and reduced effects; strength-to-figure counts (monotonic, never zero while alive); slot counts and centring; lines wider than deep and columns deeper than wide; extra zoom figures deepen the line instead of widening it; squares face outwards; gun and crew; direction wrapping; sprite cache sizes; no red on the blue uniform.
- `terrain-art.test.ts`: every road track point lies inside its ellipse for the fixed maps and generated battlefields at all sizes; tracks follow the long axis and are deterministic.
- `phase40.spec.ts` "terrain detail is stable" still compares canvas pixels across reloads.

## Limits

- At the full-field zoom of a 25v25 battle, figures are about 8 px tall: blocks read as regiments, not as individual soldiers. Zoom in for detail.
- Multiplayer shares the same painter, so it gets the figures too, but its HUD is still separate (M7).
- The figures are flat sprites from one shared model; there are no per-faction headgear or cavalry variants beyond horse colour.
