# Field Command v3 engine and interface contract

This contract is for `field-command-v3`, the local deterministic Field simulation in `web/src/gameplay`. It does not change Python Command v4, Classic, Expanded, existing research checkpoints, or v1/v2 Field recordings. The v3 mechanics are a new ruleset; its results must not be combined with historical v1/v2 balance comparisons.

## Setup and identity

- `Setup` keeps the v2 shape. Each side may draft **one through `setup.size`** formations. Size is the *maximum* (4, 8, or 15). Sides may have different counts and compositions. Each army must fit the selected crown budget and its artillery cap `ceil(size / 4)`. `validSetupForVersion` routes v1/v2 to their historical validator and v3 to `validSetupV3`; saved armies and challenges should validate against their recorded version.
- Unit IDs are dense, stable array indices: Blue `0..blue.length-1`, Red `blue.length..blue.length+red.length-1`. Never reuse or renumber an ID during a battle. All targeting, casualty attribution, replay and inspection lookups use these IDs. Do not offset Red by `setup.size`.

## Inspection

`inspectUnit(unit, ruleset, tick)` returns a read-only view with personnel, morale, stamina, ammunition, effective minimum and maximum attack range, current energy/morale movement modifier, seconds until reload, activity and charge readiness. Terrain and active charge further modify movement; the modifier shown here excludes both. Range is in field units; time is in simulation seconds. A nullable field means the historical version did not record it. In particular, v1/v2 stamina, activity, charge and movement modifier are `null`, never estimated from unrelated fields. The v3 engine supplies these fields on every frame.

Activities: `holding`, `marching`, `engaging`, `reloading`, `charging`, `withdrawing`, `exhausted`, `routing`. Routing is involuntary; withdrawal is an organized order.

## Actions

- `{ type: "charge", ids: number[], target: number }`: mounted, effective formations only; target is an effective enemy ID. Requires sufficient energy and completed charge recovery. A rejected action returns `false` and does not mutate the frame.
- `{ type: "withdraw", ids: number[], point: { x, y } }`: effective friendly formations, destination inside the map. A bounded temporary vulnerability applies; resending an active withdrawal cannot reset its duration. Group destinations preserve relative spacing.
- Existing deploy, order, cancel and rally payloads retain their meanings. Charge and withdrawal are v3 only. `UnitV3` exposes `energy`, `chargeUntil`, `chargeReady`, `withdrawalUntil`, and `activity`; tick counters are simulation ticks.

## Tactical rules

- Energy is 0–100. Ordinary movement costs 0.18 per tick; movement while charging costs 0.65 per tick, and an attack costs another 0.35. Resting restores 0.5 per tick. Issuing a charge costs 30 at once and starts a 65-tick recovery; its burst lasts at most 12 ticks. Energy and morale apply bounded movement and damage multipliers. The movement floor from energy alone is 0.72, and the morale factor bottoms at 0.82.
- Charge movement is 1.55 times normal before energy, morale and terrain factors. Woods and marsh cancel an active charge. Charge shock can occur once per order, only against the designated target at melee range. Frontal pikes mitigate the shock. The v2 passive momentum shock is disabled in v3 to prevent a duplicate bonus.
- Organized withdrawal sets a 16-tick vulnerability window (18% more incoming demand) and a 10% outgoing damage penalty. Reissuing an active withdrawal may change its destination but cannot extend that window. A group uses its slowest formation's pace. Routing remains involuntary and follows the previous engine's behavior.
- Eligible formations automatically attack within their ammunition-dependent range under the inherited v2 cooldown, artillery setup, terrain and simultaneous-hit rules. The v3 scripted opponent can order cavalry charges and artillery withdrawals using the same eligibility rules as the player.

## Time and compatibility

Simulation advances in fixed `0.2` second ticks. Session playback speed multiplies the number of simulation ticks per wall-clock second; it does not alter per-tick combat, cooldown, energy or morale rules. Replay verification reconstructs the version-specific engine from actions and checks every frame and event. Historical v1/v2 recordings continue through their original engines.

## Browser activation

New Quick Battles, training battles, and drafted battles use v3. Shared challenges and rematches retain their recorded ruleset. Editing a historical challenge creates a new v3 draft. Saved armies store their draft version for validation, including compatibility with presets saved before version labels were added, and can be recruited into new v3 battles. Verified replay imports select the original ruleset and show only the inspection fields available for that version.

Field Command v3 results use the existing v3 rules. Keep them separate from prior v1/v2 balance comparisons and the Command v4 research platform.
