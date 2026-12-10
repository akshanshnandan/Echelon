# Route inventory (Imperial UI, M-F2)

Every screen a visitor can reach, the header it uses and its Imperial styling state. Interior pages all open
with the same `ImperialHeader` (dark wood, brass rule, crest + wordmark returning to the relative home,
Play · Campaign · Multiplayer · AI Arena · Replays · Research · Settings). Live battles use the compact
battle HUD instead. Comparison sheets (mockup left, page right) are kept with the review evidence, not in
the repository.

| Route | Entry | Header | Status | Style reference | Notes |
| --- | --- | --- | --- | --- | --- |
| Homepage | `/` (`LaunchHome.tsx`) | Thin utility header | Imperial | 01 homepage | Gilt logo, vertical menu, hero painting. No tagline or previews. |
| Play chooser | Homepage PLAY / header Play (`PlayChooser.tsx`) | Dialog over the page | Imperial | 01 homepage | Quick Battle, Custom Battle, optional Field Training. The header link falls back to `field-command.html` without JavaScript. |
| Quick Battle | `field-command.html?quick=1` | Battle HUD | Battle HUD styling; wiring by `battlefield-3d` | 01b, 08 | Starts at once with a preset army, no recruitment step. |
| Custom Battle (muster) | `field-command.html?army=custom` | `ImperialHeader` | Imperial | 02 multiplayer (materials) | Recruitment ledger on wood, `gameplay/recruitment.css`. |
| Field Training | `field-command.html?training=1` | Battle HUD | Battle HUD | 01b | Guided drill; optional. |
| Select a battle | `field-command.html` | `ImperialHeader` | Imperial (illustrated Quick / Custom cards) | 01 homepage | Field Training strip, then Saved armies, Battle challenges and Replay import. |
| Multiplayer War Council | `multiplayer.html` | `ImperialHeader` | Imperial | 02 multiplayer | Lobby seats and field cards in `multiplayer/online.css`. No player counts, ranks or profiles. |
| Campaign | `?view=campaign` (`CampaignPage.tsx`) | `ImperialHeader` | Imperial, labelled future vision | 01 homepage | Says plainly that the campaign is not playable yet. |
| AI Arena | `?view=lab&tab=arena` (`LiveArena.tsx`) | `ImperialHeader` | Imperial | 04 AI arena | Generals on wood, parchment battle settings, crimson launch. Learned generals are marked "· preview"; weaknesses always visible. |
| Research / AI Overview | `?view=lab&tab=overview` | `ImperialHeader` | Imperial | 04 AI arena | Generals roster on wood, parchment research record. Results are written "70 of 72 (62 of 64 distinct)", never a bare ratio. |
| Research Lab | `?view=lab&tab=experiments` | `ImperialHeader` | Imperial | 04 AI arena | Study panels on wood with brass corners; tables on parchment. |
| Head to head / Model registry | Lab tabs (buttons; no URL) | `ImperialHeader` | Imperial | 04 AI arena | Same study panels. |
| Battle archive | `?view=replays` | `ImperialHeader` | Imperial | 05 replays | `ArchiveLedger` of the four recordings that ship with Echelon; no invented match history. |
| Replay viewer | Archive → View replay | `ImperialHeader` | Imperial frame, canvas battlefield | 05 replays | The viewer reads recordings; it never runs combat. |
| Settings | `?view=settings` (`SettingsPage.tsx`) | `ImperialHeader` | Imperial | 06 settings | Only real preferences: interface mode, sound, analytics consent. |
| Original simulator setup | `?view=legacy`, `?challenge=…` (`Setup.tsx`) | `ImperialHeader` | Imperial (M-F2 group 7) | 04 AI arena / 01 homepage (no mockup) | Two parchment orders; parchment ruleset plates with the chosen one in crimson; `.imp-input` fields; crimson Begin battle. |
| Original simulator battle | After Begin battle | `ImperialHeader` | Legacy board panels | — | Research rules and checkpoint encoding unchanged. |
| Privacy and analytics | Footer link, `?view=privacy` | `ImperialHeader` | Imperial dialog styling | — | Consent text and choices only. |
| HUD kit | `hud-kit.html` | — | Developer fixture | 01b, 08 | Dev server only; not a build input. |
| Experimental 3D battlefield | `experimental/battlefield/index.html` | Own HUD | Experimental | — | Only in the `unified-preview` build. |

## Shared rules

- The crest and wordmark always link to the current environment's home with a relative URL (`imperial/routes.ts`).
- Leaving an unfinished battle or unsaved changes asks first (`LeaveBattleDialog`, `gameplay/leaveGuard.ts`).
- Features that do not exist (ranked play, player counts, levels, profiles, notifications, countries, sieges)
  are not shown as working anywhere in this list.
