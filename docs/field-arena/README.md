# Field Command v3 Arena

This local, headless Arena runs two built-in generals against the same TypeScript Field Command v3 engine used by the game. It is a separate experiment from Python Command v4. Its results and model inputs belong to Field Command v3.

## Run locally

Use Node 24 and run these commands from the repository root.

```sh
npm --prefix web ci
node web/field-arena/run.mjs --seeds 1000,1001 --sizes 4,8,15 --out runs/field-arena/pilot
node web/field-arena/run.mjs --verify runs/field-arena/pilot/matches/0000.json --frames runs/field-arena/pilot/replay.json
```

The tournament writes a benchmark JSON, a Markdown report and one detailed JSON recording per battle. Use a new output directory for each run. The default grid covers Crossroads and Orchard Vale at the selected limits, with the existing Outriders and Bulwark presets and Officer difficulty. For a custom legal setup or partial roster, call `playMatch` with a development Scenario containing a Field v3 Setup and two built-in Agent descriptors. Field v3 validates map, roster, crowns, artillery and formation limits.

## Engine and deployment

The runner constructs FieldV3 and drives its fixed 200 ms steps directly. There is no browser, Canvas, audio or wall-clock dependence in simulation. The runner never calls the browser recorder's automatic Red commander. FieldV3 owns movement, combat, morale, casualties, objective scoring, tiebreaks and termination. Arena setup applies seeded vertical offsets to the existing deployment slots, then pairs each map, limit and seed with a return leg. The return leg swaps rosters and sides, rotates each entrant's initial positions 180 degrees, preserves its random stream, and reverses action application order. The engine's normal resolution order and the scripted commander's own lane choices can still produce side differences.

## Observation and action protocol

| Contract | Version | Contents |
| --- | --- | --- |
| Rules | field-command-v3 | Existing Field Command engine |
| Observation | field-observation-v1 | Tick, controlling side, objective totals, map, field bounds, center and detached unit readings and active orders for both sides |
| Actions | field-action-v1 | Index into the current seat's ordered menu |
| Agent | Built-in ID plus revision 1 | Declares all three compatible versions. Scripted difficulty is pinned by scenario |

The observation is full information. Unit IDs are the engine's dense IDs for the current match. The runner supplies the legal list, beginning with pass. Each active own formation can receive single-unit moves to three objective positions, attack a fighting enemy, stop an existing order, or withdraw toward its side. Cavalry can charge legal targets within the Arena menu's 11-unit range. The menu is a bounded research action space. It omits arbitrary coordinates, queues, group orders and rally.

Only a current `{tick, side, index}` for the authorized seat is accepted. Stale ticks, wrong seats, duplicate choices, extra payload fields and out-of-range indices fail before mutation. Charge and withdrawal pass through the existing side-aware engine methods. The Arena-local move, attack and stop adapter applies the same single-unit order semantics to either side because browser dispatch is Blue-only. All policy IDs resolve to bundled code. No path, module, model upload or callback is accepted as an entrant.

## Baselines and budgets

| General | Decision and compute budget |
| --- | --- |
| Random | One choice every 15 ticks, uniformly sampled from its legal list using its seeded stream |
| Objective | Same cadence and action cap. Scores moves by distance to the center, existing orders and friendly crowding |
| Utility | Same cadence and action cap. Scores moves, nearby targets, charges and gun withdrawals using range, enemy morale and formation types |
| Scripted | Trusted adapter for the existing commander. Native cadence depends on difficulty, with additional tactical checks every 10 ticks. A single opportunity can replace or clear orders for multiple units |

The three Arena policies choose from their pre-order observations. They share an action cap, and their computation per choice differs. Scripted command counts measure changed unit queues, while the menu baselines count non-pass selections. Native charge and withdrawal events are also recorded by the engine. Each decision or native queue change records its tick and simulation time. Passes and opportunities have separate counters. Reported final fit morale excludes destroyed and routing formations and is absent when none remain.

## Evaluation and replay

The development round robin plays every unordered pair on both maps at every selected limit and seed. A win scores 1 and a draw scores 0.5. Provisional Elo starts at 1500 and updates once per mirrored pair with K=24 against the pair's average score. Ratings depend on matchup order and are descriptive for this grid.

Development seeds are 1000-1999. The 1000000-1999999 range is reserved for a future frozen evaluation and is rejected by this runner. Before opening that pool, commit a separate manifest with exact scenarios, engine and protocol versions, agent and artifact identities, scoring and analysis choices. Results from the reserved pool must never inform training, tuning or checkpoint selection.

Arena match JSON contains the initial deployment, decisions, outcome, casualties, objective totals, morale, engine event log and SHA-256. Verification checks the stored record then reruns the pinned built-ins and compares the regenerated digest. Timing and optional display frames are excluded from the digest. Use the same engine revision and Node version for reproduction. The frame export contains sampled-at-tick simulation states and events for a future display adapter. The existing browser import format assumes one human side and its original scripted opponent, so it cannot verify a two-agent Arena recording as a Field Command replay.

## Path to local training

1. Start with a persistent local Node worker that owns FieldV3 instances. A Python Gymnasium adapter can send reset and step messages over length-bounded JSON Lines. A step accepts an authorized legal index and advances to the next policy decision or terminal result. Batch observations across environments and keep opponent execution in Node to avoid a process round trip per simulation tick.
2. Freeze the observation encoding and action mask before training. Encode semantic action slots by own roster position, action kind, destination slot and target roster position. A padded fixed-size mask can be assembled from the current menu, with absent, unavailable and dead slots masked out. Version the encoder, action map, terminal reward and reset manifest together. Keep deterministic worker tests and benchmark serialization, inference and process overhead independently. Move to packed arrays or binary transport only if measurement warrants it.
3. Start with an offline local workflow and a documented model interface. Candidates can be exported to a bounded, data-only representation such as ONNX with a fixed operator allowlist, validated shapes and resource limits. Record a content hash, training data and settings, simulator and protocol versions, and local verification results before any future submission workflow. Python Command v4 observations and checkpoints remain tied to their original simulator.
