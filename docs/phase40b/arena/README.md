# M7 · Tournament Arena and research headquarters

## Tournament Arena (`/experimental/battlefield/?arena=v2`)

The pre-M7 screens are in [`before-m7/`](before-m7/). To regenerate, run this from `web/` against the unified preview server:

```
node scripts/capture-phase40b-arena.mjs ../docs/phase40b/arena
```

| Screen | Before | After |
| --- | --- | --- |
| Arena (1920) | ![](before-m7/arena-1920.png) | ![](arena-1920.png) |
| Standings (1920) | ![](before-m7/arena-standings-1920.png) | ![](arena-standings-1920.png) |
| Arena (390 × 844) | ![](before-m7/arena-mobile.png) | ![](arena-mobile.png) |
| Standings (390 × 844) | ![](before-m7/arena-standings-mobile.png) | ![](arena-standings-mobile.png) |

**What changed**
- **Same look as the rest of the game.** The navy dashboard is gone. `style.css` is now one consolidated sheet that imports `src/command-ui.css` for the shared tokens, the two typefaces and the buttons. The page has a dark wood masthead with the brass "Echelon" wordmark, parchment ledger panels, ink tables, paper form fields, and a wood-and-brass frame around the battle theatre.
- **Buttons.** Run match is the primary parchment button. Pause, Export, Cinematic, the showcase buttons and the candidate buttons are parchment buttons. Zoom uses brass icon buttons.
- **Less clutter.** The "Recent development matches" table is folded into a disclosure.
- **Battle backdrop.** The renderer's backdrop changed from blue-grey `#21292a` to dark earth `#241f1a`. This is presentation only; the renderer still just plays recordings.
- The element IDs and the "The V2 Arena" heading that the tests rely on are unchanged.

## Research headquarters (`/?view=lab`, `/?view=replays`, home)

The pre-M7 screens are in [`../research-hq/before-m7/`](../research-hq/before-m7/). To regenerate:

```
node scripts/capture-phase40b-research-hq.mjs ../docs/phase40b/research-hq
```

| Screen | Before | After |
| --- | --- | --- |
| Arena, recorded battles (1440) | ![](../research-hq/before-m7/arena-recorded-1440.png) | ![](../research-hq/arena-recorded-1440.png) |
| Arena, live (1440) | ![](../research-hq/before-m7/arena-live-1440.png) | ![](../research-hq/arena-live-1440.png) |
| Research Lab (1440) | ![](../research-hq/before-m7/research-lab-1440.png) | ![](../research-hq/research-lab-1440.png) |
| AI Overview (390 × 844) | ![](../research-hq/before-m7/overview-mobile.png) | ![](../research-hq/overview-mobile.png) |

**What changed**
- **View tabs are parchment buttons.** The tabs and the Live/Recorded switch use `.parchment-button-small`: muted paper when unselected and `aria-pressed` with the wax rule when selected. Before M7, three stylesheets (`researchLab.css`, `headquarters.css` and `research40b.css`) styled these tabs and contradicted each other, which made the unselected "Recorded battles" tab dark ink on charcoal and impossible to read. All three rule sets were deleted rather than overridden. A design-system test now fails if any stylesheet restyles these tab buttons again.
- **Other actions.** Start live battle is the primary parchment button. Pause/Resume and Download verified recording are small parchment buttons. Open Legacy Simulators is a secondary parchment button; the outlined modern button and its `launch.css` rule are gone.
- **Wordmark.** The header wordmark is now the title-case brass "Echelon" used in battle, recruitment, multiplayer and the Arena. Before, it was spaced uppercase "ECHELON".
- **No data change.** No research figures or artifacts were touched.
