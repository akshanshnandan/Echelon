# Trailer provenance

This file records where every frame and sound in the two Echelon trailers comes from, and what each one may claim.

| Trailer | File (outside git) | Kind |
|---|---|---|
| One: "The Battle of Intelligence" (26.6 s, v3) | `Echelon-media\trailers\echelon-t1-battle-of-intelligence-v3.mp4` | **Real replays**, re-rendered with cinematic cameras |
| Two: "The War Never Sleeps" (53 s) | `Echelon-media\trailers\echelon-t2-the-war-never-sleeps.mp4` | **Concept / future vision**, fully scripted, labelled on every frame |

## Trailer One: the replays it uses

Every unit position, order, volley, charge, rout and result in Trailer One comes from these two recordings. `trailers/tools/extract-replay.mjs` reproduces each recording through the **unchanged** game engine (`web/src/multiplayer/match.ts` `OnlineMatch`, the same path as `verifyOnline`). It aborts unless three things match the recording exactly: the replay digest, the command count and the final state. It then writes per-tick snapshots, which the trailer renderer reads and never simulates.

Source: branch `recovery/phase38c-interrupted`, commit `c62e1b8`, at `docs/phase38b/` and `docs/phase38c/`. This is read-only research output. See `docs/phase38c/README.md`.

| | Failed learned general (0:00–0:06.6) | Improved general (0:06.6–0:26.6) |
|---|---|---|
| Recording | `docs/phase38b/pilot-replay.json` | `docs/phase38c/material-replay.json` |
| Recording sha256 | `53b465a8ff41b5207ab82ad5e8d35968df8dba7bd6f510540a5d8a5823f192e5` | `4010acf2890ea6d916c1e202e25b7b2c2bb9ef80e87db87fc46e2f8efc5059f9` |
| Replay digest (`field-v5-online-v1`) | `0f3bf5a6f22a579cc4f7fba7bc0a87c90fffed1a54a29915de052923524bf838` | `ef30e7b28aa47a48cd11aa04e1c3413151eefd21343d9a686450226fed472dc5` |
| Extracted snapshot file | `Echelon-media\trailers\data\pilot-53001.json` (sha256 `2fbf653d…7299e3`) | `Echelon-media\trailers\data\material-100k-81001.json` (sha256 `0fb4dcfc…dd3eb`) |
| Policy (Blue) | Phase 38B PPO pilot, final checkpoint (2,048 training decisions, legacy uniform-mask candidate menu without facing/destination/terrain) | Phase 38C candidate-action MaskablePPO, `shaped-100k` checkpoint (`runs/candidate-100k-shaped/step-100000.zip`) |
| Opponent (Red) | Handcrafted general, `balanced` | A handcrafted general; see the note below |
| Scenario | Held-out seed 53001, 4v4 Crossroads, Vanguard rosters, Officer, classic | Held-out seed 81001, 4v4 Crossroads, Vanguard rosters, Officer, classic |
| Outcome | **Red wins, Blue army broken** at tick 573. Blue held the objective 0 ticks, Red 187. | **Blue wins, Red army broken** at tick 393 |
| How the scenario was verified | `docs/phase38b/pilot-results.json` `matches[0]`: policy `ppo`, seed 53001, crossroads, opponent balanced, side blue. Its digest equals the recording's. | `scripts/assemble_candidate_report.py` copies `runs/candidate-held-shaped/replay.json`, which `candidate_experiment.evaluate` writes for the 100k held-out evaluation (`docs/phase38c/SDK.md`). See the next paragraph. |

**Why the improved replay is seed 81001 against a handcrafted general.** `evaluate()` walks the grid in a fixed order: seeds `[81001, 81002, 81003]`, then maps `[crossroads, forest, river]`, then opponents (the four handcrafted generals first, then three scripted references), then sides blue/red. It keeps the first PPO game, and replaces it with the first PPO **win** if that first game was not a win. The recording is a Crossroads game won by Blue, so the learner played Blue and won. The 100k checkpoint lost only 2 of its 72 handcrafted games, so a Blue win must occur among the first handcrafted cases of seed 81001 on Crossroads, before any scripted reference. Per-match digests for the 100k run are not published, so we do not name which of the four handcrafted personalities it was. The tag therefore says "handcrafted general".

### Numbers on screen, and how they are qualified

- **"0 WINS / 64 MATCHES"**: the Phase 38B pilot's held-out result (`docs/phase38c/README.md`: "lost all 64 held-out games").
- **"70 WINS / 72 HELD-OUT MATCHES"**: the 100k candidate checkpoint against the four handcrafted generals on held-out seeds 81001–81003 (`docs/phase38c/README.md`). The qualifier gets its own beat right after the number (0:21.5–0:23.9): "VS. FOUR HANDCRAFTED AI GENERALS" and "The action setup and evaluation also changed." The provenance footer also says "vs HANDCRAFTED AI" throughout the improved section.
- **Distinct-game audit** (`docs/workstreams/c-ai-claims.md` D1/D2, commit `0f6c544` on `feat/ws-c-live-ai`). On the fixed Crossroads map, seeds 81001 and 81003 produce byte-identical games, so the /72 total counts some games twice. Counted once each, 70/72 is **62/64 distinct games**, and the pilot's 0/64 is **0/56**. The owner approved v3 with the published figures on screen, and the distinct-game numbers go in the post copy (`Echelon-media\marketing\t1\POSTS.md`, Reply 1).
- **Not used:** the 500k continuation (61/72). The trailer makes **no claim that longer training caused the gain**: the candidate menu was redesigned (facing, destination, terrain), the training budget grew (pilot 2,048 decisions vs 100k), and the evaluation grid changed (seeds 53001–53004 × 2 maps vs 81001–81003 × 3 maps; both used held-out seeds, both seats and the same four handcrafted opponents). No single change can be credited; the 500k result only shows that training beyond 100k did not help.
- Every Trailer One battle frame carries a provenance tag (REAL REPLAY · policy · seed · outcome) and a "BLUE = THE LEARNED AI GENERAL" key. The 2.5 s end card carries neither.

### What is presentation, not simulation

- **Representative figures.** The engine simulates formations. The renderer draws soldiers, horses, flags and smoke at each simulated formation's position, frontage and facing, but individual figure poses are decorative.
- **Effects are triggered by the replay's own events** (`volley`, `arrows`, `charge`, `clash`, `route`, …). Their timing and position come from the recording.
- **Scenery.** The farmhouses, distant town, tree clumps and grass are decorative. The roads and woods follow the map features that the engine returns for Crossroads (`web/src/gameplay/terrain.ts` `patches`).
- **"Gold arcs" (0:06.6–0:10)** draw destinations the learned general actually issued, taken from the recording's `commands`.
- **Time remapping and cameras.** Shots show selected tick ranges at chosen speeds and angles, but events stay in order and are never reassigned to other units. No cannon appears, because the 4v4 Vanguard roster has none.

## Trailer Two: concept

Trailer Two is fully scripted (`trailers/films/two.js`): the armies, nations, the city, the campaign map, the orders and the dispatch events are all invented. It does **not** use the game engine or any replay. **"CONCEPT · FUTURE VISION — NOT GAMEPLAY"** is drawn on every frame, and the end card reads "A FUTURE VISION". It makes no gameplay, feature or release-date claims. It does not say "Coming Soon" and shows no accounts.

## Visual assets

All geometry, terrain, textures and the campaign-map artwork are generated procedurally by the code in `trailers/engine/` and `trailers/films/`. No third-party 3D models, textures, photos or AI-generated images are used.

| Asset | Source | Licence |
|---|---|---|
| Cinzel (titles) | Google Fonts, `ofl/cinzel` (local copy `Echelon-media\trailers\fonts\Cinzel-Variable.ttf`) | SIL OFL 1.1 (`Cinzel-OFL.txt` alongside) |
| Source Sans 3 (tags, body) | Repository `web/public/webfonts/` | SIL OFL 1.1 |
| three.js | Repository `web/node_modules/three` | MIT |

## Audio

The music is an original orchestral score rendered from **VSCO-2 Community Edition** samples (Versilian Studios, **CC0-1.0**) by `trailers/audio/`. It uses no commercial soundtrack, no library cue, no AI music and no choir. Sound effects are recorded public-domain, CC0 and CC BY / CC BY-SA files plus designed layers. See [audio/ASSETS.md](audio/ASSETS.md) and [audio/SFX_SOURCES.md](audio/SFX_SOURCES.md). The CC BY attributions to publish with each trailer are in the `*_sfx_credits.json` list written next to each final mix (`Echelon-media\audio\t1_locked\`, `t2_locked\`). Only the files actually used in that mix are listed.

Loudness and peaks were **analysed** (ffmpeg `ebur128`, pyloudnorm, true-peak, silence scan, spectrograms). Nobody listened.

## Rules followed

- No reserved final-test scenarios were used. The 81001–81003 pool is already opened and reported, and nothing here trains or selects on it.
- Engine, observation/action encoding, rewards and checkpoints are untouched: the trailer code only reads recordings.
- Rendered video, frames and audio stay out of git, under `C:\Users\aksha\Desktop\Echelon-media\`.
