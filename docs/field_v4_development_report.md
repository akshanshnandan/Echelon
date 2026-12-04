# Phase 34A: experimental tactical engine review

The new `field-command-v4-experimental` path is isolated from the public v3 default. It adds persistent turn limits, three directional engagements, infantry line/column/square transitions, a separate bayonet action, bounded local route morale, and an objective-led scripted commander with aggressive, balanced, and defensive doctrines. [Rules and preview controls](field_v4_experimental_contract.md) specify the action and state contract. The original Python research engine and Arena were not changed.

## Development balance and cost

The [battle-level benchmark](field-v4-benchmark.json) uses three development scenario IDs (17, 29, 43) to select legal preset roster pairs, two maps, both side assignments, and 4v4/8v8/15v15. Each v4 doctrine played 12 mirrored battles against a balanced v4 opponent per size. A matched v3-vs-v3 diagnostic uses the same rosters and maps. These IDs choose rosters; Field Command terrain and combat have no scenario RNG. No reserved Command research scenarios were used. Timings are local Node wall time per simulation tick, without browser rendering.

| Size | V3 mean ms/tick | V4 balanced mean ms/tick | Aggressive score | Balanced mirror score | Defensive score |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4v4 | 0.0108 | 0.0129 | 7/12 | 8/12 | 9/12 |
| 8v8 | 0.0144 | 0.0169 | 2/12 | 2/12 | 7/12 |
| 15v15 | 0.0463 | 0.0481 | 3/12 | 4/12 | 2/12 |

The v4 balanced mirror score measures side and roster asymmetry, not a model ranking. Twelve outcomes per row are too few for stable doctrine rankings. The 8v8 and 15v15 cases show substantial scenario asymmetry and weak aggressive/defensive variants. In 8v8, aggressive and balanced variants won no red-side mirrored case. Several 15v15 matches reached the time limit. These are balance concerns for a later pass. V4 cost was about 1.19x, 1.17x, and 1.04x the v3 diagnostic at 4v4, 8v8, and 15v15 respectively; host load makes these exploratory ratios.

## Authentic preview captures

- [4v4 column transition](field-v4-preview/4v4-formation.png)
- [8v8 square transition](field-v4-preview/8v8-square.png)
- [15v15 engagement](field-v4-preview/15v15-engagement.png)
- [Eight-second 15v15 gameplay recording](field-v4-preview/15v15-gameplay.mp4)

The screenshots and video were captured from the actual local Vite preview by `web/scripts/capture-field-v4.mjs`. The short video is silent canvas footage from a live session. Set `FFMPEG_EXE` to an FFmpeg binary if it is not on `PATH`; the script converts the browser capture to a constant-frame-rate MP4. It does not synthesize gameplay.

## Validation

- Web unit and integration suite: 61 passed across 12 files; production build succeeded.
- Field browser regression suite: 15 passed, including historical v1/v2 challenge and v3 replay coverage.
- Production site browser regression suite: 25 passed, 2 skipped (optional ONNX); the production preview-gate test passed after the final build.
- Python regression suite: 191 passed, 1 skipped; `unittest discover` also passed 87 tests. The frozen Command fixture needs LF checkout on Windows to match its pinned checksum, so `.gitattributes` pins that file's line ending without changing its contents.
- Complete v4 recordings at 4v4, 8v8, and 15v15 verified deterministically. The captured MP4 decoded without error.

## Scope still open

This is a first experimental pass, not a release candidate. Formation transitions are time costs rather than animated drill; square currently applies an all-around mounted defense even when surrounded. Bayonet targeting has a clear cooldown but does not yet model ammunition-independent melee exhaustion beyond its energy cost. The commander coordinates objective pressure and guards guns, but its 8v8/15v15 side asymmetry and long battles need further tuning on a larger development scenario grid. No new reserved-final pool has been opened, and there was no merge, deploy, or production configuration change.
