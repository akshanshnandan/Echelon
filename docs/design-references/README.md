# Echelon design references (Operation Imperial)

These images are the approved **art direction** for the Imperial UI (workstream F), the 3D battlefield HUD (workstream A) and trailer art (cinematic studio). They are mockups, not screenshots of the product.

- Committed copies here are optimized (WebP, at most 1600 px wide) and **redacted**: account names have been blurred.
- Untouched originals are kept **outside git** in `C:\Users\aksha\Desktop\Echelon-design-references\originals\`, with the same canonical names and the original extension.

## Rules (read before using any reference)

1. **Art direction, not functionality.** Mockups define composition, hierarchy, palette, materials, typography, ornament, buttons and atmosphere. They do not define features. Build real components with real text. Never use a whole mockup as a page background with invisible hit areas.
2. **Fictional data is not product data.** Ratings (1,842), records (70–22), win rates (76.1%), "1,286 players online", "32 matches in progress", player levels ("General Lv. 12"), profiles, avatars, notifications, match history, ranked play, leaderboards, difficulty tiers and dated replay lists are all invented. Never show them as working features. Omit them, disable them with an explanation, or label them as a future concept.
3. **Excluded elements.**
   - The tagline **"THE BATTLEFIELD IS EVOLVING"** (on the composite sheet) must not be used.
   - The **design-system strip** and the **preview panels** (Battle HUD, Recruitment Ledger, Multiplayer Lobby, AI Arena thumbnails) on the composite sheet are excluded from the homepage. The homepage has no preview panels and no duplicate PLAY button.
   - *Amendment (coordinator #264):* the design-system strip is committed separately as [`08-design-system-strip-from-01b.webp`](08-design-system-strip-from-01b.webp). Use it **only** as a token and style reference: colour roles, button states, icon set and serif typography. It is never page content. Do not render a palette, button-state or iconography strip on any page. Likewise, the 01b Battle HUD panel is a style reference for the HUD (workstream A), not a layout to copy pixel for pixel.
4. **Original assets only.** Reproduce the *style* with original or permissively licensed art (documented provenance). Do not trace or crop the mockups into the product.
5. **Privacy.** Committed copies must not show personal names, emails or account details. Blur them before committing any new reference.

## Mapping

| Canonical | Committed copy | Original filename (source) | Status |
| --- | --- | --- | --- |
| 01 homepage | [`01-homepage.webp`](01-homepage.webp) | `Echelon_ Sunset Over the Battlefield.png` (Echelon-phase40b `docs/design-references/`) | ✅ primary |
| 01b homepage composite sheet | [`01b-homepage-composite-sheet.webp`](01b-homepage-composite-sheet.webp) | `Screenshot 2026-12-09 090543.png` (Pictures\Screenshots; phone screenshot of a mockup sheet) | ✅ supplementary, cropped and redacted |
| 02 multiplayer | [`02-multiplayer.webp`](02-multiplayer.webp) | `Echelon Multiplayer Battle Command UI.png` | ✅ redacted |
| 03 campaign | — | not found | ❌ missing |
| 04 AI arena | [`04-ai-arena.webp`](04-ai-arena.webp) | `Echelon AI Arena Command Screen.png` | ✅ redacted |
| 05 replays | [`05-replays.webp`](05-replays.webp) | `Echelon Replays_ Battles of Empire-1.png` | ✅ |
| 06 settings | [`06-settings.webp`](06-settings.webp) | `Echelon Antique Battle Settings-2.png` | ✅ |
| 07 battle HUD | — | no dedicated mockup; only a thumbnail panel on 01b | ❌ missing |
| 08 design system (strip) | [`08-design-system-strip-from-01b.webp`](08-design-system-strip-from-01b.webp) | crop of the bottom strip of `Screenshot 2026-12-09 090543.png` (original `01b-homepage-composite-sheet.png`, box x 186–1152, y 632–714, native 966×82 px, not upscaled) | ⚠️ partial: style tokens only; no full design-system mockup |
| 09 vision trailer | — | not found | ❌ missing |

Searched: `Echelon-phase40b/docs/design-references`, the `docs/` folder of every `Echelon-*` worktree, `Downloads` (the `IMG_50xx` and `unnamed*` files are personal photos, not references) and recent `Pictures\Screenshots` (only `090543` is an Echelon mockup).

## What each reference defines

All references share one palette and one set of materials:

- **Palette:** near-black brown wood (about #21150F) and charcoal (#171310); deep crimson (#701D18, dark #45120F); antique gold and brass (#C8A05C, #A68143); parchment (#D8BC88, light #EAD4AB); dark ink (#39271B). Muted green for "Victory" and brick red for "Defeat". Golden-hour sky: amber, rose and slate cloud.
- **Materials:** dark polished wood header bars with thin brass rules; aged brass corner brackets; crimson leather or velvet for primary actions and active nav; real parchment panels with fibre, worn edges and inset shading; dark ink lettering; restrained engraved line art (cannons, cavalry, soldiers) inside parchment.
- **Typography:** one classical high-contrast serif for everything. Display titles are set in gold capitals with laurel flourishes (ECHELON, MULTIPLAYER, AI ARENA, REPLAYS, SETTINGS). Body text is dark ink serif on parchment, or light parchment serif on wood. There is no sans-serif.

### 01 homepage
- **Composition:** a thin dark wood and brass utility bar at the top (small wordmark left; utility controls right). A large gold ECHELON logo with an eagle and laurel sits upper-left, with a vertical menu beneath it. PLAY is a dominant crimson-leather button with brass frame and crossed sabres; CAMPAIGN, MULTIPLAYER, AI ARENA, REPLAYS and SETTINGS are parchment plaques, each with one engraved icon and centred ink capitals. A general with a spyglass and crimson cape stands centre-right, with a regiment and a crimson eagle standard. A golden-hour battlefield fills the right: distant fortress, smoke, massed formations, cavalry. A crimson banner with gold tassels hangs at the left edge. A foreground command table holds a brass telescope, a map and a wax seal.
- **Controls:** the vertical menu only. No tagline and no preview panels.
- **Note:** the mockup's Profile and Notifications controls are not product features; show only controls that work.

### 01b homepage composite sheet (supplementary)
- An earlier sheet with the same homepage art, a different menu (How to Play, Community) and side preview panels. Use it **only** for small details: header icon spacing, the shape of the unit-card portrait and the brass-framed minimap corner. The tagline and preview panels are excluded from the homepage (rule 3). The committed copy is cropped above the design-system strip (see 08) and has the host names blurred.

### 08 design-system strip (from 01b)
- **Contents, left to right:**
  - COLOR PALETTE: six textured swatches named Primary (crimson), Surface (dark wood brown), Parchment, Military (olive green), Accent (slate blue) and Brass.
  - BUTTON STYLES: four states of one brass-framed plaque with clipped corners. Primary is crimson leather, Secondary parchment, Hover bright gold-brass, and Disabled grey-brown with faded lettering.
  - ICONOGRAPHY (CONSISTENT): single-colour gold line icons for crossed sabres, a group of people, a gear, a trophy in laurel, a tower, a cannon and an open book.
  - TYPOGRAPHY: a large serif "Aa" (the strip's label is cut off at the right edge; the source showed an "EB … Serif" family described as historical, legible and authoritative).
- **Use for:** naming colour roles (add *Military* and *Accent* to the shared palette), the four button states, a consistent gold line-icon style and one serif family.
- **Do not:** eyedropper exact colours from it. It comes from a phone screenshot, so it is darkened and compressed. Use the palette hex values above as the starting point. Never show the strip itself on a page (rule 3).
- **Cropped out:** two phone UI overlays (an "Edit" button and a share icon) and the left "SYSTEM" label.

### 02 multiplayer
- **Composition:** a full-width wood header with crest and wordmark left, centred text nav (Home, Play, Multiplayer, AI Arena, Replays, Learn), and a restrained crimson active tab with brass edges. The page title is gold capitals under a crossed-sabre laurel. There are two large parchment cards with engraved vignettes (trophy; crossed flags over a cannon scene), a long crimson "FIND MATCH" call to action with brass end caps, and a dark crimson side panel with a portrait medallion and a stat ledger.
- **Defines:** the card material, the hierarchy (two choices and one primary action), and the stat-ledger row style (icon, label, right-aligned number, thin rules).
- **Fictional:** ranked play, rating, record, win rate, player and match counts, and the profile. None of these exist; do not present them as working.

### 04 AI arena
- **Composition:** a header with the active tab as a crimson banner tab with a brass drop point. A gold title with a subtitle sits over the battlefield sky. A wood-framed panel holds portrait cards for the generals (selected state = gold frame), a parchment dossier (Doctrine, Strengths, Weaknesses) with an engraved sketch, scenario cards with painted thumbnails and carousel arrows, a settings ledger of segmented parchment buttons (selected = crimson), a match-history ledger, and a large crimson START BATTLE button with a laurel frame.
- **Defines:** the general portrait card, the dossier layout, segmented controls, carousel arrows and pagination dots.
- **Fictional:** the four doctrine generals as shown, the difficulty tiers, match history and the account menu. Map these to the real Arena opponents and options.

### 05 replays
- **Composition:** an uppercase serif nav with a crimson ribbon active tab. A gold title with a cannon emblem sits above a large parchment ledger in a brass-cornered wood frame, with a dark filter bar above it (search field and three selects). Each row has a painted thumbnail, the battle name with an italic location, the date and time, faction flags "vs", a result badge (green Victory or red Defeat) and a crimson VIEW REPLAY button.
- **Defines:** the ledger table pattern, the filter inputs and selects, the result badges and the row rhythm.
- **Fictional:** the named historical battles, dates and outcomes. Real replays come from real recordings.

### 06 settings
- **Composition:** a parchment dialog in a brass-cornered wood frame, with a vertical tab list on the left (Audio, Graphics, Controls, Accessibility, Account; active = crimson). The content area has a crimson section header with an engraved cavalry scene. Labelled sliders have crimson fill, brass knobs and a percentage on the right; On/Off segmented toggles; Restore Defaults, Cancel and Save Changes buttons in the footer (primary = crimson). The background has a lantern, a bicorne hat, a sabre and a map.
- **Defines:** the slider, the toggle, the vertical tabs and the dialog footer pattern.
- **Fictional:** the Voice volume and Account tab. Include only the settings that exist.

## Missing references

The 03 campaign, 07 battle HUD and 09 vision trailer references were not found. For 08 design system there is only the 01b strip (above), not a full sheet. Until the owner supplies them:

- **Campaign:** extend the shared palette and materials (parchment map, ink borders, brass), labelled as a future vision.
- **Battle HUD:** compact wood and brass bars and the unit-card portrait style (01b), with tactical information first.
- **Design system:** derive it from the shared palette and materials above, plus the 08 strip's colour roles, button states and icon style.
- **Vision trailer:** use 01 homepage as the art reference.
