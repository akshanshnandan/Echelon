# Phase 40B route inventory

This inventory records implementation status, not planned appearance.

| Surface | Entry | Phase 40B status |
| --- | --- | --- |
| Main menu | `/` | Historical menu, procedural parchment controls, genuine verified battle background; desktop/mobile captures in this directory |
| Quick Battle | `/field-command.html?quick=1` | Direct-to-battle flow with compact command table |
| Custom Battle and recruitment | `/field-command.html?v2preview=1&army=custom` | Battlefield, recruitment ledger, and review stages implemented for V2; map thumbnails use authoritative terrain geometry and still need richer illustration; [desktop and mobile captures](recruitment/) |
| Legacy custom battle | `/field-command.html?army=custom` | Existing single-page recruitment behavior preserved for replay and challenge compatibility; historical material migration remains incomplete |
| Battle HUD and large battle | `/field-command.html` | 50px top bar, 148px command table, minimap over field, compact portrait roster and grouped orders; first deterministic terrain detail pass captured in [terrain](terrain/); soldiers, notices, and large battle graphics still pending; [HUD captures](battle/). M3: Simple Mode (default) keeps advanced orders under More orders; Commander Mode shows the full deck; toggle in the battle Menu; [mode captures](interface-modes/) |
| Shared header (all main-site pages and multiplayer) | Every page | M2: ECHELON wordmark returns home; Play, Multiplayer, AI Arena, Replays, Research; active page marked; browser Back/Forward follow `?view=`; [captures](design-system/) |
| Private multiplayer | `/multiplayer.html` | M2: shared header, wood palette, parchment primary actions. War-council lobby and battle layout redesign pending (M7) |
| AI Arena, tournament, standings, history | `/experimental/battlefield/?arena=v2` | Existing V2 experience; tournament redesign pending |
| AI Overview, model information | `/?view=lab&tab=overview`; Research (header) and AI Research (home) open it | Intelligence dossier done (all four programmed generals, candidate PPO, verified 0/64 → 70/72 → 61/72 record with caveats). See [research captures](research/) |
| Research Lab and historical laboratory | `/?view=lab&tab=experiments` (tab renamed Research Lab) | Parchment tabs and dark-ledger tables done; full research-headquarters redesign pending |
| Replay archive and viewer | `/?view=replays` (`?view=replay` also accepted) | M2: navy colours replaced by the wood palette; toolbar uses parchment buttons; playback controls restyle pending |
| Field Manual | Home dialog and Field Command dialog | M2: single parchment `.war-dialog` style |
| Settings, privacy, analytics | Home dialog and main-site views | M2: single parchment `.war-dialog` style. M3: Simple / Commander interface choice |
| About Echelon | Home dialog | Added with truthful game and replay description |
| Developer guide, SDK | About dialog and footer "Source code" link | Removed from the main header and home menu in M2; first-party hosted guide pending |
| Errors, loading, empty states | Across entries | Product-wide material migration pending |

The Phase 40 baseline captures are in [`docs/phase40/before`](../phase40/before/) and [`docs/phase40/after`](../phase40/after/). Phase 40B homepage captures are [`home-desktop.png`](home-desktop.png) and [`home-mobile.png`](home-mobile.png).
