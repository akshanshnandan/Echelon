# Field Command v4 experimental tactical contract

This is a local Version 2 development ruleset, `field-command-v4-experimental`. The public launch build continues to create v3 battles by default. The preview requires Vite development mode on localhost and `?v2preview=1`; a production build cannot activate it. Python Command v4, research training, and Arena are untouched. V1, v2, and v3 Field replays still select their original engines and verify against their original frame and event streams. V4 recordings have a distinct version and are importable in local development builds only. V4 outcomes must not be pooled with v1-v3 balance reports.

## State and actions

Each v4 unit keeps the v3 fields and adds `formation`, `pendingFormation`, `formationUntil`, `bayonetUntil`, `bayonetReady`, `bayonetTarget`, `lastEngagement`, and `lastEngagementTick`. Facing remains a persistent angle in radians. Formation is `line`, `column`, or `square`; engagement is `front`, `flank`, or `rear`. Tick counters use the existing fixed 0.2-second simulation step. The optional setup `doctrine` is `aggressive`, `balanced`, or `defensive` and applies only to the v4 scripted opponent; the local preview defaults to balanced.

- `{ type: "formation", ids, formation }` selects eligible line or elite infantry. A line-column transition takes 8 ticks (1.6 seconds); entering or leaving square takes 14 ticks (2.8 seconds). Orders are atomic for the selected group. A formation cannot change again while transitioning.
- `{ type: "bayonet", ids, target }` selects active line or elite infantry against one active enemy no more than 10 field units away. It requires 45 energy, costs 35 immediately, lasts at most 15 ticks, and begins a 90-tick recovery. Square or a pending formation cannot charge. An invalid action changes no state.
- Existing v3 cavalry `charge`, `withdraw`, rally, movement, and deployment actions retain their payloads. V4 infantry bayonets have a separate target, event, melee hit, and recovery from mounted charge.

## Combat rules

- A unit turns at most 0.13 radians per tick toward a movement goal; column turns at 0.18, cavalry at 0.23. A turn larger than 0.35 radians stalls forward movement until aligned. When an enemy enters range outside a 0.5-radian firing arc, infantry turns at 0.16 radians per tick and artillery at 0.08 before firing. V4 resolution preserves this facing instead of snapping instantly to the target. Routing can still move immediately.
- Incoming direction compares the bearing from target to attacker with the target's facing. Cosine at least 0.5 is front, at most -0.5 is rear, and the rest is flank. Relative to a frontal hit, flank demand is 1.18 and rear demand 1.35; they add 2 and 4 morale shock respectively, reduced by up to 2 for nearby friendly support. A square has all-around facing protection for this calculation.
- Line is the baseline. Column moves at 1.28 speed, deals 0.78 damage, and takes 1.14 incoming demand. Square cannot advance, fires at 0.55 power, takes half mounted demand, but takes 1.13 infantry and 1.25 artillery demand. Transitioning moves at 0.55 speed, deals 0.7 damage, and takes 1.18 incoming demand.
- A bayonet hit is melee against its declared target within 2.8 units. It consumes no ammunition, deals 1.65 times infantry base damage before normal size and health factors, and adds 5 morale shock. Frontal pikes reduce the bayonet strength to 0.75 and cancel its extra shock. The first hit ends the burst; repeated orders cannot bypass the 90-tick recovery. Bayonet movement is 1.28 speed and costs an additional 0.45 energy per moving tick.
- One newly routed formation causes at most 3 morale loss to each nearby friendly within 11 units in that tick. This local shock never lowers a nonrouting formation below 27 morale, above the existing 24 route threshold. Direct combat can still break it.

## Scripted commander

The v4 commander reassesses every 30 ticks. Foot formations advance toward the objective and select nearby central threats; distant cavalry is not an unrestricted pursuit target. Guns hold behind the center and withdraw from a close threat. A pike or infantry guard screens available guns. Cavalry may approach an enemy flank before engaging. Infantry selects column for a long approach, line near contact, and square against nearby mounted threats. Eligible infantry can bayonet under doctrine-specific conditions. Aggressive pushes forward and charges more readily, balanced contests the center, and defensive holds a deeper line while still approaching the objective. Existing valid orders are retained between reassessments unless a meaningful target or position change occurs.

## Local preview

From the `Echelon-v2-tactical-engine` worktree:

```powershell
npm --prefix web ci
npm --prefix web run dev -- --host 127.0.0.1 --port 4180
```

Open `http://127.0.0.1:4180/field-command.html?v2preview=1` for the draft and choose Opponent doctrine. Add `&quick=1` to open a 4v4 battle immediately. Select line or elite infantry, then use **Line**, **Column**, **Square**, or **Bayonet** in the command deck. `B` chooses a bayonet target; `C` remains cavalry charge. The map and regiment panel show formation state, orientation, and recent flank/rear engagement. Remove `v2preview=1` to play the unchanged default v3 rules.
