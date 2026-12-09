# Echelon design system

The single reference for how player-facing Echelon screens look. `DESIGN.md` describes the intent; this file describes the implementation. If a route needs something this file does not offer, add it here and to `web/src/command-ui.css` instead of styling it locally.

## Where things live

| File | Owns |
| --- | --- |
| `web/src/command-ui.css` | `@font-face`, every colour, type, spacing and control token, and the shared components below. Imported first by every entry point. |
| `web/src/headquarters.css` | Main-site shell: the site header, the historical dialog (`.war-dialog`), footer, replay archive. Also the legacy `--hq-*` aliases. |
| Route stylesheets (`launch.css`, `research40b.css`, `gameplay/*.css`, `multiplayer/online.css`, …) | Layout for one route only. They use tokens and must not redefine them. |
| `web/experimental/battlefield/style.css` | The standalone Tournament Arena page. Since M7 it starts with `@import "../../src/command-ui.css"` (this resolves in both the Vite unified build and `serve.mjs`), so it shares the tokens, fonts and buttons. The file holds the Arena layout only: wood masthead, parchment ledgers, ink tables and the wood-and-brass theatre frame. |

`web/src/designSystem.test.ts` enforces the rules marked **(tested)** below.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--command-ink` | `#191B1B` charcoal | Page background |
| `--command-panel` | `#28221C` dark wood | Headers, frames, command table |
| `--command-raised` | `#3A3025` | Raised wood controls |
| `--command-paper` | `#D6BF91` aged parchment | Standard buttons, ledgers, dialogs |
| `--command-paper-light` | `#E7D4AC` light parchment | Primary buttons, text on wood |
| `--command-paper-weathered` | `#B6A17D` | Secondary buttons, disabled paper |
| `--command-text` | `#382C21` dark ink | Text on parchment |
| `--command-muted` | `#645039` | Secondary text on parchment |
| `--command-brass` / `-bright` | `#9B8153` / `#D6B66E` | Rules, focus, active navigation |
| `--command-burgundy` | `#763D35` wax | Selected and stamped states only |
| `--command-iron` | `#3B3D3B` | Icon-button bodies |
| `--command-friendly` / `-opposing` | `#739DBE` / `#B96A57` | Army ownership (always paired with a shape or label) |
| `--space-1` … `--space-6` | 4, 8, 12, 16, 24, 32 px | Spacing |
| `--control-height` (`-small`, `-large`) | 44 (36, 56) px | Hit targets. 44 px is the default minimum. |

Each `--command-*`, `--hq-*` and `--font-*` token is defined exactly once across `web/src` **(tested)**.

## Typography

Two self-hosted OFL families, nothing else **(tested)**:

- **Display:** Cormorant Garamond (variable 300–700), `var(--font-display)`. Use it for titles, headings, menu labels, navigation and parchment buttons.
- **Body:** Source Sans 3 (variable 200–900), `var(--font-body)`. Use it for instructions, statistics and dense content. Use `font-variant-numeric: tabular-nums` for tables.

Files and licences are in `web/public/fonts/` (`OFL-CormorantGaramond.txt`, `OFL-SourceSans3.txt`). No page loads Google Fonts **(tested)**. Stylesheets name families only through the two tokens **(tested)**. Canvas text uses the same two family names **(tested)**. Cormorant needs `lining-nums` for figures, and `command-ui.css` sets it on headings and body.

## Components

| Class | What it is |
| --- | --- |
| `.parchment-button` | Standard text action: aged paper with fibres, a torn `clip-path` edge, an inset printed rule, and dark ink. Has hover-lift, press, and the brass `:focus-visible` ring (the ring is drawn outside the clipped paper). |
| `.parchment-button-primary` | Brighter paper with a double printed rule. Use one per view. |
| `.parchment-button-secondary` | Weathered, muted paper |
| `.parchment-button-small` / `-large` | 36 px / 56 px variants |
| Selected state | `aria-pressed="true"`, `aria-current="page"` or `"step"`, `aria-selected="true"`, or `.is-selected`. Draws a wax-burgundy rule. Use ARIA rather than the class wherever it applies. |
| Disabled state | `:disabled` or `aria-disabled="true"`. Weathered, desaturated paper, no shadow, faded ink `#4A3F33` (still legible). |
| `.command-button` | Legacy alias of `.parchment-button`, kept for existing markup |
| `.brass-icon-button` | Square engraved-brass icon control for the battle HUD. Must have an `aria-label` and a tooltip. |
| `.ink-link` | Quiet underlined text action on wood |
| `.command-eyebrow` | Small uppercase label above a heading |
| `.parchment-notice` | Temporary paper notice |
| `.historical-tabs` | Tab row of parchment buttons |
| `.war-dialog` / `.historical-dialog` | Parchment modal on a dark backdrop. Defined only in `headquarters.css` **(tested)**. |
| `.site-header` + `.site-wordmark` | Main-site header: the title-case brass "Echelon" wordmark, matching `.field-brand`, `.field-home-brand` and the Arena masthead (a link to `./` that returns home), then Play, Multiplayer, AI Arena, Replays and Research. The active item carries `aria-current="page"`. Defined only in `headquarters.css` **(tested)**. |
| `.interface-mode-setting` | Simple / Commander radio choice on paper slips (`InterfaceModeSetting.tsx`). The compact `InterfaceModeToggle` is a pressed-state button for menus. |

### Muster (Custom Battle recruitment)

All in `web/src/gameplay/recruitment.css`, scoped under `.muster`. Components are in `web/src/gameplay/RecruitmentParts.tsx`; pure rules (class grouping, block reasons, auto-complete, undo history, terrain features) are in `web/src/gameplay/recruitment.ts`.

| Class | What it is |
| --- | --- |
| `.muster-steps` | The three stage buttons: Battlefield, Recruit, Review & deploy. The current stage uses `aria-current="step"`. |
| `.battlefield-choice` | Illustrated map card: real `BattlefieldPreview` drawn from the authoritative terrain, plus name, one-line description and terrain tags with their effect. |
| `.muster-segments` | Segmented choice (Army size, Opponent, Victory condition) using `aria-pressed`. |
| `.muster-unit` | Regiment card: portrait, class icon, wax cost seal (`.muster-cost`), role, four stats, Recruit button and a collapsed Details panel (open by default in Commander Mode). A blocked card keeps its button pressable with `aria-disabled="true"` and shows the reason (`.muster-block`), so pressing it explains the block instead of doing nothing. |
| `.muster-ledger` | The always-visible army ledger on dark wood: treasury bar, regiments/artillery/men allowances, numbered slots (select to replace, × to remove), Undo / Auto-complete / Clear, presets, and Review army. |
| `.muster-review` | Order of battle: your army, the battlefield with victory and deployment notes, the enemy army, and exactly one Deploy Army button. |
| `.muster-challenge-note` | A shared-challenge dispatch shown above every stage. |

Multiplayer (`web/src/multiplayer/`) reuses the muster and battle styles. `online.css` only covers the multiplayer landing, lobby seats and field cards, and must not import `gameplay/field.css`, which holds global button rules.

M4 removed `recruitment40b.css` and every recruitment rule from `player.css`, and rewrote `battle-selection.css` to use the shared parchment buttons instead of its own button rules.

### Battle HUD and after-action report

All in `web/src/gameplay/battle.css`, scoped under `.field-battle` and `.field-report`. M5 deleted `battle40b.css`, cut `player.css` to its broad `:where()` defaults (11 lines) and cut `field.css` to page globals, paper panels, hints, tables and presets. Pure HUD logic (clock, regiment status, temporary notices, key moments, casualties, survival) is in `web/src/gameplay/battle-hud.ts`.

| Class | What it is |
| --- | --- |
| `.field-hud` | Top bar, 48 px (44 px on short screens). Left: wordmark and Menu. Centre: battle name, clock and objective progress. Right: Help (brass icon), Play/Pause, speed, View. Experimental-rules notes live inside Menu, not on the bar. |
| `.battle-command-deck` | Bottom table, 148 px (112 px under 800 px tall). Holds the regiment inspection, the order bar and the roster. The battlefield keeps at least 78% of the screen at 1920×1080 and 1280×720. |
| `.battle-regiment` | Regiment card: portrait, class icon, division number, a status chip with tone (`data-tone`: moving, engaged, warning, danger, muted) and strength on the portrait, then name and fixed-height bars for fit men, morale, ammunition and (Commander) reload. Hover and selection use brass. Wide cards are portrait-shaped; on short screens they turn sideways (portrait left); at 25 regiments, and on phones, the status chip collapses to its colour mark. The full status is always in the card's title and accessible name. |
| `.field-notices` | Temporary notices at the top of the field (`aria-live="polite"`). They replace the permanent dispatch panel; the full log stays under Menu → Log. |
| `.battle-minimap-frame` | Brass-framed minimap at the lower right. Click to recentre; Hide map / Show map collapses it. |
| `.after-action` | After-action report: outcome banner, Rematch / Change army / Watch Replay / Home, one ledger per army, key moments, downloads and share link, and the full regiment ledger folded under a disclosure. |

**Simple and Commander Mode.** Read the preference with `useInterfaceMode()` from `web/src/interfaceMode.ts`. The mode controls presentation only. Simple Mode moves advanced controls into an accessible menu; it never removes them. Never pass the mode to the simulation, validators, replays or the multiplayer server.

Reduced motion (`prefers-reduced-motion`) removes the lift and press transforms. Forced-colours mode replaces the paper with system colours and keeps the borders.

### Battlefield art (canvas)

The battle canvas is painted by `paint()` in `web/src/gameplay/map.ts` for single-player, replays and multiplayer. Details: [phase40b/graphics/README.md](phase40b/graphics/README.md).

- **Regiments are soldiers, not boxes.** Figures come from `soldiers.ts` (figure budget, formation slots, sprite cache) and `soldier-model.ts` (the shared soldier model, also used by the experimental Arena). Ownership: blue coats with cream facings against red coats, standards in the army colour, a faint ground tint under each block.
- **Animate only what happened.** Poses read recent simulation events (volleys, melee, casualties, movement, routing). Never invent combat on the canvas.
- **Terrain art stays inside the rules.** Woods, marsh and roads are clipped to the authoritative ellipse from `terrain.ts`; pure geometry for this lives in `terrain-art.ts`. Terrain must stay deterministic for the same battlefield.
- **Overlays stay quiet.** Show type icons only when figures are too small to read; keep text a readable on-screen size at every zoom; selection, orders and targeting use the light brass stroke.
- **No black margins.** Space around the field shows dimmed ground.

### Research headquarters

`research40b.css` lays out the AI Overview, Arena, Head to head, Research Lab and Model registry views. The view tabs and the Live/Recorded switch are plain `.parchment-button-small` controls: secondary paper when unselected, `aria-pressed="true"` when selected (see `tabClass` in `ResearchLab.tsx`). M7 deleted the three conflicting tab and Arena-button rule sets from `researchLab.css`, `headquarters.css` and `research40b.css`. Those rules had made the unselected "Recorded battles" tab dark ink on charcoal.

## Navigation rules

- Every screen has the wordmark at the upper left, and it returns home. Field Command uses `.field-brand` (draft) and `.field-home-brand` (battle).
- The main site keeps its URL in step with the screen (`web/src/navigation.ts`), so Back and Forward move between Home, Replays, Research and the legacy simulators without leaving Echelon. The URLs are:
  - `?view=replays`
  - `?view=lab&tab=overview|arena|experiments`
  - `?view=legacy`
- Leaving an unfinished battle asks first. The in-app path uses the "Leave the battlefield?" dialog. Browser Back, closing the tab or typing a new address triggers the browser's own prompt (`web/src/gameplay/leaveGuard.ts`).

## Rules for route stylesheets

1. Use tokens. Do not introduce new hex values when a token fits.
2. Do not restyle `.parchment-button`. When a route needs a blanket button style, exclude it with `:not(.parchment-button)`.
3. Wrap broad defaults in `:where()`, so they lose to components and route rules (see `gameplay/player.css`).
4. Do not add a stylesheet that overrides an older one. Edit or delete the older rule.
5. Before deleting legacy CSS, check that the class is referenced by any source file. The M2 audit removed 170 unreferenced rules this way.
