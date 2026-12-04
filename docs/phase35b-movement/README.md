# Experimental formation movement stability

## Findings

Two different effects looked like fidgeting. The Phase 34C showcase recorded 209 ticks where the movement turn and the subsequent automatic aim turn opposed each other. The fixed-destination congestion probe recorded 36 alternating bypasses around two stationary allies. The inherited steering checked left and right afresh each tick, returning toward the final destination even while a neighbor still blocked it. Both cases retained their existing orders. Across the five scenarios, no static formation slots were reassigned and no explicit ordered targets switched. Automatic aim candidates did change occasionally while stopped. The renderer's formation markers stay in fixed local slots apart from existing routing effects. Their group position and facing therefore exposed simulation corrections directly. No rendering or animation changes were made.

## Stable movement revision

- Preserve the original formation destination and hold a local bypass waypoint through brief congestion. Check the swept step for clearance. Select another waypoint when congestion persists, without running a global route search.
- Give movement and aiming separate control of facing. Movement turns remain bounded. A formation may fire while moving when it already faces a valid target. The first few strides accelerate and position orders ease into a small arrival radius before settling.
- Preserve attack ranges. Opposing centers leave 2.52 map units of clearance instead of 2.35. A formation that has reached a target's range tolerates a small separation for up to four ticks before following again. Larger retreats and active charge approaches still prompt an immediate response.

New local v5 battles record `movement: "stable-v1"`. Archived v5 setups without that field retain their original solver, independently of their commander revision. The new movement runs from deterministic state and replayed orders. Older preview builds do not reproduce the new revision.

## Paired evidence

Both variants use the same inputs and seeds. The showcase uses the Phase 34C generated countryside, seed 34021. The 15v15 case uses the same map and scripted opening orders. The isolated walk, pike engagement, and stationary-neighbor bottleneck are controlled probes.

| Metric | Archived | Stable |
| --- | ---: | ---: |
| Showcase opposing movement and aim turns | 209 | 0 |
| Showcase charge impacts | 3 | 3 |
| Showcase opposing pair-ticks closer than 2.52 | 108 | 0 |
| Bottleneck direction reversals | 36 | 0 |
| Bottleneck mover arrived | No | Yes |
| Opposing pike pair-ticks closer than 2.52 | 109 | 0 |
| Opposing pike clash events | 10 | 10 |
| 15v15 sharp course changes | 72 | 7 |
| 15v15 stalled formation-ticks | 220 | 156 |
| 15v15 order replacements | 4 | 2 |
| 15v15 median simulation milliseconds per tick | 0.355 | 0.360 |

A sharp course change exceeds about 37° with the same order. A reversal exceeds 90°. Stall counts begin after four successive attempted ticks without movement and can include deliberate turns. The larger battle gained short pauses despite losing sustained stalls. Pair-ticks are a center-distance proxy, so they do not establish whether two rendered footprints overlap. The isolated move completed in each revision and had no reversals. Showcase objective totals were 132 blue and 63 red before, and 143 blue and 60 red after, in strategic point-ticks. The larger probe moved from 158/28 to 194/34. These trajectory and outcome differences are why the new movement is versioned. The timing comparison used ten alternating measured runs per revision on the same development machine and excludes browser rendering and diagnostic counters.

[Before capture](before.mp4) · [After capture](after.mp4) · [Raw counters](metrics.json) · [Capture metadata](captures.json)

Both captures show the same replay window from 0:09 to 0:33 with an identical fixed camera in the headed optimized preview. Source cadence averaged 44.6 FPS before and 48.9 FPS after. Each is an uninterrupted gameplay capture, encoded at 1080p and 30 FPS.

## Reproduce locally

From `web/`, with Playwright Chromium installed and FFmpeg on PATH or set through `FFMPEG_EXE`:

```powershell
node scripts/prepare-phase34c.mjs
node scripts/diagnose-formation-movement.mjs --baseline
node scripts/diagnose-formation-movement.mjs --record --report
npm run build:local-preview
node scripts/capture-movement-comparison.mjs
```

A local bypass does not guarantee passage through a moving crowd. The 15v15 probe completed fewer position orders by tick 250 (13 versus 17) and recorded more bypass steps. Stationary auto-aim still chooses among nearby targets. These results cover specific fixtures and do not establish balance or movement quality on all maps.
