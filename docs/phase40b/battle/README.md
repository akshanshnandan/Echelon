# Battle HUD and after-action report (M5)

All captures come from real quick battles on the Vite dev server, made by `web/scripts/capture-phase40b-battle.mjs`. The script uses Playwright's clock: it clicks Begin, sets speed 2×, runs 14 s of battle, pauses, and selects regiment 3. No screens are mocked up.

```
cd web
node scripts/capture-phase40b-battle.mjs            # default base http://127.0.0.1:5199
```

| File | What it shows |
| --- | --- |
| `battle-commander-15-1920.png` | 15v15, Commander Mode, 1920×1080 |
| `battle-simple-15-1920.png` | 15v15, Simple Mode, 1920×1080 |
| `battle-commander-25-1920.png` | 25v25, compact regiment cards |
| `battle-commander-15-1280.png` | 15v15 at 1280×720 (horizontal cards) |
| `battle-simple-15-mobile.png` | 390×844 portrait |
| `battle-simple-4-landscape.png` | 844×390 landscape |
| `detail-command-table.png` | Command table crop (1280×800 clip) |
| `battle-menu-1920.png` | Menu open (Log, Report, Draft, sound, Commander Mode) |
| `battle-map-hidden-1920.png` | Minimap collapsed |
| `after-action-1440.png`, `after-action-mobile.png` | After-action report from a real 4v4 played to the end on a fast clock |

`before-m5/` holds the same views captured from the M4 commit (`b869de7`). The M5 before/after video uses them.

## Layout measurements

| Viewport | Command table | Battlefield share |
| --- | --- | --- |
| 1920×1080 | 148 px | 82% |
| 1280×720 | 112 px | 78% |
| 390×844 | — | 75% |
| 844×390 | — | 63% |

The desktop top bar is 50 px.

At 1280×720 the Commander regiment panel scrolls inside its slot (100 px visible of 140 px). Nothing overflows the page.

## Not done in M5

- Wide-screen and portrait letterbox margins were still empty.
- Soldiers were still drawn as small rectangles.
- Terrain patches still sat inside visible ovals.
- The multiplayer battle screen doesn't read the interface mode.

M6 fixed the first three: see [graphics/README.md](../graphics/README.md). The multiplayer HUD is M7 work.
