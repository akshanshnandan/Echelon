# M8 · Player-first usability review and release candidate

M8 checks the M0–M7 work the way a new player would meet it: every journey in Part 13 of the master prompt, at five viewports, on the unified preview (the build staging runs). It fixes what the review found and measures performance.

> **Caveat.** These are automated browser journeys and screenshots inspected by an agent. They show that the mechanics work and that layouts fit the screen. They do **not** prove the usability targets with real people: "understand the product in five seconds", "issue move and attack orders within thirty seconds of guidance", "share an invitation within thirty seconds". Only real playtests can show that.

## Journeys

All fifteen journeys are automated in [`web/e2e/m8-player-journey.spec.ts`](../../../web/e2e/m8-player-journey.spec.ts). The spec runs against the unified preview (`ECHELON_UNIFIED_PREVIEW_TEST=1`) and in CI.

| # | Journey | Test | Result |
| --- | --- | --- | --- |
| 1 | Homepage to Quick Battle | Quick Battle journey (from home, one click on "Quick Battle") | Pass |
| 2 | Select a formation, issue a move order | Quick Battle journey | Pass |
| 3 | Issue an attack order | Quick Battle journey: the prompt "Choose an enemy formation to attack." appears | Pass |
| 4 | Understand the victory condition | Quick Battle journey: the objective is shown in the top bar | Pass |
| 5 | Complete a battle | Quick Battle journey (fast clock, plays to the result) | Pass |
| 6 | Understand the battle result | Quick Battle journey: the after-action report gives the outcome and the reason | Pass |
| 7 | Recruit a custom army | Custom army test: battlefield → recruit → review → deploy | Pass |
| 8 | Create a multiplayer room | Multiplayer test: create a private room and read the invitation link | Pass |
| 9 | Join from another browser | Multiplayer test: the guest opens the invitation in a second browser context (1280 × 720); both ready; both give orders; fought in real time to the after-action report; verified replay download | Pass |
| 10 | Generate an AI Arena battle | Arena test: generate a match, see the server-verified result, scrub the replay | Pass |
| 11 | Find AI model information | Arena test: AI Overview and Model registry tabs | Pass |
| 12 | Open and inspect the Research Lab | Arena test: Research Lab tab | Pass |
| 13 | Watch a replay | Quick Battle journey ("Watch Replay"), plus the sample replay from the archive | Pass |
| 14 | Return home with the Echelon wordmark | Wordmark test from replays, Research, battle selection, multiplayer and the Arena, plus through the leave dialog during a battle | Pass |
| 15 | Switch between Simple and Commander modes | Custom army test, on the deployed battle screen (switching during a battle is covered by `interface-mode.spec.ts` from M3) | Pass |

Two extra tests cover the leave confirmation and the viewports:
- **Leave confirmation.** The dialog's text and buttons must be legible (measured luminance). Stay keeps the battle. The test checks that the wordmark and "Change army" both ask before they end a live battle. Main Menu uses the same dialog.
- **Viewports.** For each of the five viewports, a sweep of every main surface fails on horizontal overflow or any page error.

## Visual review

[`web/scripts/capture-m8-review.mjs`](../../../web/scripts/capture-m8-review.mjs) captures 18 surfaces at each of five viewports: 1920 × 1080, 1440 × 900, 1280 × 720, 390 × 844 portrait and 844 × 390 landscape. That is 90 screenshots. It also writes [`layout-findings.json`](layout-findings.json), which records horizontal overflow, clipped text, inner scrollers and the fonts in use.

The full-resolution captures (52 MB) are gitignored under `review/`. To regenerate them:

```
ECHELON_BASE_URL=http://127.0.0.1:8791 node web/scripts/capture-m8-review.mjs
```

**Findings after the fixes**
- No page overflows horizontally at any viewport.
- No clipped text and no page errors.
- Every surface uses the two design-system fonts only (Cormorant Garamond and Source Sans 3).
- Two inner scrollers remain. Both are deliberate and listed under known limitations:
  - the phone order bar (512 px of orders in a 379 px bar in Simple mode; 753 px in Commander);
  - the Commander regiment panel at 1280 × 720.

Curated captures, taken after the fixes:

| | |
| --- | --- |
| ![Home 1920](01-home-1920.jpg) | ![Battle selection 1440](02-battle-selection-1440.jpg) |
| ![Leave confirmation](09-leave-confirmation-1440.jpg) | ![After-action report](10-after-action-1440.jpg) |
| ![Multiplayer lobby](17-multiplayer-lobby-1440.jpg) | ![Commander, phone landscape](07-battle-commander-landscape.jpg) |
| ![Battle selection, phone](02-battle-selection-mobile.jpg) | ![Simple mode, phone](07-battle-simple-mobile.jpg) |
| ![Arena, phone](15-arena-mobile.jpg) | |

## Issues found and fixed

| Issue | Fix |
| --- | --- |
| In the leave dialog, "Return to Echelon" was gold text on parchment and barely readable | Battle links outside parchment buttons no longer override the dialog's button styling (`battle.css`) |
| Main Menu → "Draft" during a live battle ended it without asking | A live battle now opens the leave confirmation from the wordmark, Main Menu and the army exit. The label "Draft" became "Change army" |
| Attack mode gave no guidance, unlike Charge and Bayonet | The prompt "Choose an enemy formation to attack." appears |
| The battle selection header had "Research Laboratory" and "Privacy and analytics" instead of the site navigation | Play, Multiplayer, AI Arena, Replays and Research, with the current page marked. Privacy moved to the foot of the page |
| The Arena masthead had its own navigation ("Build", different labels and type) | The same five destinations in the site header style; Play links to the unified Field Command |
| In the unified preview, Play and "Open Field Command replay" opened the production Field Command | They keep `v2preview=1`, so V5 battles and recordings open |
| Mute/Unmute had both a changing label and `aria-pressed`, which screen readers announce in contradiction | Kept the changing label only |
| The home page's "GitHub ↗" link sat lower than its neighbours | Secondary links are aligned inline-flex |
| `ROUTES.md` still listed Arena, Research Lab and replays as pending | Updated |
| CI did not run the journeys | The unified-preview CI step now runs the M8 spec and `recruitment.spec.ts`. The Docker job is unchanged |

There are no rule, engine, protocol, recording or research-data changes.

## Performance

Measured on the owner's development laptop with headless Chromium and local servers, so there is no network latency. Real devices and networks will be slower.

**Page load** (unified preview; generated by [`web/scripts/benchmark-m8.mjs`](../../../web/scripts/benchmark-m8.mjs) into [`performance.json`](performance.json))

| Page | Viewport | First contentful paint | DOM ready | Transfer |
| --- | --- | --- | --- | --- |
| Home | 1440 × 900 | 268 ms | 179 ms | 831 KB |
| Home | 390 × 844 | 120 ms | 67 ms | 831 KB |
| Battle selection | 1440 × 900 | 188 ms | 122 ms | 965 KB |
| Quick Battle | 1440 × 900 | 300 ms | 88 ms | 745 KB |
| Multiplayer | 1440 × 900 | 120 ms | 54 ms | 830 KB |
| AI Arena | 1440 × 900 | 128 ms | 246 ms | 1329 KB |
| Research | 1440 × 900 | 124 ms | 53 ms | 609 KB |

**Battle memory** (15 s observed)

| Battle | JS heap used | DOM nodes | Long tasks (> 50 ms) |
| --- | --- | --- | --- |
| 4v4 | 8.6 MB | 755 | 1 (79 ms) |
| 25v25 | 16.1 MB | 1670 | 2 (max 68 ms) |

**Battlefield rendering** at 1920 × 1080 ([`../graphics/benchmark-m8.json`](../graphics/benchmark-m8.json))

| Battle | Paint median | Paint p95 | fps (M6 → M8) |
| --- | --- | --- | --- |
| 4v4 | 0.5 ms | 1.0 ms | 60.0 → 57.4 |
| 8v8 | 0.9 ms | 2.0 ms | 60.1 → 53.0 |
| 15v15 | 1.3 ms | 2.4 ms | 59.4 → 49.4 |
| 25v25 | 1.6 ms | 2.9 ms | 57.0 → 47.5 |
| 25v25, zoom 2.4× | 1.9 ms | 3.2 ms | 53.6 → 42.4 |

- **The renderer itself is fast.** Paint time is nearly the same as in M6, and well inside the 16.7 ms frame budget.
- **No renderer code changed after M6.** M7 and M8 touched only HUD markup and CSS.
- **The lower fps is probably the machine, not the renderer.** The benchmark ran on the Vite dev server, with four local servers running and frame pacing in headless Chromium.
- **Field Command's own tests disagree with the benchmark.** In the same session, the e2e frame probes measured 60 fps (p95 16.8 ms) for a 4v4 and 59.5 fps (p95 16.7 ms) for a 15v15.
- Re-check on a quiet machine and on a real mid-range phone before claiming headroom.

**Bundles**

| Build | Total | gzip | Notes |
| --- | --- | --- | --- |
| Production (`dist`) | 1046 KB | 325 KB | Largest chunk 355 KB |
| Unified preview | 2103 KB | 490 KB | The Arena chunk is 1043 KB (160 KB gzip). It loads only on the Arena page |

## Verification

| Check | Result |
| --- | --- |
| `build`, `build:unified-preview`, `build:online` | Succeeded |
| Vitest | 189/189 |
| pytest | 194 passed, 1 skipped |
| Production e2e | 35 passed, 25 skipped (unified-only or opt-in, including the 11 M8 tests) |
| Unified preview e2e (unified-preview, phase40, interface-mode, recruitment, m8-player-journey) | 31/31 |
| Legacy Field Command (`playwright.field.config.ts`) | 16/16 |

## Known limitations

**Layout**
- On phones the order bar scrolls sideways (Simple mode fits 4 of about 5 orders; Commander shows more).
- In Commander mode the regiment inspection panel scrolls vertically at 1280 × 720.
- At 1920 × 1080 the multiplayer "Start match" button sits just below the fold, under the field cards.

**Styling**
- On the battle selection page, the "Saved armies", "Battle challenges" and "Replay import" disclosures are plain bordered boxes, not parchment buttons.
- The home background shows a faint seam near x ≈ 1090 at 1920 px wide (image and gradient edge). It was investigated but not fixed.
- The legacy simulators (`?view=legacy`) keep their teal buttons.

**Multiplayer**
- Multiplayer polls the server every 200 ms in battle; there is no WebSocket yet.
- Rooms live in memory, so a server restart or redeploy ends open rooms.
- One server instance only.

**Performance and testing**
- The Arena chunk is about 1 MB.
- The fps figures above need confirmation on a quiet machine and real devices.
- `research.spec.ts` runs against the production build only.
- No product-wide audit of network-error states.
- Human usability is unproven.

## Staging verdict

**Ready for staging, pending owner approval.**
- All journeys pass on the unified preview and every suite is green.
- No known blocking defect.

The steps for deploying, with rollback and a smoke test, are in [`docs/PARALLEL_DEVELOPMENT.md`](../../PARALLEL_DEVELOPMENT.md) (section "Getting the RC to players") and [`docs/phase39b/README.md`](../../phase39b/README.md). Production (`main`) is untouched.
