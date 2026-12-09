# Reference analysis · historical strategy interfaces

Milestone M2. This note looks at how established historical strategy games present battles, armies and guidance, and decides which patterns Echelon adopts. It is about interaction and hierarchy, not colour.

> **Method and limits.** Sources: published manuals and encyclopaedia pages (Shogun 2 battle chapters 047 and 049), the Total War Academy army guides, the Total War wiki *Mastering Battles* page, Nielsen Norman Group articles on progressive disclosure and the ten usability heuristics, and public descriptions of Napoleon, Empire and Rome II interfaces. The review relied on text descriptions and search summaries, not a first-hand frame-by-frame screenshot study, because no browser was available in this session. No proprietary art, icons, textures, layouts or logos are copied. Echelon's artwork remains original or generated for the project.

## What the reference games do

| Pattern | How the references handle it | Echelon today (40B) |
| --- | --- | --- |
| **The battlefield is the screen** | Shogun 2 and Napoleon give the 3D field nearly the whole display. UI sits at the bottom edge (unit cards and orders) and a small framed minimap sits in a corner. The HUD can be hidden entirely. | Compact HUD exists, but side panels and stacked status text still compete with the field. |
| **Units are recognisable at a glance** | Every unit has an illustrated card: portrait, strength bar, and overlays for routing, casualties, ammunition, experience chevrons and the general's star. On the field, banners and formation shapes identify type and owner. | Units on the field are coloured rectangles; cards are text rows. |
| **Recruitment is visual** | Rome II recruits by clicking unit cards into a visible queue. Hovering shows cost, upkeep and stats. The army is a row of cards, not a form. | 40B ledger is staged and illustrated in places, but still reads as a form with numbers. |
| **Controls appear when relevant** | Order buttons sit next to the unit cards and change with the selection (fire at will, formation, run, special abilities). Advanced options live in menus or tooltips. | Many commands are always visible regardless of selection. |
| **Guidance is contextual** | Empire's advisor speaks only when a new situation arises, with adjustable verbosity. Tutorials are episodic and unlock features gradually. Deployment happens in a marked zone before battle. | Guidance is mostly static text and help panels. |
| **Military iconography** | Orders use small engraved icons with a tooltip and hotkey. Unit types use consistent silhouettes (musket, sabre, cannon). | Mixed: some icons, many text buttons. |
| **Selection and order feedback** | Selected units glow on the field and their card lifts. Move orders draw a destination marker and facing arrow. Attack orders show a target highlight. | Selection ring and path exist but are thin and easy to miss. |
| **Large armies** | Cards wrap into rows; control groups and grouped formations let the player command many units as one. Double-click selects all of a type. | 25v25 cards would not fit; no control groups. |
| **Casual vs advanced** | Difficulty, unit size, advisor verbosity and battle speed are settings, not front-page decisions. Stats sit behind hover; the default view stays calm. | Research and engineering detail is mixed into player screens. |
| **Status visibility** | Battle balance bar, timer and speed controls (pause, 1×, 2×) at the top edge. Results screen summarises kills, losses and the outcome. | Status present but verbose. |

## Principles Echelon adopts

1. **Field first.** In battle the field takes at least 78% of the viewport. One slim top bar (44–52 px) for status, time and speed; one bottom command table (120–160 px) for unit cards and orders; one framed minimap. The HUD can collapse.
2. **One card per regiment.** An illustrated card with type silhouette, strength bar and state overlays (routing, engaged, low morale). Cards and field selection stay in sync both ways.
3. **Orders beside the cards, shown only when they apply.** Engraved icon buttons with tooltips and hotkeys. Commander Mode reveals the full set; Simple Mode keeps move, attack, hold and retreat.
4. **Recruit by adding cards.** Recruitment is three stages (conditions → recruit → review and deploy). Clicking a card adds it to the army row; the budget is always visible; blocked choices say why.
5. **Clear feedback for every order.** A visible destination marker and facing arrow for moves, target highlight for attacks, a short temporary notice for important events (flank broken, objective taken). Notices fade; they do not pile up.
6. **Teach in context.** A short first-battle guide that appears only when the situation arises, can be dismissed, and is remembered in localStorage. No walls of help text.
7. **Progressive disclosure.** Simple Mode is the default. Statistics, seeds, digests and research detail live in Commander Mode, tooltips, the Research Lab or the replay viewer.
8. **One material language.** Parchment for text actions, engraved brass or iron for small icon controls, dark wood and charcoal for frames. Two typefaces only. Decoration never costs legibility.
9. **Large armies are first-class.** Card rows wrap or compress; control groups (Ctrl+1–9) and select-all-of-type are supported before 25v25 is advertised.
10. **The end of a battle is a moment.** A battle report with the outcome, losses and four clear actions: Rematch, Change army, Home, Watch replay.

## What Echelon does not adopt

- A campaign-map advisor character or voice acting. Out of scope until the campaign prototype.
- Photorealistic 3D. Echelon stays readable top-down with original stylised soldiers; performance on ordinary laptops matters more.
- Any proprietary asset, frame shape, icon set or texture. Similarity is at the level of interaction patterns only.

## Sources

- Total War Academy, armies category: https://academy.totalwar.com/category/armies/
- Shogun 2 manual, battle conflict (047) and controls (049): https://shogun2-encyclopedia.com/how_to_play/047_enc_manual_battle_conflict.html, https://shogun2-encyclopedia.com/how_to_play/049_enc_manual_battle_conflict_controls.html
- Total War wiki, Mastering Battles: https://wiki.totalwar.com/w/Mastering_Battles.html
- Nielsen Norman Group, Progressive Disclosure: https://www.nngroup.com/articles/progressive-disclosure/
- Nielsen Norman Group, 10 Usability Heuristics: https://www.nngroup.com/articles/ten-usability-heuristics/
