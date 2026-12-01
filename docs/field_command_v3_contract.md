# Field Command v3 engine and interface contract

This contract is for `field-command-v3`, the local deterministic Field simulation in `web/src/gameplay`. It does not change Python Command v4, Classic, Expanded, existing research checkpoints, or v1/v2 Field recordings. The v3 mechanics are a new ruleset; its results must not be combined with historical v1/v2 balance comparisons.

## Setup and identity

- `Setup` keeps the v2 shape. Each side may draft **one through `setup.size`** formations. Size is the *maximum* (4, 8, or 15). Sides may have different counts and compositions. Each army must fit the selected crown budget and its artillery cap `ceil(size / 4)`. `validSetupV3` is authoritative for v3; historical validators remain unchanged.
- Unit IDs are dense, stable array indices: Blue `0..blue.length-1`, Red `blue.length..blue.length+red.length-1`. Never reuse or renumber an ID during a battle. All targeting, casualty attribution, replay and inspection lookups use these IDs. Do not offset Red by `setup.size`.

## Inspection

`inspectUnit(unit, ruleset, tick)` returns a read-only view with personnel, morale, stamina, ammunition, effective minimum and maximum attack range, current movement modifier, seconds until reload, activity and charge readiness. Range is in field units; time is in simulation seconds. A nullable field means the historical version did not record it. In particular, v1/v2 stamina, activity, charge and movement modifier are `null`, never estimated from unrelated fields. The v3 engine will supply these fields on every frame.

Activities: `holding`, `marching`, `engaging`, `reloading`, `charging`, `withdrawing`, `exhausted`, `routing`. Routing is involuntary; withdrawal is an organized order.

## Actions

- `{ type: "charge", ids: number[], target: number }`: mounted, effective formations only; target is an effective enemy ID. Requires sufficient energy and completed charge recovery. A rejected action returns `false` and does not mutate the frame.
- `{ type: "withdraw", ids: number[], point: { x, y } }`: effective friendly formations, destination inside the map. A bounded temporary vulnerability applies; resending the order cannot reset its duration. Group destinations preserve relative spacing.
- Existing deploy, order, cancel and rally payloads retain their meanings. Charge and withdrawal are v3 only. `UnitV3` exposes `energy`, `chargeUntil`, `chargeReady`, `withdrawalUntil`, and `activity`; tick counters are simulation ticks.

## Time and compatibility

Simulation advances in fixed `0.2` second ticks. Session playback speed multiplies the number of simulation ticks per wall-clock second; it does not alter per-tick combat, cooldown, energy or morale rules. Replay verification reconstructs the version-specific engine from actions and checks every frame and event. Historical v1/v2 recordings continue through their original engines.
