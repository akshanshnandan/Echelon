# Field Command asset manifest

| Asset | Origin | Source |
| --- | --- | --- |
| Terrain, roads, tree clusters, formations, trails, smoke, and selection indicators | Original procedural art created for Echelon | `web/src/gameplay/map.ts` |
| Unit marks | Unicode characters rendered through system fonts | `web/src/gameplay/catalog.ts` |
| Battle cues, ambient wind, and optional music | Original Web Audio synthesis created for Echelon | `web/src/gameplay/audio.ts`, `web/src/gameplay/sounds.ts` |
| Fallen figures, dust, drifting smoke, and banners | Original procedural drawing from recorded game events | `web/src/gameplay/effects.ts`, `web/src/gameplay/map.ts` |
| Cinematic music and percussion | Original procedural composition created for Echelon, with no third-party samples | `web/src/gameplay/score.ts` |
| Cinematic launch trailer, X cut, and social preview | Verified Field Command v3 15v15 replay and browser footage, mixed with the original in-game effects and score | `web/scripts/capture-cinematic.mjs`, `web/scripts/render-cinematic.mjs`, `web/scripts/edit-cinematic.mjs` |
| Deployment and engagement images | Direct captures of the standalone gameplay harness | `web/scripts/capture-field-command.mjs` |
| Crossroads trailer | Live browser gameplay and the game’s own synthesized audio | `web/scripts/capture-field-command.mjs` |
| Headquarters cursors and menu audio | Original Echelon artwork and procedural Web Audio synthesis | `web/public/cursors/`, `web/src/MenuAudio.tsx` |
| Cormorant Garamond | SIL Open Font License 1.1 | `web/public/fonts/OFL-CormorantGaramond.txt` |
| Regiment portraits | Original image-generated fictional subjects created for Echelon, cropped and compressed as game assets | `web/public/regiments/` |
| Command icons, field diagrams, and map previews | Original line art and the game's own terrain coordinates | `web/src/gameplay/BattleHud.tsx`, `web/src/gameplay/PlayerManual.tsx` |

All audio is original procedural synthesis. The website self-hosts Cormorant Garamond under the SIL Open Font License.

For a complete per-file inventory of `web/public/`, with evidence and open questions, see [ART_PROVENANCE.md](../ART_PROVENANCE.md).
