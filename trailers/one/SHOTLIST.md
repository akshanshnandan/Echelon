# Trailer One: "THE BATTLE OF INTELLIGENCE" (v4, 26.6 s), shot list

Every battle frame is a **genuine recorded replay**, re-rendered through the trailer's Three.js renderer (`trailers/engine`, `trailers/films/one.js`).

- **From the replay frames and events:** unit positions, facing, formation, activity, casualties, volleys, charges and routs.
- **Presentation only:** the camera, lighting, smoke and figure animation.

Provenance of both replays is in [../PROVENANCE.md](../PROVENANCE.md). Every battle frame carries two burned-in labels: a provenance footer, and a key reading "BLUE = THE LEARNED AI GENERAL".

Sync points (`SYNC` in `films/one.js`; the score and SFX cues are built from them):

| Sync point | Time (s) |
|---|---|
| hit | 0 |
| defeat | 2.4 |
| pivot | 6.6 |
| battle | 10.0 |
| resolve | 21.4 |
| end | 26.1 |

| Time (s) | Shot | Replay / ticks | Camera | On-screen text | Sound (synced to replay events) |
|---|---|---|---|---|---|
| 0.0–2.4 | Red cavalry crashes into the pilot's line | pilot seed 53001, ticks 149–154 | low, angled, close; in motion from frame 1 | MY FIRST RTS AI / LOST EVERY BATTLE. | Orchestral hit at 0, gallop on the replay's charge, impact on charge_hit 152 |
| 2.4–4.6 | The pilot's line breaks | pilot, 203–216 | ground tracking | 0 WINS / 64 MATCHES | Defeat chord at 2.4; rout cue on unit 0's route event |
| 4.6–6.6 | The broken line flees | pilot, 216–236 | tracks the routing unit | (continued) | Gallop on the charge at tick 220; whoosh into a dip to black at 6.6 |
| 6.6–10.0 | The learned general's orders (gold arcs = destinations it actually issued) | candidate 100k, seed 81001, ticks 0–106 | slow high drift | A DIFFERENT APPROACH / TO DECISIONS. · "gold arcs = orders the AI general actually issued" | Flags and wind bed, rising strings |
| 10.0–11.6 | Archers loose | 100k, 106–114 | ground level behind the archers | (none) | Battle cue at 10.0; arrow releases and impacts |
| 11.6–13.4 | The volley | 100k, 134.5–141 | close along the line | (none) | Volley on the replay's volley tick |
| 13.4–15.8 | Blue cavalry charges | 100k, 155–164.5 | low three-quarter flank tracking with the blue regiment | (none) | Gallop and charge on ticks 157/160; impact on charge_hit |
| 15.8–17.4 | The enemy archers break | 100k, 194–226 | overhead (sun raised to 42° for this shot only) | (none) | Rout cue on the route event at tick 200 |
| 17.4–19.4 | Blue cavalry routs the red horse | 100k, 228–244 | low flank, regiment-follow | 62 WINS / 64 / DISTINCT HELD-OUT GAMES | Charge at tick 230; rout at tick 242 |
| 19.4–21.4 | The enemy line routs | 100k, 374–393 | low, off the end of the blue line, red line routing across frame | (continued) | Rout cues on ticks 382 and 393 |
| 21.4–24.0 | Crane up over the victorious blue line | 100k, 393–410 | rising crane | VS. FOUR HANDCRAFTED / AI GENERALS · "The action setup and evaluation also changed." | Resolve chord at 21.4 |
| 24.0–26.6 | End title over the field | 100k, 410–424 | slow wide | ECHELON / playechelon.org | Tail, fade to black from 26.15 |

Provenance footers:
- **0–6.55 s:** "REAL REPLAY · FIRST AI GENERAL (BLUE) · HELD-OUT SEED 53001 · DEFEAT"
- **6.65–23.95 s:** "REAL REPLAY · 100K CHECKPOINT (BLUE) vs HANDCRAFTED AI · HELD-OUT SEED 81001 · WIN"

## Notes

- **No artillery** is shown or heard, because neither replay contains guns. Every charge in both recordings is made by heavy cavalry (units 3 and 7).
- **Figures are representative:** one figure per 2–6 recorded soldiers, depending on arm. Pikes are drawn 3.4 m long, levelled by rank. Scenery outside the battlefield (hills, hamlets, a hill fort) is decorative.
- **Numbers on screen** are the documented evaluation results:
  - 0/64 held-out for the first PPO pilot (it lost all 64 battles; 56 distinct games).
  - 62/64 distinct held-out games for the candidate-action 100k checkpoint against the four handcrafted generals. That is the documented 70 of 72 evaluation battles, deduplicated by replay digest: seeds 81001 and 81003 produce identical games on fixed Crossroads (`docs/workstreams/c-ai-claims.md`).
  - The 500k continuation (61 of 72; 53 of 64 distinct) is not used.
- **The trailer does not claim that longer training caused the gain.** The action representation and the evaluation changed, and the qualifier beat says so on screen.

## v1 to v3

The v1 cut was rejected in board #71 for seven defects. Each was fixed:

1. Pikes shortened and ordered.
2. Mobile-size tags, and a separate qualifier beat.
3. Faster open, shorter end card.
4. A persistent "blue = AI" key and blue cavalry hero shots.
5. Brighter grade.
6. Mono-safe mix.
7. Arcs kept off the titles, and no rear close-up.

## v3 to v4 (claims correction, board #175–#180)

- **Headline:** "70 WINS / 72 HELD-OUT MATCHES" became "62 WINS / 64 DISTINCT HELD-OUT GAMES". v3 double-counted identical games.
- **#119 polish, at the same shot timing and ticks:**
  - The cavalry charge (13.4–15.8 s) is now framed in three-quarter rather than from behind.
  - The overhead (15.8–17.4 s) uses a higher sun, so long shadows no longer band the frame.
  - The 19.4–21.4 s shot moved off the end of the blue line, so the headline card no longer sits over a rear view of box infantry.
  - The qualifier sub-line is up from 44 px to 52 px.
- **Render fix:** `render()` now applies the look before aiming the shadow camera. This only matters when a shot changes the sun angle.
- **Audio:** the v3 locked mix is reused unchanged. Sync points and replay ticks are identical.
