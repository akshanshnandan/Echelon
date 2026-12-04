# Battlefield animation review

These captures use the verified 15v15 Crossroads development match in [arena-cinematic-source.json](captures/arena-cinematic-source.json), digest `88d7b62282c1e2d85df3d56f29ad668f1d2584b94c61988ba1ae327fd958b43d`. They show uninterrupted fixed-camera replay intervals at 30 genuine frames per second. They have no editorial cuts, titles, or added audio.

| Raw capture | Recorded ticks | Demonstrates |
| --- | ---: | --- |
| [Infantry march and stop](captures/phase35a/march-and-stop.mp4) | 176–196 | Line infantry slows and settles at the center |
| [Formation turn](captures/phase35a/formation-turn.mp4) | 186–204 | Nearby line formations rotate into engagement |
| [Close engagement](captures/phase35a/engagement.mp4) | 200–222 | Cavalry contact, infantry response, and attacks |
| [Fallen soldiers and smoke](captures/phase35a/fallen-and-smoke.mp4) | 240–265 | Persistent event-derived casualties and volleys |
| [Full 15v15 battle](captures/phase35a/full-battle.mp4) | 200–250 | Cohesion, casualties, effects, and the larger field |

## Cause and presentation changes

The v3 recording does not include a formation-layout state. The viewer previously inferred column while moving and line while holding, causing a full soldier-grid rearrangement on every brief activity change. Casualties also changed the grid width and re-centered surviving actors. Linear position and raw facing interpolation exposed discrete per-tick motion and facing updates. The viewer now uses a stable default line layout for v3, keeps stable slot coordinates as strength falls, eases between recorded positions with zero velocity across stationary steps, and smooths facing over nearby recorded snapshots. Rear ranks follow that same path with a bounded delay of at most 0.4 simulation ticks. Soldier gait follows actual displayed speed, with stable per-soldier phase offsets; a stopped formation has no marching animation.

The viewer separates opposing display groups by at most 2.2 map units in close combat. Short attack and reaction poses follow recorded target and loss events. Fatal events create at most two representative fallen figures each, capped at 120 per recording. They fall for two simulation ticks, then remain fixed on the terrain. The figures do not affect engine positions, selection, or outcomes.

Smoke had become difficult to see because the viewer displayed only eight ticks of small, low-opacity effects. Volley smoke now rises from three positions along the firing line, anchored to its facing at the recorded event, while cannon smoke has a larger plume. Each cloud expands, drifts, and dissipates from a recorded event; close contact and movement produce restrained dust. The viewer bounds the visible effect list at 48. The effect layer can still be disabled in the Arena controls.

All of these changes are visual playback rules. The Field Command simulation, Arena decisions, recording schema, and replay digest remain unchanged. Fallen figures are representative display actors, not one sprite per engine casualty; wounded personnel are not depicted as dead.

## Reproduction and performance

From the repository root, with Node 24, installed web dependencies, and FFmpeg on `PATH` or `FFMPEG_EXE` set to its executable:

```powershell
node web/field-arena/capture-gameplay.mjs
node web/field-arena/bench-presentation.mjs
node web/field-arena/capture-cinematic.mjs
node web/field-arena/cinematic-audio.mjs
node web/field-arena/encode-cinematic.mjs
```

The captures use the Canvas renderer at 1280 × 720. A headless Chromium held-frame measurement at recorded tick 250, 1440 × 900 viewport, high detail and effects on measured 59.3 FPS at 1.7× zoom and 41.5 FPS at 2.6× zoom; mean drawing time was 3.1 and 3.4 ms respectively. These figures describe this machine and this recorded scene, not a mobile or WebGL guarantee.
