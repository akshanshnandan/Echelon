---
name: Echelon
colors:
  charcoal: "#111721"
  ink-panel: "#232833"
  parchment: "#f5e8ca"
  brass: "#e3c387"
  burgundy: "#4c252a"
typography:
  display:
    fontFamily: "Cormorant Garamond"
    fontWeight: 700
  interface:
    fontFamily: "system-ui"
    fontWeight: 400
spacing:
  unit: 4px
rounded:
  controls: 2px
---

# Design System: Echelon

## Overview

Echelon opens on a full-screen field plate with an engraved vertical menu. Recruitment uses a battle briefing, an illustrated regiment catalogue, and a persistent muster line. The field itself takes precedence during a battle and the command deck groups selected-unit information, orders, live regiment cards, and the minimap.

Phase 40 formalizes this as a campaign command table. `web/src/command-ui.css` owns the cross-route color, type, focus, panel, and button primitives. Field Command, multiplayer, the main site, and Arena retain route-specific composition but use the same material and interaction vocabulary.

## Colors

Deep navy and charcoal recede behind warm parchment ink. Antique brass defines rules, controls, and focus. Burgundy highlights the active regiment and primary menu action. Blue and red remain separate army signs on the field.

## Typography

Cormorant Garamond sets chapter and screen titles. Interface copy uses readable sans serif, with tabular numerals for personnel, ammunition, and time.

## Layout

Keep all eight regiments visible together at desktop sizes. The roster and deployment action stay reachable on narrow screens. The command deck retains a compact read-only enemy inspector and a clickable tactical chart.

## Elevation & Depth

Use restrained engraved inset frames on menus, draft controls, and dispatches. Parchment is reserved for the Field Manual and settings.

## Shapes

Use crisp frame edges and signal flags. Keep true terrain geometry on previews, minimap and attack range.

## Components

Menu plates, regiment portraits, slot selectors, order controls and tactical charts. Keep disabled orders honest, keyboard focus visible, and cue audio opt-in.

Primary actions use warm brass, secondary actions use raised ink, and tertiary actions use text on a quiet rule. Active/selected states use a brass frame; disabled controls lose emphasis while retaining legible labels. Panels have a fine brass rule and restrained inset light. Inputs, tabs, dropdowns, dialogs, and playback controls use a minimum 44px touch target where practical. On narrow screens, settings stack, command orders scroll horizontally, and the battle objective stays visible.

## Do's and Don'ts

Use original portraits and authentic Echelon battlefield scenes. Maintain contrast on both navy and parchment. Keep legacy simulators accessible through Research. Never borrow proprietary assets from reference games.
