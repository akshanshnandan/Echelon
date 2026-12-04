# Phase 34C battlefield behavior

## What caused the movement

The previous capture issued column and bayonet inputs to one blue regiment. Blue had no commander and no orders for the other formations, so their inactivity was expected. Red had two planners writing to the same orders. The v5 wrapper first called the v4 commander, which used central positions, and then applied three-point objectives. It could replace a march even if the earlier order still had a valid destination. Cavalry used a flank point derived from the target's current facing, which could move when the target turned. Defensive artillery could also receive an open-ground correction immediately after the inherited planner aimed it at woods.

A paired reconstruction used the same generated river, rosters and single blue charge input for 250 ticks, or 50 simulation seconds. The archived policy produced eight sampled red order replacements, one red fore–aft reversal and no sampled red target switches. The revised policy produced zero sampled red replacements, reversals or target switches. Eight red formations moved more than eight map units in both cases. One blue formation did so in both cases. This is a reconstructed test, not a frame-for-frame recreation of the prior video. Order changes within a single two-second sampling window can be missed. The isolated reversal under an unchanged sampled destination also leaves room for local spacing or terrain to affect individual steps. The local steering and facing code did not change.

## What changed

The coordinated policy uses one objective plan, with separate stable positions for infantry, cavalry and artillery. Infantry advances at a shared pace, slows into line near contact, and uses separate entry and exit thresholds for square. Cavalry moves to flank positions and approaches eligible targets near its assigned objective. Guns take a separate rear position and look for open ground. Defensive infantry can entrench near its destination. Valid movement orders persist and viable elimination targets remain selected. The commander can respond to nearby targets with a charge or bayonet order and leaves an ability already in progress alone.

New local v5 battles record `commander: "coordinated-v1"` in the setup. V5 recordings and shared challenges without that field use the original policy, including on rematch. The rules and implementation for historical v1–v4 battles are unchanged.
Verifying a recording that uses the revised commander requires a preview build that includes it.

## Showcase

[Watch the 1080p tactical showcase](tactical-showcase.mp4). The video plays a deterministically verified 8v8 battle from the optimized local preview. The landscape is generated countryside, seed 34021. Blue uses a short series of recorded player commands. Red uses the coordinated commander. The footage includes a group advance, blue infantry going from column to line, both cavalry sides completing an approach and impact, and cannon fire. France fields Imperial Guard and Prussia fields Landwehr. The full match ends when France secures the strategic points.

In the first 140 ticks all eight formations on each side moved more than eight map units. The first objective credit arrived at 12.0s. A Prussian cavalry approach at 16.0s hit at 19.6s, and French light cavalry began an approach at 17.0s and hit at 22.2s. These are recorded engine events. The footage overlays the replay clock and both objective totals.

Headed Chromium captured 1,461 frames over 28 seconds on an Intel Core Ultra 7 155H system, about 52.2 source FPS. The final MP4 uses a 30 FPS constant frame rate at 1920×1080. It follows the original replay at 1× from 0:09 to 0:37.

From `web/`, with FFmpeg on PATH or specified by `FFMPEG_EXE`:

```powershell
npm run build:local-preview
node scripts/prepare-phase34c.mjs
node scripts/capture-phase34c.mjs
```

[Machine-readable comparison and capture measurements](evidence.json). The retained sample shows one development matchup. It does not establish balance across seeds and army sizes. The existing local separation solver can still detour or stall formations in crowded ground. The revised commander does not implement global pathfinding or a dynamic reserve system.
