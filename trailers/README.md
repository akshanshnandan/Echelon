# Echelon trailers: source

This directory holds the source for the two promotional trailers. Rendered frames, videos and audio stay **out of git**, under `C:\Users\aksha\Desktop\Echelon-media\` (any media root works).

| Film | Code | Kind | Shot list |
|---|---|---|---|
| One: "The Battle of Intelligence" (26.6 s) | `films/one.js` | Genuine replays, re-rendered with cinematic cameras | [one/SHOTLIST.md](one/SHOTLIST.md) |
| Two: "The War Never Sleeps" (53 s) | `films/two.js` | Concept / future vision, labelled on every frame | [two/SHOTLIST.md](two/SHOTLIST.md) |

Provenance, licences and honesty rules: [PROVENANCE.md](PROVENANCE.md). Audio assets: [audio/ASSETS.md](audio/ASSETS.md), [audio/SFX_SOURCES.md](audio/SFX_SOURCES.md). Captions and follow-up ideas: [SOCIAL.md](SOCIAL.md).

## Layout

| Path | Role |
|---|---|
| `tools/extract-replay.mjs` | Re-simulates a recording through the unchanged engine (`web/src/multiplayer/match.ts`) and verifies the digest, command count and final state. Then writes per-tick snapshots and events. The only module that touches the engine. |
| `engine/` | Three.js scene kit: terrain/world, army figures, effects (smoke, muzzle flash, dust, torches), cameras, 2D overlay text. Reads snapshots and never simulates. |
| `films/` | Each film is a deterministic function `time -> {camera, scene state, overlay}`, plus `timeline()` (shot list, sync points, replay events mapped to film time). |
| `viewer/`, `render/serve.mjs`, `render/render.mjs` | A static page renders one frame for a film time. Playwright (headless Chromium, WebGL) screenshots every frame to JPEG/PNG. |
| `render/encode.ps1` | Encodes with ffmpeg: H.264 High, yuv420p, BT.709 tv-range with full colour tags, CRF 18 (20 Mb/s cap), AAC 256k 48 kHz stereo, +faststart. `-VerifyOnly` runs only the checks: streams, EBU R128 loudness, true peak, silence, and still extraction. |
| `render/cut.ps1` | Builds the 10–15 s social cut from the same frames and mix. `-Segments "a-b,c-d"` picks the ranges; segments are joined by a 0.3 s dip to black with an equal-power audio crossfade. `-GainDb` sets the cut's loudness. |
| `render/retag.ps1` | Lossless remux that writes full BT.709 colour tags into older encodes. |
| `audio/` | Original orchestral score from VSCO-2 CE samples (CC0) (`orchestra.py`, `theory.py`, `compose_t*.py`), SFX layering from replay cues (`sfx.py`, `mix.py`), analysis tools (`analyze.py`, `mono_check.py`). |
| `tests/`, `audio/test_audio.py` | Unit tests: cue generation from timelines, and audio DSP / mix / loudness invariants. |

## Reproduce

The commands below assume you run them from the repo root, with `M=C:\Users\aksha\Desktop\Echelon-media`. You need `web/node_modules` (three, playwright) and a Python venv with numpy, scipy, soundfile and pyloudnorm. ffmpeg comes from `imageio-ffmpeg`, or any ffmpeg on PATH.

```powershell
# 1. Replay snapshots (Trailer One). Recordings come from recovery/phase38c-interrupted @ c62e1b8.
node trailers/tools/extract-replay.mjs <docs/phase38b/pilot-replay.json> $M\trailers\data\pilot-53001.json
node trailers/tools/extract-replay.mjs <docs/phase38c/material-replay.json> $M\trailers\data\material-100k-81001.json

# 2. Timeline -> sound cues (event-synced SFX + sync points for the score)
node trailers/render/render.mjs --film=one --timeline-only --timeline=$M\trailers\t1v3-timeline.json
node trailers/audio/cues_from_timeline.mjs $M\trailers\t1v3-timeline.json $M\trailers\t1v3-events.json
node trailers/audio/cues_t2.mjs <t2-timeline.json> <t2-events.json>

# 3. Score + mix (mono-safe remaster recommended for phones)
python trailers/audio/compose_t1.py --cue $M\trailers\t1v3-events.json --out <music.wav>
python trailers/audio/mix.py --music <music.wav> --events $M\trailers\t1v3-events.json --out <dir> --name t1v3_final_mix
python trailers/audio/mix.py --remaster _monosafe --mono-safe ...   # see mix.py --help

# 4. Frames (about 4-6 s per 1080p frame; --resume continues an interrupted render)
node trailers/render/render.mjs --film=one --fps=30 --out=$M\trailers\frames-one-v3
node trailers/render/render.mjs --film=two --fps=30 --out=$M\trailers\frames-two
#    quick samples: --times=0.5,3,8 --out=<dir>

# 5. Encode + verify + stills
powershell -ExecutionPolicy Bypass -File trailers\render\encode.ps1 -Frames $M\trailers\frames-one-v3 `
  -Audio <mix_monosafe.wav> -Out $M\trailers\echelon-t1-battle-of-intelligence-v3.mp4 -Stills <dir> -Times "0.1,5,10,20"
```

## Tests

```powershell
node --test trailers/tests/
<venv>\Scripts\python.exe -m pytest trailers/audio/test_audio.py -q
```

## Rules

- **Trailer One** shows only verified replays, with an on-screen provenance tag on every battle frame. The only figures it uses are 0/64 (pilot) and, from v4, 62/64 distinct held-out games. v3 showed 70/72, which double-counts identical games; see `docs/workstreams/c-ai-claims.md`. The qualifier is on screen, and the trailer makes no claim about training length.
- **Trailer Two** is labelled "CONCEPT · FUTURE VISION — NOT GAMEPLAY" on every frame. It has no release dates, no "Coming Soon", and no accounts.
- **Nothing here changes the game engine**, encodings, rewards or checkpoints.
