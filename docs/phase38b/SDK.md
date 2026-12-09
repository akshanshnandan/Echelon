# Field Command V2 researcher SDK

## Run locally

Use Node 24 and Python 3.14 from the repository root. The Python dependencies are the pinned research versions in [requirements.txt](../../requirements.txt).

```powershell
npm ci --prefix web
python -m pip install -r requirements.txt
node web/field-arena/learning-worker.mjs --example
node web/field-arena/learning-worker.mjs --benchmark development
node web/field-arena/learning-worker.mjs --benchmark held-out
python -m echelon.field_learning.pilot --output runs/field-v2-pilot
python -m echelon.field_learning.pilot --output runs/field-v2-recheck --checkpoint runs/field-v2-pilot/final.zip
node web/field-arena/learning-worker.mjs --verify runs/field-v2-pilot/pilot-replay.json
```

Use a fresh output directory per run. The PPO command saves periodic and final checkpoints. Evaluation reloads the final archive and produces per-game metrics and a verified online-format replay. Replaying verifies the recorded command stream and result without loading model code. The replay is a Field V5 online recording. The standalone Arena currently imports Phase 38A Arena wrappers and its existing tactical replays. Use the verifier above for the pilot recording.

## Local general API

Start with [createObjectivePatrol](../../web/src/arena-v2/example-general.ts) and the [general interface](../../web/src/arena-v2/general.ts). Instantiate a policy per entrant and reset so private counters and seeded RNG state are isolated. The `field-v5-general-v1` observation supplies side, army size, bounds, objective points and a detached frame with units, tick, control and match phase. IDs are local to the current battle. The trusted local match accepts a `General` object or an explicitly registered policy ID. `--example` demonstrates a custom policy passed directly from code. The interface emits at most one command or null per opportunity. `OnlineMatch.submit` validates against the multiplayer command schema and enforces formation and target ownership and authoritative action eligibility. Both decisions see the same tick before orders are applied.

Pin the general revision, the engine movement revision, scenario, seed, cadence and roster pairing when publishing results. Cadence supports 5–30 ticks at 0.2 simulated seconds per tick and sizes 4, 8 and 15. There is a 4,000-command authority cap and the game enforces its own time limit. The trusted TypeScript callback watchdog flags decisions taking more than two seconds after they return. It cannot interrupt arbitrary code. The Python worker is local, receives no code or model paths, checks protocol versions and limits requests to 4,096 characters. It is a trusted research process with bounded battle setup and no network listener. External competitive hosting would need process isolation, hard time and memory limits, bounded input framing and a controlled policy packaging format.

## Numeric policy protocol

`field-v5-learning-v1` uses a persistent Node worker over stdin/stdout JSON Lines. Send `hello` to read the protocol and dimensions. Include `protocol` on later requests. `reset` takes a [scenario object](pilot-plan.json) including seed, map, mode, size, cadence, controlled seat, both roster preset names and the opponent ID. `step` takes a numeric action ID and returns the next observation, mask, reward components and termination. `replay` needs no additional fields and returns a verified recording after termination. Command and event order derive from the ticks in the recording. In evaluation, side-swapped legs keep the focal seat first in application order and keep its opponent's deterministic seed fixed.

- **370 observation values.** First ten are normalized elapsed time, own and enemy control, battle size, flags for three-point and elimination modes, three ownership values (+1 own, −1 enemy, 0 neutral/unused), and normalized cadence. Next are 15 own slots, then 15 enemy slots in stable roster order. Each slot has 12 values: present, unit-kind index divided by eight (line, elite, pike, archer, light, heavy, field, siege), perspective-normalized horizontal position, normalized vertical position, personnel ratio, morale divided by 120, energy divided by 100, ammunition ratio, routing, has order, formation encoding (+1 square, −1 column, 0 otherwise) and active ability restriction. Missing slots are zeros. X is reflected for Red; Y keeps map orientation. Terrain, facing and queued orders are absent from the numeric encoder.
- **91 actions.** Zero passes. For roster slot `i`, actions `1 + 6*i` through `6 + 6*i` move toward the top, middle or bottom objective lane, target the nearest active enemy, move 12 map units toward home, or hold. The home move is an ordinary order. It does not trigger the game's withdrawal ability. The three lanes are offset around the center in classic mode and use the three real objective positions in multiple mode. Targets and coordinates are resolved in TypeScript from the current frame. The boolean mask excludes idle-equivalent, missing and unavailable choices where applicable. The authority remains the final check. Invalid indexes and authority rejections are counted separately.
- **Rewards.** Terminal win/loss/draw yields +1/−1/0. Each decision also adds 0.15 times the change in own-minus-enemy control divided by the ruleset's objective threshold in ticks. Multiple mode uses point-ticks. In elimination mode objective reward is zero. Termination works at the game outcome, including the time limit. The environment does not truncate valid episodes.
- **Checkpoint compatibility.** The full-frame agent and numeric protocols have different affordances. V2 numeric checkpoints require the same order, coordinate conventions, action mask, action semantics and engine revision. The Command v4 models use a different simulator, feature vector and action menu.

Each step advances up to one cadence interval in the authoritative simulation without wall-clock sleeps or rendering. One persistent worker avoids loading Vite and the simulation on every decision. The sequential JSON bridge is simple to inspect and profile. It serializes the 370 values and 91 mask bits per step. For larger experiments, first measure separate engine, IPC and policy costs. Add batched independent matches per persistent worker if IPC dominates. Binary float32 observations and packed masks can reduce serialization overhead once there is a measured need.
