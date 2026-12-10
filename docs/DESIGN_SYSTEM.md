# Echelon design system

The single reference for how player-facing Echelon screens look. `DESIGN.md` describes the intent; this file describes the implementation. If a route needs something this file does not offer, add it here and to `web/src/command-ui.css` instead of styling it locally.

## Where things live

| File | Owns |
| --- | --- |
| `web/src/command-ui.css` | `@font-face`, every colour, type, spacing, texture and control token, and the legacy shared controls (`.parchment-button`, `.brass-icon-button`, …). Imported first by every entry point. It `@import`s `imperial/imperial.css`, so every page that has the tokens also has the Imperial components. |
| `web/src/imperial/imperial.css` | The Imperial component materials: buttons, global header, panels, ledger, dialog, dispatch, regiment card, tabs, form controls, page shell, homepage, Settings and Campaign layouts. `.imp-header` is defined only here **(tested)**. |
| `web/src/imperial/*.tsx` | The React components (`components.tsx`, `ImperialHeader.tsx`, `Crest.tsx`, `Icons.tsx`, `Scenery.tsx`), destinations and relative URLs (`routes.ts`), and the Settings / Campaign pages. |
| `web/src/headquarters.css` | Main-site shell: the historical dialog (`.war-dialog`), wood colophon footer, privacy/feedback overlay, replay archive. Also the legacy `--hq-*` aliases. |
| Route stylesheets (`research40b.css`, `gameplay/*.css`, `multiplayer/online.css`, …) | Layout for one route only. They use tokens and must not redefine them. |
| `web/experimental/battlefield/style.css` | The standalone Tournament Arena page. Since M7 it starts with `@import "../../src/command-ui.css"` (this resolves in both the Vite unified build and `serve.mjs`), so it shares the tokens, fonts and buttons. The file holds the Arena layout only: wood masthead, parchment ledgers, ink tables and the wood-and-brass theatre frame. |

`web/src/designSystem.test.ts` enforces the rules marked **(tested)** below.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--command-ink` | `#171310` charcoal | Page background |
| `--command-panel` | `#21150F` dark polished wood | Headers, frames, command table |
| `--command-raised` | `#33231A` | Raised wood controls |
| `--command-paper` | `#D8BC88` parchment | Secondary buttons, ledgers, dialogs |
| `--command-paper-light` | `#EAD4AB` light parchment | Inputs, selected tabs, text on wood |
| `--command-paper-weathered` | `#B9A079` | Unselected tabs, disabled paper |
| `--command-text` | `#39271B` dark ink | Text on parchment |
| `--command-muted` | `#6A5038` | Secondary text on parchment |
| `--command-brass` / `-bright` (= `--command-gold`) | `#A68143` / `#C8A05C` | Aged brass frames, antique gold rules and lettering |
| `--command-gold-light` | `#ECD08F` | Gilt lettering on crimson and wood, focus ring |
| `--command-burgundy` / `--command-crimson-dark` | `#701D18` / `#45120F` | Crimson leather: the one primary command, the current location, wax seals |
| `--texture-parchment`, `-parchment-light`, `-crimson`, `-wood`, `-brass` | `/imperial/textures/*.webp` | Material surfaces (procedural, CC0; `web/scripts/generate-imperial-textures.py`) |
| `--paper-fibres`, `--paper-edge`, `--gold-leaf`, `--brass-rim`, `--corner-tl/tr/bl/br` | inline SVG / gradients | Paper fibre noise, torn edge, gilt lettering, brass frame, cast brass corners |
| `--command-iron` | `#3B3D3B` | Icon-button bodies |
| `--command-friendly` / `-opposing` | `#739DBE` / `#B96A57` | Army ownership (always paired with a shape or label) |
| `--space-1` … `--space-6` | 4, 8, 12, 16, 24, 32 px | Spacing |
| `--control-height` (`-small`, `-large`) | 44 (36, 56) px | Hit targets. 44 px is the default minimum. |

Each `--command-*`, `--hq-*` and `--font-*` token is defined exactly once across `web/src` **(tested)**.

## Typography

Two self-hosted OFL families, nothing else **(tested)**:

- **Display:** Cinzel (variable 400–900), `var(--font-display)`. Roman inscriptional capitals for the logo, headings, navigation, menu and button labels. Always uppercase with generous tracking (.06–.14em).
- **Body:** EB Garamond (variable 400–800, roman and italic), `var(--font-body)`. A Garamond text face for instructions, ledgers, statistics and dispatches. Use `font-variant-numeric: lining-nums tabular-nums` in tables. Minimum 1rem; prefer 1.08–1.2rem on parchment.

Files and licences are in `web/public/fonts/` (`OFL-Cinzel.txt`, `OFL-EBGaramond.txt`). `index.html`, `field-command.html` and `multiplayer.html` preload both **(tested)**. No page loads Google Fonts **(tested)**. Stylesheets name families only through the two tokens **(tested)**. Canvas text uses the same two family names **(tested)**.

## Components

| Class | What it is |
| --- | --- |
| `.parchment-button` | Legacy class re-materialised to the Imperial plate: parchment face with fibres inside a polished brass rim (`border-image: var(--brass-rim)`), inset tooled rule, dark ink Cinzel. Hover-lift, press-depress, gold `:focus-visible` ring. New code uses `ParchmentButton`. |
| `.parchment-button-primary` | Crimson leather in brass with gilt lettering (same material as `ImperialButton`). Use one per view. |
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
| `.site-header`, `.recruit-navigation`, `.online-mast` | Removed in Operation Imperial M-F1; replaced everywhere by `ImperialHeader` **(tested: must not reappear)**. |
| `.interface-mode-setting` | Simple / Commander radio choice on paper slips (`InterfaceModeSetting.tsx`). The compact `InterfaceModeToggle` is a pressed-state button for menus. |

### Imperial components (`web/src/imperial/`)

One coherent system (Operation Imperial M-F1). Material rules: brass only frames and corners; crimson leather marks the single primary command and the current location; parchment carries documents and secondary commands; dark ink on parchment and gold on wood/crimson are the only text pairings. No pills, no glows, no bright blue, no gold border around every box, no gradients used as decoration (gradients only model metal and light on a material).

| Component | Class | Use |
| --- | --- | --- |
| `ImperialHeader` | `.imp-header` | The one global header for every interior non-battle page: dark polished wood, brass rule, crest + wordmark left (relative link to the current environment's home), Play, Campaign, Multiplayer, AI Arena, Replays, Research, Settings in the centre (crimson leather + `aria-current="page"` on the active one), only working controls on the right (sound toggle, page-specific extras via `controls`). `variant="home"` is the thin utility bar used on the homepage. `leaveMessage` makes every header link ask "Leave this page?" first (used for unsaved recruitment and open battle rooms). Below 1180 px the centre links fold into a Menu disclosure. Live battles keep their compact HUD instead. |
| `ImperialWordmark` | `.imp-wordmark` | Crest + gilt Cinzel "ECHELON"; accessible name "Echelon home". |
| `ImperialButton` | `.imp-btn.imp-btn--crimson` | Primary command: crimson leather, cast-brass frame, tooled inner rule, gilt lettering. `hero` adds ornate brass corners (homepage PLAY only). Renders `<button>` or, with `href`, `<a>`. |
| `ParchmentButton` | `.imp-btn.imp-btn--parchment` | Secondary command: warm aged parchment with fibres in a brass frame, dark ink lettering. `icon` puts one engraved icon left and keeps the label centred; `compact` is the 40 px size. |
| `EngravedIconButton` | `.imp-icon-btn` | Round brass ring on dark wood for header/HUD utilities. Requires `label` (aria-label + tooltip); `pressed` turns it crimson. |
| `PageHeading` | `.imp-heading` | Eyebrow, gilt Cinzel title, ornament rule, lede. `laurels` sets the title between two upright laurel branches (`LaurelBranch`) and enlarges it; used on the Battle archive. |
| `HistoricalPanel` | `.imp-panel--parchment` / `--wood` | Document or wood panel with cast-brass corners. |
| `ParchmentLedger` | `.imp-ledger` | Ink-ruled table on parchment; optional selectable rows (`aria-selected`, crimson marker). |
| `ArchiveLedger` | `.archive` | The Battle archive register: a wood `HistoricalPanel` holding a parchment `ParchmentLedger` of the recordings that ship with Echelon (Command sample, recorded AI duel, Classic and Expanded samples). Each row has an engraved crimson medallion, title, italic battlefield/opponent line, ruleset, Blue vs Red lozenges and a crimson "View replay" (`aria-label` "View replay: <title>"). Under 760 px rows become stacked entries. It lists only recordings that can really be opened; there is no server match history. |
| `ImperialDialog` | `.imp-dialog` | Native `<dialog>` with a parchment sheet in a brass rim on a dark backdrop. Esc / Close return focus. |
| `MilitaryDispatch` + `WaxSeal` | `.imp-dispatch` | Loose torn-edge note "from the staff" with a wax seal. |
| `NoticeMessage` | `.imp-notice` / `.form-error` | The one alert slip: light parchment with fibres, a crimson leather rule on the left, a pressed crimson seal with a gold exclamation, and dark ink text. `.form-error` is the app-wide alert hook (Replays, Research, Setup, legacy views) and has no other rule anywhere. `.imp-notice--page` centres a page-level failure. Use with `role="alert"`. Request failures without a server explanation read as honest sentences from `requestFailureMessage` (`api.ts`), e.g. "The Echelon server could not be reached. Please try again shortly."; `NoticeMessage` sets the trailing "HTTP 502" in small print (`.imp-notice__code`). Bundled JSON (research records, sample recordings) goes through `readStaticJson`, and damaged shared links read "This shared result link is damaged or incomplete…": never a file path or JSON parser text. A slip alone in a page column, or under the Arena launch, is centred. |
| — | `.imp-wait` | The one waiting line: a brass compass turning once every 6 s (still under reduced motion) beside engraved gold capitals (stacked above the text on phones). Use with `role="status"` (legacy "Preparing command center…", Research "Loading verified research artifacts…"). |
| `RegimentCard` | `.imp-regiment` | Portrait in brass, kind, name, stat lines; `<button>` when selectable. |
| `FactionStandard` | `.imp-standard` | Simplified period-style standards (france, britain, prussia, neutral) used as decorative markers only; they do not claim playable nations or countries. |
| `HistoricalTabs` | `.imp-tabs` | ARIA tablist with arrow/Home/End keys. `orientation="vertical"` is the ledger index (crimson for the open section). Each tab may carry an `icon` (engraved, `aria-hidden`, so the accessible name stays the label). |
| `HistoricalInput`, `HistoricalSelect`, `HistoricalSlider`, `HistoricalToggle` | `.imp-input`, `.imp-select`, `.imp-slider`, `.imp-toggle` | Inset parchment fields, brass slider knob on a crimson-filled track, and a two-segment switch (`role="switch"`) with visible On/Off text. |
| `Icon` | — | Engraved icon set on one 24-unit grid and stroke weight (`iconNames`). `shield` (heater shield with chevron) and `scales` (balance) mark the defensive and balanced doctrines. |
| `Crest`, `OrnamentRule`, `LaurelSpray`, `LaurelBranch`, `CrimsonDrape`, `CommandTable` | — | Original heraldry and decorative scenery layers (`aria-hidden`). `LaurelSpray` is the low spray beside the homepage crest and the Arena launch button; `LaurelBranch` is the upright bracket laurel beside page titles. |

States for every control: hover lifts 1–2 px, press depresses 1 px and deepens the inner shadow, `:focus-visible` draws a 3 px gold ring, disabled desaturates (`grayscale` + darker) without dropping legibility, reduced motion removes transforms, forced colours swap to system colours. Art and licences: `web/public/imperial/PROVENANCE.md`.

### Homepage

`LaunchHome.tsx` + the `.imp-home*` rules. Layers: hero painting (concept art, credited under About), left darkening wash (lighter for the owner painting), the procedurally rendered velvet drape (`scenery/drape.webp`, built by `web/scripts/build-scenery.py`), SVG command-table foreground (hidden when the painting already contains one) or the painting's own table lifted above the veil as a pixel-exact cut-out (`HeroArt.tableCut`, positioned with container units `--u`/`--hx`/`--hy` so it tracks the cover-fitted painting), then the thin header, the gilt crest between two laurel sprays (`LaurelSpray`) over the logo, and the vertical menu (parchment plates on the homepage are a deeper tan with a heavier frame and small brass corners) PLAY (crimson hero) → Campaign → Multiplayer → AI Arena → Replays → Settings. PLAY opens a dialog with Quick Battle (`field-command.html?quick=1`), Custom Battle (`?army=custom`) and optional Field Training (`?training=1`). No tagline, no previews, no second Play. Under 700 px wide the menu centres over the portrait crop; in short landscape it becomes two columns beside the logo.

**Hero variants** (`web/src/imperial/heroArt.ts`). `DEFAULT_HERO = "owner"`: the owner-supplied homepage concept painting with all baked-in UI removed (`hero/PROVENANCE-owner.md`); its own command table is kept, so `bakedTable` hides the SVG table. `/?hero=wagram` previews the public-domain Vernet alternate. Each variant sets `data-hero` on the page root, supplies 1920/1280/portrait WebP sources and the honest About credit. The page never uses a mockup with invisible hit areas: every logo, menu item and control is real HTML.

**Interior header.** 76 px of dark wood with a brass rule (64 px under 460 px). Wordmark 30 px display face; navigation in the body face, weight 500, 20 px, mixed case; the active page is a crimson leather plate with an inset brass frame. The links fold into the Menu disclosure below 1180 px.

### Settings ledger

`imperial/SettingsPage.tsx` + `.imp-settings*` (after reference 06). The approved hero painting stays visible around a laurelled `PageHeading` and one large framed ledger: a ruled index column (`HistoricalTabs` vertical, icons telescope / horn / seal; crimson leather marks the open section), a crimson section band with a faint engraved horsemen crop of the hero, ruled label / control rows, a faint pencil study of the field in the lower right, and a footer strip. Only real preferences appear (interface mode, interface sounds and volume, optional analytics); each is stored as soon as it changes, so there is no Save or Cancel. **Restore defaults** (always live, body face, mixed case) resets the interface mode (`defaultInterfaceMode`) and the sound (`defaultMenuAudio`: off, 30 %) and never touches analytics consent; the status note says so. Under 760 px the index becomes a row of three tabs above a single column.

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

### Battle HUD kit (`web/src/imperial/hud/`)

Imperial-styled presentational components for the live battle HUD, styled only with the shared `--command-*` tokens (plus local `--hud-plate`/`--hud-gap`) in `hud/hud.css`. They hold no game state: the battle screen passes data and callbacks in. `battlefield-3d` owns `Battle.tsx` and wires them in. Dev fixture: `web/hud-kit.html` (dev server only, not a build input).

| Component | Purpose / contract |
| --- | --- |
| `HudBrand` | Compact crest + wordmark (accessible name "Echelon home"); calls `onHome`, which should open `LeaveBattleDialog`. |
| `LeaveBattleDialog` | Native `<dialog>` (`dialogRef`) "Leave the battlefield?" with "Stay in battle" and either `exitLabel` (`onLeaveArmy`) or "Return to Echelon" linking to `homeHref`, which defaults to the relative home (`./`). |
| `HudObjective` | Battle title, clock and objective race (two `<progress>` bars, friendly/opposing). |
| `HudTimeControls` | Help ring, Begin/Pause crimson toggle, speed select. |
| `HudRegimentCard`, `HudRoster` | Illustrated regiment cards (engraved portraits: infantry, grenadier, light, cavalry, artillery), group number, status, strength and morale bars; `aria-pressed` for selection. |
| `CommandBar`, `CommandButton`, `CommandMenu` | Toolbar of engraved command plates (`HudIcon`, 14 icons) with optional `kbd` hints; `CommandMenu` is a `<details>` disclosure for More orders. |
| `MinimapFrame` | Brass-cornered parchment frame around the caller's canvas; keeps `.battle-minimap-frame` and the "Show map"/"Hide map" toggle text. |
| `UnitDetailsPanel` | Parchment dispatch (`region` "Selected regiment") with a stats list and tones good/warn/bad. |
| `BattleHudLayout` | Optional grid shell: top bar, stage, command deck; `clean` hides both bars. Publishes measured band heights as `--hud-top` / `--hud-bottom` (px) for camera insets. |

Covered by `hud/hud.test.tsx`; reduced motion and forced colours are handled in `hud.css`. Layout zones, states, data and acceptance for wiring the kit into the live battle screen: [design-system/HUD_KIT.md](design-system/HUD_KIT.md).

### Battlefield art (canvas)

The battle canvas is painted by `paint()` in `web/src/gameplay/map.ts` for single-player, replays and multiplayer. Details: [phase40b/graphics/README.md](phase40b/graphics/README.md).

- **Regiments are soldiers, not boxes.** Figures come from `soldiers.ts` (figure budget, formation slots, sprite cache) and `soldier-model.ts` (the shared soldier model, also used by the experimental Arena). Ownership: blue coats with cream facings against red coats, standards in the army colour, a faint ground tint under each block.
- **Animate only what happened.** Poses read recent simulation events (volleys, melee, casualties, movement, routing). Never invent combat on the canvas.
- **Terrain art stays inside the rules.** Woods, marsh and roads are clipped to the authoritative ellipse from `terrain.ts`; pure geometry for this lives in `terrain-art.ts`. Terrain must stay deterministic for the same battlefield.
- **Overlays stay quiet.** Show type icons only when figures are too small to read; keep text a readable on-screen size at every zoom; selection, orders and targeting use the light brass stroke.
- **No black margins.** Space around the field shows dimmed ground.

### Research headquarters

`research40b.css` is the one research stylesheet. It lays out the AI Overview, Arena, Head to head, Research Lab and Model registry views over the golden-hour painting (veiled), with a centred gilt heading between two `LaurelBranch` laurels ("AI Arena" on the Arena tab, "Can AI learn to command an army?" elsewhere). The view tabs and the Live/Recorded switch are plain `.parchment-button-small` controls: secondary paper when unselected, `aria-pressed="true"` when selected (see `tabClass` in `ResearchLab.tsx`). Do not restyle their buttons. M7 deleted the three conflicting tab and Arena-button rule sets from `researchLab.css`, `headquarters.css` and `research40b.css`. Those rules had made the unselected "Recorded battles" tab dark ink on charcoal.

**Live AI Arena** (`LiveArena.tsx`). A wood "Choose the generals" panel holds two parchment general cards (`.arena-general--blue/--red`) around a crimson VS seal. Each card has a period-print portrait in a brass rim with an engraved doctrine emblem, "{side} army · programmed/learned general", the name, a one-sentence doctrine and the `select` ("Blue Arena general" / "Red Arena general"). The portraits and doctrines come from `ARENA_GENERAL_ART` (balanced: officer/scales, aggressive: hussar/sabres, defensive: grenadier/shield) and `LEARNED_GENERAL_ART`. The doctrines paraphrase `echelon/command_general_v4.py`; change them with the code, never ahead of it. A parchment "Battle settings" panel holds map, size, rosters and seed, and the crimson "Start live battle" sits between two laurel sprays.

### Battle archive

`App.tsx` replay view + `headquarters.css` (`.app-shell:has(.replay-page)`). The golden-hour painting, veiled behind a laurelled `PageHeading` ("Battle archive"); a wood command strip (`.replay-toolbar`) with Upload JSON replay (crimson), Open Field Command replay and the "Watch a sample battle" disclosure (a parchment menu); then `ArchiveLedger` while no recording is open, or the replay itself once one is.

### Research overview and study panels

`ResearchLab.tsx` + `research40b.css`. The AI Overview dossier is a wood `HistoricalPanel` holding the five generals (period portraits with an engraved emblem; the emblem becomes a small corner seal under 1100 px) beside a parchment `HistoricalPanel` with the findings and a `dl.dossier-record`. Results are always written in words, "70 of 72 (62 of 64 distinct)", never as a bare ratio. The Research Lab, Head to head and Model registry views sit in wood study panels with brass corners (`--corner-size` is set locally, because it is only defined on `.imp-panel`).

### Original simulator setup

`Setup.tsx` (`?view=legacy`, `?challenge=`) + the `.setup-layout` block in `headquarters.css`. A `PageHeading` (eyebrow "Original simulator") over two parchment `HistoricalPanel`s: Rules of engagement and the formation panel. The ruleset group (`.segmented`, Classic / Expanded / Command) is three parchment plates; the chosen one is crimson leather. Fields carry `.imp-input`. Recruit buttons are small crimson squares in brass, Remove is an ink link, Use balanced preset and Copy challenge link are compact `ParchmentButton`s, and Begin battle is the single `ImperialButton`. `phase12.css` keeps only layout for these classes. Under 760 px the plates stack; under 560 px the fields go to one column.

The full list of routes, their headers and their styling state is in [design-system/ROUTES.md](design-system/ROUTES.md).

## Navigation rules

- Every interior non-battle screen opens with `ImperialHeader`; its wordmark returns to the current environment's home with a relative URL (`routes.ts`, never a hardcoded production origin). Battles keep the compact HUD; Field Command's report view keeps `.field-home-brand`.
- The main site keeps its URL in step with the screen (`web/src/navigation.ts`), so Back and Forward move between Home, Campaign, Settings, Replays, Research and the legacy simulators without leaving Echelon. The URLs are:
  - `?view=campaign`, `?view=settings`, `?view=replays`
  - `?view=lab&tab=overview|arena|experiments`
  - `?view=legacy`
- Leaving an unfinished battle asks first. The in-app path uses the "Leave the battlefield?" dialog. Browser Back, closing the tab or typing a new address triggers the browser's own prompt (`web/src/gameplay/leaveGuard.ts`).

## Rules for route stylesheets

1. Use tokens. Do not introduce new hex values when a token fits.
2. Do not restyle `.parchment-button`. When a route needs a blanket button style, exclude it with `:not(.parchment-button)`.
3. Wrap broad defaults in `:where()`, so they lose to components and route rules (see `gameplay/player.css`).
4. Do not add a stylesheet that overrides an older one. Edit or delete the older rule.
5. Before deleting legacy CSS, check that the class is referenced by any source file. The M2 audit removed 170 unreferenced rules this way.
