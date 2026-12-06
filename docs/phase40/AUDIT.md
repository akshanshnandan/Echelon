# Phase 40 visual and UX audit

Baseline: `dbda86a`, unified V2 local build at 1440 × 900 and 390 × 844. [Before captures](before/) record the actual browser state before UI edits. This phase changes presentation and guidance only; simulation, online commands, research artifacts, and replay verification are fixed contracts.

## System diagnosis

The product already has useful ingredients: Echelon's Cormorant wordmark, dark navy field surfaces, antique brass rules, parchment manual, original regiment portraits, and real battle imagery. The problem is composition. The main site, Field Command, multiplayer, and Arena each declare their own typography, color variables, button rules, and navigation. Georgia, Cormorant, and mixed system faces compete. Important controls often have the same visual weight as secondary tools. Dense military information is present but not grouped by the player's immediate decision.

| Surface | Baseline issue | Phase 40 correction |
| --- | --- | --- |
| [Home desktop](before/home-desktop.png), [mobile](before/home-mobile.png) | Nine full-width menu actions look equally important; title names the game but does not explain the first action. | A clear play path with three primary choices, secondary tools grouped below, a short value proposition, and a consistent home link. |
| [Army builder](before/army-builder.png), [mobile](before/army-builder-mobile.png) | Technical preview language leads; battle options dominate the first viewport; budget, roster, and recruitment compete for attention. | Strong muster hierarchy, a readable budget and roster, purposeful advanced settings disclosure, and clear deployment action. |
| [Battle HUD](before/battle-hud.png), [mobile](before/battle-hud-mobile.png) | Many tiny framed buttons surround a field with large empty margins; selected-unit facts read as a log; order state and objective are hard to scan. Mobile wraps status into multiple lines and clips command access. | A structured command rail, selected formation hierarchy, readable objective and order state, and a quieter utility strip. |
| [Multiplayer lobby](before/multiplayer-lobby.png) | Empty space below two generic panels; invite and readiness lack visual priority; host/guest roles are plain text. | Invitation and seat-state hierarchy, consistent muster controls, clear host/guest distinction and next step. |
| Multiplayer battle | Uses a different canvas and control grammar from single-player. | Match global tokens, command button hierarchy, and status framing while retaining the existing authoritative interaction. |
| [Arena](before/arena.png), [mobile](before/arena-mobile.png) | Standalone Georgia style, no home navigation, controls crowd the spectator field, benchmark tables and live history appear as separate tools. | Spectator identity, shared masthead, match setup hierarchy, organized standings/history, distinct policy provenance, and coherent playback controls. |
| [Replay archive](before/replays.png) | Six sample/import choices compete equally; empty state is spacious but route to Field Command replays is unclear. | Prioritize import/open action, group samples, and give playback a clear timeline and summary. |
| [Field Manual](before/field-manual.png) | Useful but opens as a long reference sheet; the quick-start sequence blends with detailed terrain and keyboard notes. | Short first mission path with advanced reference below; keep full rules accessible. |
| [Settings](before/settings.png) | A wide dialog contains two sparse controls and appears unfinished. | Compact settings composition and clear privacy/audio descriptions. |
| Developer guide entry | Homepage menu gives it play-level prominence and points to a GitHub branch path. | Keep it in Learn / research wayfinding with an explicit external-link treatment and current branch destination. |

## Design direction

Use an original **campaign command table** language: a calm ink field, parchment for instructions and decisions, brass for order emphasis, restrained burgundy for risk/action, and blue/red strictly for sides. Typography has one display family and one interface family. Panels resemble purposeful command instruments; decoration stays behind content. Field imagery remains real Echelon gameplay. The homepage persuades; the builder, lobby, HUD, and Arena help the player operate; the manual and developer guide help them learn.

The shared system needs tokens for color, type, spacing, border, focus, states, controls, panels, tabs, and responsive behavior. Home navigation must remain available across routes; active battle exit needs confirmation. New-player guidance should be brief, skippable, and stateful per browser. Desktop and mobile get different compositions without hiding core controls.
