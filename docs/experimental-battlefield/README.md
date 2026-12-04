# Experimental battlefield and Arena

**Phase 35C showcase:** [23-second 1080p / 60 FPS Arena film](captures/arena-cinematic-v2.mp4) and [capture method, source recording and audio provenance](CINEMATIC.md). The older `arena-preview.mp4` below is an archived 6 FPS capture and should not be used for promotion.

**Battlefield animation review:** [unedited gameplay captures, visual changes and performance](ANIMATION.md).

The local preview plays recorded Field Command v3 battles. Match generation runs the TypeScript simulation headlessly in a local Node process. The browser receives the recording after the battle completes and renders the frames without running combat. The playable website, original renderer and Python Command v4 research remain independent.

## Run locally

Requires Node 24. Run from the repository root.

```powershell
npm ci --prefix web
npm ci --prefix web/experimental/battlefield
node web/experimental/battlefield/serve.mjs
```

Open [the local Arena](http://127.0.0.1:5184/experimental/battlefield/). The default excerpt comes from the Phase 35A 15v15 recording `0016.json`, SHA-256 event and decision digest `fb9c3c80ee6d7ecd2eaa2bfebc70114e2ca3d72e53369c30e9417dd43ce623b5`. The excerpt uses ticks 151–341 sampled every two ticks alongside actual battle events. Generate or import a complete match to see both sides’ decisions, planning measurements when available, and the final result. Exports contain the deterministic match data and exclude display frames. Imports verify the digest by recomputing the match using the pinned built-in policies. The last six full matches stay available until the page reloads.

Drag the camera, scroll or use the zoom buttons, click a regiment or choose it from the inspection list. The camera can follow that unit or recent combat events. Pause and scrub to compare the same moment across all three renderers. The original renderer remains available, and automatic WebGL fallback uses Canvas sprites. Match generation remains local and development-only.

```powershell
node web/experimental/battlefield/serve.mjs --benchmark
python web/field-arena/smoke.py
node web/field-arena/capture.mjs runs/field-arena/phase35b --footage
```

Optionally add `--headed` to measure a visible browser. Captures, exported match and generated raw preview frames go in the specified directory. Use `npm ci --prefix web` and `npx --prefix web playwright install chromium` if Playwright Chromium is absent. The capture script writes 108 frames at 6 FPS and the original 18-second score as 44.1 kHz mono s16le PCM. An FFmpeg encode can repeat those frames for a broadly compatible 24 FPS H.264 stream.

```powershell
ffmpeg -framerate 6 -i runs/field-arena/phase35b/frames/%04d.png -f s16le -ar 44100 -ac 1 -i runs/field-arena/phase35b/score.pcm -vf "fps=24,scale=1280:720" -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart -shortest runs/field-arena/phase35b/arena-preview.mp4
```

## Rendering comparison

| | Canvas animated sprites | Instanced WebGL |
| --- | --- | --- |
| Images | Baked directional frames with layered faces, shadows and smoke | Shared low-poly parts with directional lighting and a higher ceiling for camera work |
| Frame costs | Canvas draw calls and depth sort scale with visible actors. Atlas misses cost more than warm frames. | One instanced troop mesh, but per-frame transforms and GPU upload still scale with visible parts. Software WebGL is especially expensive. |
| Memory | Bounded CPU-side tile cache, plus a cached terrain bitmap per map object | Terrain texture, instance matrices and colors, geometry and driver allocation |
| Compatibility | Canvas 2D rendering, with the WebGL comparison module bundled into the local preview | Three.js 0.180.0 and a functional WebGL2 implementation |
| Maintenance | Shared parts generate bitmap frames, so uniform or equipment changes have one source | The same part definitions support animated soldier transforms. Future rigged assets add pipeline work. |

Canvas sprites are the primary prototype and fallback. Both renderers draw from the same representative formation actors and interpolate positions and angles between samples. The visual soldier count falls with personnel and zoom, capped by quality. The actor list is presentation data with no individual decision-making. Synthetic studies demonstrate square, column, line and interpolated transitions. In regular v3 replays a column is a display convention inferred from the existing movement activity, not an engine formation order. The renderers draw actual objective and terrain geometry. Woodland canopies, ground color and tracks are decorative within authoritative patches. Neither base map supplies authoritative river, bridge, building or elevation geometry.

### Measured playback

Headless Chromium 159 on Windows, Intel Core Ultra 7 155H and Intel Arc integrated graphics. Chromium used software WebGL through SwiftShader for this comparison. Each result samples 90 animation frames after warm-up at a 1440×900 browser viewport. The wider view uses high detail and effects, while the closer view uses low detail with effects off. The scene is held at a representative recorded tick, so the measurement includes render and overlay work but no simulation. Other browser validation was active during measurements.

| Scene | Canvas wide / close FPS | WebGL wide / close FPS |
| --- | ---: | ---: |
| Recorded 4v4 | 60 / 53 | 3.6 / 6.0 |
| Recorded 15v15 | 39 / 19 | 2.8 / 3.2 |
| Synthetic 25v25 | 14 / 16 | 1.8 / 2.6 |

See [raw frame times and JS heap samples](render-performance.json). JS heap was roughly 7–9 MiB and excludes Canvas bitmaps, textures and driver memory. The replay excerpt is 658 kB uncompressed. Three's two main modules total about 2.0 MB uncompressed in the local dev setup. The frame rate confirms that this renderer needs more work for smooth large battles. Headed performance, hardware WebGL, mobile GPU cost and 60 FPS at 15v15 remain unverified.

## Captures

- Same recorded moment in the [original renderer](captures/original.webp), [animated sprites](captures/sprites-engagement.webp) and [instanced WebGL](captures/webgl-engagement.webp).
- [Infantry square study](captures/infantry-close.webp), [Crossroads terrain](captures/terrain.webp) and [synthetic 25v25 stress scene](captures/synthetic-25v25.webp).
- [Decision analysis](captures/decision-analysis.webp), [tournament standings](captures/tournament.webp) and [mobile Arena](captures/mobile.webp).
- [18-second Arena preview](captures/arena-preview.mp4), captured from the verified 15v15 replay with the original Echelon score.

See the [controlled tournament report](BENCHMARK.md), [asset provenance](ASSETS.md) and [Arena methodology and future integration](INTEGRATION.md). Phase 35A’s [protocol and results](../field-arena/README.md) remain available separately.
