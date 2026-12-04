# Field Command v5 experimental contract

This contract applies only to `field-command-v5-experimental`. The public default remains v3. Recorded v1, v2, v3, and v4 battles are selected by their stored version and use their original engines. The v5 simulation is deterministic from setup, seed, player actions, and tick order; the renderer only consumes snapshots and events.

## Setup and seed

V5 extends the existing `Setup` with optional `generated: { seed: uint32; archetype }`, `mode: "classic" | "multiple" | "elimination"`, `blueFaction` and `redFaction`, and parallel `blueSpecial` and `redSpecial` arrays. Omitted fields mean classic map, classic objective, neutral roster, and no variants. `doctrine` chooses the scripted commander's aggressive, balanced, or defensive policy independently of either faction. V5 accepts 4, 8, 15, and internal 25 formations per side; the recruitment UI exposes only the first three. The complete setup is stored in v5 replay metadata.

Map seeds are unsigned 32-bit integers. `generateBattlefield(size, {seed, archetype})` returns ordered ellipse patches. Archetypes are plains, countryside, forest, river, marshland, settlement, and pass. Terrain is mirrored across the map's vertical axis for paired opportunities. The central road spans both deployment areas and the objectives. Roads take precedence over woods and marsh in `groundAt`. Woods, marsh and roads affect movement and combat via the existing terrain rules; the river corridor is traversable marsh with road crossings. Patch geometry, seed, archetype, battlefield size and patch ordering are simulation inputs. `validateBattlefield` checks the seed, clear deployment sample points and the central route. There is no impassable terrain in this revision.

## New actions

All actions below require an active battle and blue formations with unique, valid IDs. Rejected actions make no change to stamina, cooldown, orders, or the replay action stream.

| Action | Eligibility and effect |
| --- | --- |
| `bayonet` / `charge` with `ids`, `target` | V4 eligibility still applies: active infantry outside square for bayonet, mounted troops for cavalry, enough energy, no active cooldown, live enemy. An in-range target starts immediately (10 field units for bayonet, 9 for cavalry). A distant target creates `chargeApproach`, follows the target and starts near 7 or 6 units respectively. Preparation costs no energy or cooldown. Cavalry cannot begin a charge from woods or marsh. |
| `hold` with `ids` | Clears orders, cancels any pending or active charge, holds position and recovers gradually when safe. Spent charge resources are not refunded. |
| `advance` with `ids`, `point` | Assigns spaced destinations at a shared pace based on the slowest selected formation. |
| `defend` with `ids`, `point` | Moves in spacing to the chosen position, then defends and recovers when safe. |
| `skirmish` with `ids` | Archer or rifle formations maintain distance from a nearby enemy. |
| `entrench` with `ids` | Eligible infantry or pikes prepare an earthwork for 20 ticks (4 seconds). The shared side budget is 1, 2, 3 or 4 placements at 4, 8, 15 or 25 formations. Moving abandons it permanently. |

Existing `order`, `formation`, `withdraw`, `cancel`, `rally` and deployment actions remain. Accepted movement and cancellation orders end pending charge approaches; active bursts cancel without a refund. Charge events include `charge_prepare`, `bayonet` or `charge`, `bayonet_hit` or `charge_hit`, `charge_failed`, and `charge_cancel`. The cooldown shown after an activated charge is its recovery state. Formation transitions and directional combat originate in v4 and continue in v5.

## Snapshot and outcomes

Each v5 unit extends `UnitV4` with `faction`, `special`, `stance`, `entrenched`, `entrenchUntil`, `chargeApproach`, `chargeApproachTarget`, and `chargeApproachUntil`. The frame adds optional `objectives: ("blue" | "red" | null)[]` and `defenseBudget: {blue, red}`. `ground` is exposed as read-only patches through the field instance. A renderer or Arena adapter should read setup, frame, patches and emitted events; it must not call `step` or modify those objects. The unit IDs and existing `kind` identifiers remain stable. Variant identity comes from `special`; presentation metadata and colors are centralized in `factions.ts`, while base units remain in `catalog.ts`. These objects are read-only input contracts for the separate rendering work.

Classic retains one central objective and its existing scoring. Multiple objectives uses three points; a side gains one control tick per uncontested point per simulation tick and wins at twice the classic hold threshold. Elimination ignores control and wins when the opposing army has no active formations. At time limit, multiple objectives compares control ticks then surviving personnel; elimination compares surviving personnel. Ties remain draws. The scripted opponent receives the same mechanics and no statistical bonus.

## Compatibility and abstractions

`recording.ts` routes v5 recordings to `FieldV5` and `commandV5`; older versions retain their original classes. The only base-class changes are optional validator injection and type widening needed to instantiate v5, with historical defaults intact. The neutral classic roster preserves the current mixed-era catalog. France, Britain and Prussia are gameplay abstractions inspired by Napoleonic doctrines, not claims of historical national superiority. Their special variants are Imperial Guard (`elite`), rifle infantry (`archer`) and Landwehr (`line`). The rifle variant's base identifier remains `archer` for engine and replay compatibility.
