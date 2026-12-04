# Phase 35C integrated gameplay trailer

- [Echelon V2 trailer](echelon-v2-trailer.mp4) · 23 seconds, 1920×1080, 60 FPS, H.264 with stereo AAC.
- [Unedited gameplay](integrated-gameplay.mp4) · 18 seconds of continuous 1× playback from a fixed camera, 1920×1080, 30 FPS.
- [Armies at the crossing](armies-at-the-crossing.png) · [Cavalry impact](cavalry-impact.png) · [Infantry engagement](line-engagement.png).
- [Deterministic tactical recording](tactical-source.json) · SHA-256 `d94621afa4137d42d602ea34b3a3bb23b0a2782ff3e5aeecb7394050de3df59e`.

The integration joins the stable tactical movement solver at `4357333` with the Arena presentation at `a513297`. The fresh 15v15 Field Command v5 match uses generated countryside seed 34021, France versus Prussia, and the three-point objective. Blue issued a recorded sequence of player-style commands and red ran the coordinated commander. The Arena server rebuilds all 1,118 snapshots from those commands and checks their digest before playing them. The existing v3 Arena competition and replay format operate as before.

The viewer reads the generated terrain, faction palette, three objective points, formation state and pending transitions from the tactical recording. The existing presentation supplies representative soldiers, gait animation, attack responses, smoke, dust and persistent casualty figures. This is experimental v5 gameplay rendered in the local Arena viewer. The film shows five cuts between actual moments in the same match. Its first shot contains the cavalry impact at tick 101. The cut widens to both armies and shows later cavalry impacts, infantry contact, artillery and routs before the development title. The unedited clip spans ticks 128–218 without cuts, speed changes, editorial overlays, or audio.

The inherited [cinematic audio pipeline](../experimental-battlefield/CINEMATIC.md) synthesizes the original score. Battle sound cues are timed from recorded cannon, volley and charge-impact events. No external soundtrack or generated combat footage is used. The presentation remains stylized and formation-based. This selected skirmish demonstrates the integration and is not a balance sample.

Picture review covered the encoded video from opening to title with a one-second contact sheet and closer frame checks at the opening impact and shot boundaries. FFmpeg decoded the full trailer. The export contains 1,380 distinct source frames, 1080p H.264 video at 60 FPS and 48 kHz stereo AAC at 192 kbps. The normal Arena file import and scrub controls were checked in Chromium.

## Reproduce locally

Run from the repository root with Node, Playwright Chromium and FFmpeg installed. Set `FFMPEG_EXE` if FFmpeg is outside PATH.

```powershell
npm ci --prefix web
npm ci --prefix web/experimental/battlefield
node web/field-arena/prepare-integrated.mjs
$env:ECHELON_INTEGRATED_TRAILER = "1"
node web/field-arena/capture-cinematic.mjs
node web/field-arena/cinematic-audio.mjs
node web/field-arena/encode-cinematic.mjs
node web/field-arena/capture-cinematic.mjs --unedited
```

To play the full recording, start `node web/experimental/battlefield/serve.mjs` and import `tactical-source.json` into the [local Arena](http://127.0.0.1:5184/experimental/battlefield/).
