# Phase 35C cinematic Arena showcase

## Selected recorded battle

The film uses a verified development-pool 15v15 Crossroads match, seed 1001: Native scripted commander (blue) against Objective strategy (red). The source is [the complete match recording](captures/arena-cinematic-source.json), digest `88d7b62282c1e2d85df3d56f29ad668f1d2584b94c61988ba1ae327fd958b43d`. Blue wins at tick 699 when the opposing army breaks. The match contains 32 red commander orders, 269 native blue order changes, 8 cavalry charges, 11 cannon reports and 69 musket volleys. The central objective is held, contested and reclaimed several times. The source was selected from existing development recordings after comparing them with 24 additional development-pool matches. No reserved evaluation scenarios or trained models were used.

## Picture

`capture-cinematic.mjs` first calls the pinned Arena replay verifier and rebuilds all 700 authoritative snapshots. The renderer reads those snapshots; it never runs combat. Each of the 1,380 image frames is rendered separately at 1920 × 1080. The film samples fractional simulation ticks at a genuine 60 FPS, interpolating formation position and facing. Existing soldier slot transitions, continuous marching bob and five gait poses move at those fractional timestamps. A deterministic eased camera path is applied within each shot. Four deliberate cuts move between authentic portions of the same battle:

| Film time | Recorded ticks | View |
| --- | --- | --- |
| 0–3 s | 0–70 | Both armies and the Crossroads |
| 3–7 s | 90–185 | Infantry advance and cavalry movement |
| 7–13 s | 195–320 | Central engagement, volleys and charges |
| 13–19 s | 385–525 | Objective held, contested and reclaimed |
| 19–23 s | 610–699 | Battle end and Arena title |

The title, general labels and camera are editorial layers. They do not imply unrecorded orders. Soldier figures are stylized representative formation actors, not individually simulated agents. French blue and British red colors identify Arena seats, not national combat rules.

## Sound

`cinematic-audio.mjs` synthesizes an original 48 kHz stereo orchestral-style score from additive string and horn voices, bass, timpani and filtered ambience. It uses no samples, third-party tracks or external music licenses. Cannon, volley and charge-impact cues are generated only from matching recorded event IDs mapped through the same edit timeline. Closely spaced events are grouped to keep the mix intelligible. Rounded onset and release envelopes, crossfaded chord changes and a final fade remove the clicking heard in the previous clip. The mixed WAV is encoded to 192 kbps AAC in the MP4.

## Reproduce locally

From the repository root, with Node 24, the web dependencies and FFmpeg available:

```powershell
npm ci --prefix web
npm ci --prefix web/experimental/battlefield
node web/field-arena/capture-cinematic.mjs
node web/field-arena/cinematic-audio.mjs
node web/field-arena/encode-cinematic.mjs
```

Set `FFMPEG_EXE` to the absolute FFmpeg executable if it is not on `PATH`. The frame sequence and intermediate WAV are ignored local files in `runs/field-arena/phase35c-render/`. The export is [arena-cinematic-v2.mp4](captures/arena-cinematic-v2.mp4). The three promotional stills are [both armies](captures/arena-armies.png), [central engagement](captures/arena-engagement.png), and [contested crossroads](captures/arena-crossroads.png).

## Verification and limits

The source digest is reproduced before rendering. The encoder requires exactly 1,380 consecutive, distinct source frames and exports H.264/yuv420p at 60 FPS. The completed MP4 decoded without errors at 1920 × 1080 for 23 seconds, with 1,380 distinct decoded frames. Final review included a full-duration contact sheet, audio peak and sample continuity, and visual continuity around each cut.

The film time-compresses and omits periods of the longer match. The chosen battle shows a stronger blue offensive and a mostly defensive red response; it is a showcase of a recorded match, not a representative balance sample. The renderer remains a stylized development prototype. V3 recordings lack formation-layout state, so the viewer uses a stable display line; its fallen figures represent recorded fatal events rather than every individual casualty. Shadows, terrain foliage and soldier silhouettes are presentational and do not change simulation outcomes. [Unedited gameplay captures and animation details](ANIMATION.md) show the revised movement and effects without trailer editing.
