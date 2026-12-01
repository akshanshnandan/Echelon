# Phase 31B player review

| Screen | 1920 × 1080 | 1440 × 900 | Touch 390 × 844 |
| --- | --- | --- | --- |
| Menu | [Open](1920x1080-menu.jpg) | [Open](1440x900-menu.jpg) | [Open](390x844-menu.jpg) |
| Field Manual | [Open](1920x1080-manual.jpg) | [Open](1440x900-manual.jpg) | [Open](390x844-manual.jpg) |
| Recruitment | [Open](1920x1080-recruitment.jpg) | [Open](1440x900-recruitment.jpg) | [Open](390x844-recruitment.jpg) |
| Deployment | [Open](1920x1080-deployment.jpg) | [Open](1440x900-deployment.jpg) | [Open](390x844-deployment.jpg) |
| Battle | [Open](1920x1080-battle.jpg) | [Open](1440x900-battle.jpg) | [Open](390x844-battle.jpg) |
| After-action report | [Open](1920x1080-report.jpg) | [Open](1440x900-report.jpg) | [Open](390x844-report.jpg) |
| Replay | [Open](1920x1080-replay.jpg) | [Open](1440x900-replay.jpg) | [Open](390x844-replay.jpg) |

[Recorded browser flow with game audio](player-flow.mp4). The 16.6-second clip was edited from real browser play at native 25 FPS, with a hold on the captured report for readability. The existing cinematic trailer is a separate asset.

[Settings](1440x900-settings.jpg), [AI Arena](1440x900-arena.jpg), [Research](1440x900-research.jpg), [Legacy Simulators](1440x900-legacy.jpg).

## Findings from the browser review

- The original navigation gave Field Command and the legacy simulators competing Play labels. The new menu sends Play Battle directly to recruitment and Quick Battle directly to deployment. Legacy Simulators sit under Research.
- The default roster hid the replacement prerequisite and put its budget far from the candidates on mobile. All eight regiment cards can now be inspected, the replacement instruction sits beside them, and the roster retains the budget and Deploy Army action while scrolling.
- Portrait faces were cut off by a centered crop, links used browser blue, and the old battle card grid squeezed labels and progress meters. The final layout focuses portraits higher, sets a contrast-checked link color, and stacks portrait, label, and meters across the card width.
- Mobile inspection and minimap initially took up a second permanent dock row, leaving about 488px of canvas at 390 × 844. Moving them to the edge of the map kept the command deck shorter and preserved touch ordering.
- The Legacy Simulator screenshot exposed dark headings, captions and numbers on navy inherited from the previous theme. Parchment panels restore their intended contrast, and the statistic captions use darker ink.
- The reference focused attention with a game menu, regiment illustrations and a separated command deck. Echelon uses those functional principles with its own terrain, original insignia, portraits and typography. [Steam reference](https://store.steampowered.com/app/34030/) · [Reference screenshots](https://steamcommunity.com/app/34030/screenshots/)

## Foreground and background contrast

Calculated WCAG relative-luminance ratios for the normal text colors and their declared underlying panel colors. The main menu is tested separately with the image visible by the rendered Impeccable scan.

| Pair | Contrast |
| --- | ---: |
| Menu labels, navy base | 12.54:1 |
| Selected menu label, burgundy | 10.81:1 |
| Recruitment controls | 11.79:1 |
| Secondary recruitment text | 9.06:1 |
| Field Manual headings, parchment | 11.06:1 |
| Battlefield inspection | 12.74:1 |
| Brass deployment action | 9.67:1 |
| Field links | 12.05:1 |
| Report values | 12.29:1 |
| Legacy headings, parchment | 9.60:1 |
| Legacy field labels, parchment | 4.88:1 |
| Legacy statistic values, parchment | 7.52:1 |
| Legacy statistic captions, parchment | 5.72:1 |

## v3 handoff

Pass Agent 1's published `inspectUnit(unit, ruleset, tick)` to the optional `Battle.inspectEngine` reader using the session or recording ruleset. The reader accepts its minimum and maximum range, reload time, authoritative activity, stamina, and charge flags. No state or estimates are produced for missing stamina or charge data. When wiring v3, use `validSetupV3` and the version-specific format to unlock partial rosters, and route Charge and Withdraw to the published engine actions after eligibility checks. The UI currently plays and verifies v1/v2 through the existing engines.
