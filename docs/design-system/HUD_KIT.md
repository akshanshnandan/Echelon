# Battle HUD kit: integration spec (draft for `battlefield-3d`)

Status: **agreed** with battlefield-3d (board #411); open questions resolved below. The components already exist in
`web/src/imperial/hud/` (commit 49c32a4, catalogue in [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md#battle-hud-kit-websrcimperialhud)).
This document says how the live battle screen should use them so it matches the art reference.

Ownership: `battlefield-3d` owns `Battle.tsx`, the 3D stage, input, camera, and all state. imperial-ui
owns `hud/BattleHudKit.tsx` and `hud/hud.css` (look, tokens, states). The kit holds no game state and
no rules; nothing here changes the simulation, orders, replays or observation/action encoding.

## Reference

`01b-homepage-composite-sheet.png`, "Battle HUD" panel (top right of the sheet). What we take from it:

- The battlefield fills almost the whole screen. The HUD is two thin bands, never a frame of panels.
- **Top band (dark wood, brass rule beneath):** friendly army plate at the left (dark blue-black
  enamel, small caps label, strength number); objective title and clock centred on a small wood
  cartouche; enemy army plate at the right (crimson). Height about 44 px at 1920x1080.
- **Bottom band:** left, a compact grid of square engraved order plates (3x2); centre, a row of
  illustrated regiment cards with a name plate and a strength bar; right, the minimap in a brass
  frame. The cards are the focal point; orders and map are subordinate.
- Materials: dark polished wood, aged brass rims, parchment name plates, crimson only for enemy and
  for the primary action. No glows, no rounded SaaS cards, no gold border around every element.

Not taken: the 12,400 / 11,980 headcounts and the "Our Army" wording are mock-up copy. Use the real
fit-personnel totals the screen already computes; never show invented numbers.

## Layout zones

| Zone | Kit component | 1920x1080 | 1280x720 | Phone landscape (≤520 px tall) | Phone portrait |
| --- | --- | --- | --- | --- | --- |
| Top left | `HudBrand` + friendly plate (`HudObjective` side `blue`) | 44 px band | 40 px | 34 px; plate shows number only | 40 px; brand crest only |
| Top centre | `HudObjective` title, status, clock, race | cartouche ≤ 520 px | ≤ 420 px | title truncates, clock always visible | second row under the band |
| Top right | enemy plate (side `red`), `HudTimeControls` | | | speed select collapses into View menu | Pause + Help only |
| Bottom left | `CommandBar` + `CommandButton` (3x2), `CommandMenu` for more | 56 px plates | 48 px | 40 px, single row, scrolls inside the bar | 44 px, single row, scrolls |
| Bottom centre | `HudRoster` of `HudRegimentCard` | cards 92x118 | 76x100 | 60 px tall cards, art hidden, name + bars | horizontal scroll strip, 64 px |
| Bottom right | `MinimapFrame` | 200 px square | 160 px | collapsed by default ("Show map") | collapsed by default |
| Floating | `UnitDetailsPanel` | above the roster, left of the minimap; only while a regiment is selected or hovered | same | bottom sheet, dismissible | bottom sheet |
| Modal | `LeaveBattleDialog` | native `<dialog>`, focus trapped, Esc = Stay | | | |

Rules:

- The bands together never take more than 22% of the viewport height at 1920x1080 and 1280x720,
  or 30% on phones. The stage is never covered by a HUD element larger than the details panel.
- `BattleHudLayout clean` hides both bands for a clean view (if the screen offers that toggle); the
  brand and a single "Show HUD" control remain.
- No page scroll during a battle at any viewport; overflow scrolls inside the roster or command bar.
  Where they scroll sideways (≤900 px wide or ≤460 px tall) a sticky wood fade on their right edge is
  the cue that more lies beyond. It is not a mask, so the fixed order sheet is never clipped. Scrollbars
  are thin brass for a mouse and hidden under `pointer: coarse`. Plates size to their word and are never
  squeezed (no "Tactic"). Touch also hides the engraved key caps, since no keyboard is there to use them.
- The details dispatch is a ledger of whole readings that pack side by side behind a faint ink rule.
  They stay at 0.9rem in upright dark ink, with italic notes, and the whole ledger fits the short
  (≤800 px) table without scrolling.
- The global `ImperialHeader` is not shown in a live battle. `HudBrand` replaces it and must open
  `LeaveBattleDialog` (never navigate directly).

## States

| Element | Rest | Hover | Selected / pressed | Disabled | Focus |
| --- | --- | --- | --- | --- | --- |
| Order plate | engraved brass glyph on wood | lifts 1 px, brass brightens | crimson inset rule + `aria-pressed=true` | desaturated, glyph at 45% | 3 px gold outline, offset 2 px |
| Regiment card | parchment name plate, portrait | lift + brass rim brightens; fires `onInspect` | crimson rim, `aria-pressed=true`; group number badge | routed or destroyed: sepia, bars empty, `disabled` | gold outline |
| Enemy card (inspect only) | `data-side=red`, crimson name plate | inspect only | never selectable | n/a | gold outline |
| Minimap | parchment chart in brass frame | n/a | n/a | n/a | toggle has a visible focus ring |

Strength bar: brass fill on dark wood track; below 35% fit it turns crimson. Morale bar: thinner,
parchment fill. Reduced motion removes lift and transitions; forced colours keeps borders and uses
system colours (already in `hud.css`).

## Data the screen passes in

Already typed in `BattleHudKit.tsx`; listed here so the wiring is explicit.

- `HudObjective`: `title`, `status` (Deployment / Battle / Replay), `clock`, `label`/`value`
  (objective mode), `sides` (`{side, label, text, value, max}` x2) or `strength` (`{you, opponent}`).
- `HudTimeControls`: `phase`, `running`, `onBegin`, `onToggle`, `speed`, `speeds`, `onSpeed`, `onHelp`;
  children slot for the View / Graphics menu.
- `HudRegimentCard`: `id`, `name`, `kind`, `side`, `alive`, `total`, `morale` (0..1), `status`,
  `selected`, `hovered`, `group`, `onPick(shift)`, `onInspect(id?)`. Optional `portrait` (an `<img>` of
  the regiment's painted portrait) replaces the engraved silhouette; `tone` (`moving`, `engaged`,
  `warning`, `danger`, `muted`) inks the status line.
- **Order plates.** `CommandBar` is one recessed wood tray with a single brass hairline; each
  `CommandButton` is a carved wood block (bevel, no gilt border). Pressed orders and open menus are
  crimson leather pressed into the tray with a brass inner line. The live roster cards use the same
  wood-block / crimson-selected treatment, so the deck reads as one table. No glows.
- `CommandButton`: `icon` (14 engraved glyphs), `label`, `keys` (shortcut in `aria-keyshortcuts`
  syntax, e.g. `"H"`; also shown as an engraved key cap), `hint` (overrides the visible key cap
  text), `pressed`, `disabled`, `onClick`. Labels must keep the shipped accessible names ("Order",
  "Charge", ...) because e2e tests use them.
- `CommandMenu`: `label`, optional `icon` (same glyph set), `title`, children = more `CommandButton`s.
- `MinimapFrame`: `open`, `onToggle`, children = the existing minimap element (keeps
  `.battle-minimap-frame` and the "Show map" / "Hide map" text).
- **Hook classes (#428).** `HudRegimentCard`, `CommandButton`, `CommandMenu`, `HudObjective` and
  `UnitDetailsPanel` take `className`, which is appended to the kit class. `BattleHudLayout` takes
  `classNames={{root, top, stage, deck}}`. Battle.tsx uses them to keep the e2e and capture hooks
  (`.battle-regiment`, `.battle-command-deck`, `.battle-roster-section`, `.field-hud`, `.field-control`,
  `.field-stage`). `HudRegimentCard` also passes `tone` through as `data-tone`. The legacy
  `battle.css` rules on those hook classes will also match the kit elements. Once the wiring lands,
  imperial-ui removes or adapts the rules that it makes obsolete, so that the kit styling wins
  without specificity overrides.

## Acceptance (for the M-A wiring commit)

1. Screenshots at 1920x1080, 1440x900, 1280x720, 844x390 and 390x844 in deploy and battle phases,
   side by side with the reference panel. It must not read as a dashboard: two bands, battlefield
   dominant.
2. Existing battle e2e (field-command config, unified preview, two-browser) pass without renaming
   accessible names; `hud.test.tsx` and `designSystem.test.ts` stay green.
3. No new colour literals or fonts outside `hud.css`; tokens only (`--command-*`, `--font-*`).
4. 2D/3D frame-time gates unchanged (the kit is static DOM; no per-frame React re-render of the
   roster beyond the existing throttle).

## Decisions (battlefield-3d, #411)

1. **Camera insets.** `BattleHudLayout` publishes the measured band heights as `--hud-top` and
   `--hud-bottom` (px, updated by a ResizeObserver; `0px` in clean view) on `.imp-hud-layout`. When
   the bands overlay the canvas, Battle.tsx reads them on resize and passes them to fit, the
   General's eye and cinematic framing as viewport insets. When the canvas sits between the bands
   they are harmless.
2. **Extra formation orders** go in `CommandMenu` ("More orders"). No second row, so the bands stay
   within 22%.
3. **Replay:** the scrubber replaces the roster in the bottom centre (the roster is not interactive
   there). The army plates keep showing strength.

## Shared materials and the online battle

The HUD materials are global tokens in `command-ui.css` (`:root`), because `hud.css` is loaded only
where `BattleHudKit` is imported and the online and spectator battles still render the older
`.field-*` markup:

| Token | Material | Used by |
| --- | --- | --- |
| `--wood-plate` | dark polished wood band | kit bands (`--hud-plate` aliases it), legacy `.field-hud`, `.field-dock`, minimap |
| `--wood-tray` | recessed wood tray | order tray, menu lists, log/message/lesson panels, target list |
| `--wood-block` | carved order block | order plates, regiment cards |
| `--crimson-pressed` | crimson leather, pressed | selected order, open menu summary, selected regiment |

The online (`OnlineBattle`) and spectator (`SpectatorBattle`) battles get the same look through
CSS only (`gameplay/battle.css` for the legacy `.field-*` classes, `multiplayer/online.css` for the
online order bar and side tag): wood bar with a brass inset, a brass-rimmed title plaque, round
help seal, wood order tray with carved plates (hover lift, press depress, crimson when pressed,
desaturated when disabled, gold focus outline), a parchment regiment inspection, and the kit
minimap frame. The side tag is a dark tag with a side-coloured pennant, not a coloured outline.
No markup, accessible names or game behaviour changed.
