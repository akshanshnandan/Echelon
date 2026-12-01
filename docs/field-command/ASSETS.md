# Field Command asset manifest

| Asset | Origin | Source |
| --- | --- | --- |
| Terrain, roads, tree clusters, formations, trails, smoke, and selection indicators | Original procedural art created for Echelon | `web/src/gameplay/map.ts` |
| Unit marks | Unicode characters rendered through system fonts | `web/src/gameplay/catalog.ts` |
| Battle cues, ambient wind, and optional music | Original Web Audio synthesis created for Echelon | `web/src/gameplay/audio.ts`, `web/src/gameplay/sounds.ts` |
| Deployment and engagement images | Direct captures of the standalone gameplay harness | `web/scripts/capture-field-command.mjs` |
| Crossroads trailer | Live browser gameplay and the game’s own synthesized audio | `web/scripts/capture-field-command.mjs` |

The game and trailer use system-provided fonts and bundle no third-party visual or audio assets.
