# Workstream F — Imperial UI

Branch `feat/ws-f-imperial-ui` (from `origin/main` eb2b527). Art specification: the approved mockups in [docs/design-references](../design-references). Design rules: [DESIGN.md](../../DESIGN.md); tokens and components: [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md).

## M-F1 — design system, homepage, global header

Delivered:

- **Tokens and materials** (`web/src/command-ui.css`): wood/charcoal/crimson/gold/brass/parchment/ink palette, procedural textures, `--plate-face`, `--brass-rim`, `--paper-edge`. Legacy `.parchment-button` / `.command-button` now share the Imperial material, so untouched routes inherit it without per-phase override files.
- **Type**: Cinzel (display) and EB Garamond (text), self-hosted OFL with licences and HTML preloads. Source Sans 3 and the variable Cormorant were removed; the static Cormorant 700 file stays only for the historical promo scripts.
- **Components** (`web/src/imperial/`): `ImperialHeader`, `ImperialWordmark`, `ImperialButton`, `ParchmentButton`, `EngravedIconButton`, `HistoricalPanel`, `ParchmentLedger`, `ImperialDialog`, `MilitaryDispatch`, `RegimentCard`, `FactionStandard`, `PageHeading`, `HistoricalTabs`, `HistoricalInput`, `HistoricalSelect`, `HistoricalSlider`, `HistoricalToggle`; `Crest` (original heraldry), engraved icon set (`Icons.tsx`), scenery SVG (crimson standard, command table, ornament).
- **Homepage** (`LaunchHome.tsx`): composition after `01-homepage.webp`; exact menu PLAY, CAMPAIGN, MULTIPLAYER, AI ARENA, REPLAYS, SETTINGS; no tagline or preview panels. PLAY opens Quick Battle / Custom Battle / Field Training. Illustration = owner-supplied homepage concept art with every baked-in UI element removed (`heroArt.ts`, `DEFAULT_HERO = "owner"`; public-domain Vernet alternate at `/?hero=wagram`), labelled as concept art in About.
- **Global header** on home, Settings, Campaign, Research, Replays, Field Command (recruitment) and Multiplayer. Wordmark links to the relative home (`./`), never a hardcoded host. Leave-confirmation for active battles and unsaved changes. Only working controls (menu music, field manual) on the right; no profile or notifications.
- **New pages**: Settings (`?view=settings`: interface mode, audio, privacy and analytics), Campaign (`?view=campaign`: honestly labelled future vision).
- **Shell**: privacy/feedback dialogs as parchment overlays, wood colophon footer.

### M-F1 rework (after verifier/coordinator rejection of 8af47c0)

- Homepage: owner concept art as default hero; heavier SVG crimson standard (pelmet, folds, bullion fringe, cord and tassel); command table with real wood texture, bevelled edge and painted regiment blocks (hidden when the painting has its own table); clapper icon for Replays; tighter crest/menu rhythm; phone menu centred.
- Interior header: 76 px dark wood + brass, 30 px wordmark, 20 px mixed-case navigation, crimson-plate active state with inset brass frame; folds to Menu below 1180 px.
- Fixed transparent parchment/crimson buttons inside the battle briefing and report (`battle.css` reset), and the misaligned colophon footer links.
- Battle HUD kit (`web/src/imperial/hud/`, documented in DESIGN_SYSTEM.md) for `battlefield-3d` to wire into `Battle.tsx`.

### M-F1 polish (coordinator #144)

- Left drape: procedurally rendered heavy velvet (`scenery/drape.webp`, `web/scripts/build-scenery.py`) with folds, damask, galloon, gold bullion fringe, tie-back cord and three tassels; about 1.7× the previous width and overlapping the hero edge.
- Command table: the owner painting's own inkwell, brass spyglass, map and wax seal lifted above the legibility veil as a pixel-exact cut-out (`HeroArt.tableCut`), so the bottom-left is lit rather than a black void; it occludes the drape.
- Menu plates: deeper, warmer parchment, a heavier cast frame, small brass corners and dark-ink icons; the AI Arena icon is now a trophy cup inside a laurel wreath.
- Crest flanked by two laurel sprays (`LaurelSpray`); the header bar has a thin inner brass rule with small cast corners. Still no profile or notifications.

Assets and provenance: [web/public/imperial/PROVENANCE.md](../../web/public/imperial/PROVENANCE.md). No image-generation tool was available; the default homepage hero is the owner's concept art (UI removed by `web/scripts/build-hero-owner.py`), other illustrations are graded public-domain paintings, textures are procedural (`web/scripts/generate-imperial-textures.py`), heraldry and icons are hand-authored SVG.

Visual QA: `web/scripts/capture-imperial.mjs` captures 1920x1080, 1440x900, 1280x720, phone portrait and phone landscape for any list of routes and reports horizontal overflow.

## M-F2 — remaining routes (authorized)

Recruitment ledger, multiplayer War Council, AI Arena, replays archive, Settings ledger refinement, Research/AI Overview, all remaining routes and a route inventory. One checkpoint commit per page group, each compared with reference 02/04/05/06.

- **Recruitment ledger** (71cf879): wood campaign table, brass-cornered parchment, wax-seal costs. CSS only (`gameplay/recruitment.css`).
- **War Council multiplayer landing** (6eb19be): gilt title, parchment dispatches, crimson "how it works" board. CSS only (`multiplayer/online.css`).
- **AI Arena** (e07ea12): laurelled "AI Arena" heading; wood "Choose the generals" panel with two parchment portrait cards (doctrines from `command_general_v4.py`) around a crimson VS seal; parchment "Battle settings"; laurelled crimson launch. New `LaurelBranch`, icons `shield`/`scales`.
- **Battle archive** (f05e765): laurelled `PageHeading`, wood command strip, and the new `ArchiveLedger`, a parchment register of the four recordings that ship with Echelon, with View replay buttons. It shows no invented match history.
- **Settings ledger**: laurelled heading over the hero painting, ruled index with engraved tab icons, crimson section bands, ruled rows, and a footer with Restore defaults (interface and sound only; analytics consent untouched). Side-by-side comparison sheets are made with `web/scripts/compose-comparison.mjs`.
- Fix for verifier #205 (d94b7ca): the battlefield repaints once the webfonts load; the m8 leave-dialog check is now a contrast ratio.
- **Settings ledger** (1a1410e) and **replays archive toolbar** (2522973): archive toolbar on wood; the Armies column was removed from the archive.
- **Arena and header polish** (4225bb6), **verifier #300 fixes** (609f9b0).
- **Research / AI Overview** (91d7518): generals roster on wood, parchment research record, wood study panels with brass corners. Results are written in words, never as a bare 70/72.
- **Original simulator setup and route inventory** (group 7): `Setup.tsx` rebuilt on `PageHeading`, `HistoricalPanel`, `ImperialButton`, `ParchmentButton` and `.imp-input`; its old colour rules were deleted from `phase12.css` and `style.css`. Route inventory: [docs/design-system/ROUTES.md](../design-system/ROUTES.md).
