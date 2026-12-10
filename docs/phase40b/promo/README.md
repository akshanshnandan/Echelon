# Phase 40B promotional checkpoint

None of these videos have been posted. All gameplay is recorded replay playback rendered from digest-verified recordings. It is not live inference.

## Recommended post: learning video v2

- **File:** [echelon-learning-x-v2.mp4](echelon-learning-x-v2.mp4). 25.00 s, 1920 × 1080, 30 FPS, H.264 High (yuv420p, BT.709 limited range), AAC LC stereo at 48 kHz and 192 kb/s, faststart.
- **SHA-256:** `b60e4e64899eb1830ccef373603a3480b73a50abb97ea9e851c6971680f4fa7f`
- **Still:** [promotional-still-v2.png](promotional-still-v2.png)
- **Built by:** `web/scripts/make-phase40b-promo-v2.py` from the same 600 verified frames as v1. Cards come from `web/scripts/render-phase40b-promo-cards.mjs`, rendered in Echelon's Cormorant display face. The score is the original procedural score from v1.

**Why v2 exists.** v1 used 36–62 px captions, which are unreadable on a phone. It also omitted the 500k result and the caveat that the setup changed. v2 fixes this with:

- Headlines of 104–132 px and labels of at least 52 px.
- A 1.33× crop of the battle footage.
- A ledger card with 100k 70/72, 500k 61/72 and pilot 0/64.
- A closing card saying "Not just more training", naming the changed action menu, observations and reward, and noting the small grid and single trained seed.

**Timeline**

| Time | Content |
| --- | --- |
| 0–3 s | Hook: "My first RTS AI lost 64 of 64 battles", over combat |
| 3–7 s | "So I changed how it chooses its orders", over the approach |
| 7–20 s | Battle, tagged "Recorded replay · not live / Blue: trained AI · Red: Balanced" |
| 15.5–20.5 s | Results ledger |
| 20.5–25 s | Caveat and the Echelon wordmark, over the held final frame |

**Provenance.** The source is the same as v1: the 100k material-reward candidate PPO (Blue) against the handcrafted Balanced general (Red), 4v4 Crossroads, held-out seed 81001.

- Source file: [`docs/phase38c/material-replay.json`](../../phase38c/material-replay.json)
- Replay digest: `ef30e7b28aa47a48cd11aa04e1c3413151eefd21343d9a686450226fed472dc5`
- File SHA-256: `4010acf2890ea6d916c1e202e25b7b2c2bb9ef80e87db87fc46e2f8efc5059f9`

**Results it cites.** All three numbers come from the [Phase 38C report](../../phase38c/README.md):

- Pilot: 0/64 (Phase 38B).
- 100k: 70/72.
- 500k: 61/72.

The 0/64 pilot and the 70/72 result are from different experiments. The candidate action menu, observations, material reward and training budget all changed. The video does not claim that extra training alone caused the improvement. No training, tuning or checkpoint selection was done for this video.

> **Correction (2026-12-09).** These counts are evaluation battles. Counted as distinct games (seeds 81001 and 81003 produce identical games on fixed Crossroads), they are pilot 0/56, 100k 62/64 and 500k 53/64. Any reuse of this video or caption should quote the distinct counts alongside; see the [claims audit](../../workstreams/c-ai-claims.md). The video itself is unchanged.

**Validation.** The video decodes in full with FFmpeg: 750 frames, 25.00 s. The contact sheet and the closing frame were inspected visually.

**X caption (271 characters)**

> My first RTS AI lost all 64 held-out battles. I changed how it picks orders (new action menu, observations, reward) and trained again: 70/72 at 100k vs handcrafted generals, 61/72 after 500k. Not just more training. Verified recorded replay, not live. playechelon.org

## Concept 1: Aggressive vs Defensive

- **File:** [echelon-aggressive-vs-defensive.mp4](echelon-aggressive-vs-defensive.mp4). 1920 × 1080, 30 FPS, H.264 High, AAC LC stereo at 48 kHz.
- **Duration and SHA-256:** 21.60 s (648 frames) · `bbf13d13766fc115046f773cd8554ead48213ac432435049ddf04e0222b07b0e`
- **Still:** [aggressive-still.png](aggressive-still.png) (frame at 6 s)
- **Built by:** `web/scripts/make-phase40b-aggressive.mjs`. It re-verifies the replay digest, asserts an Aggressive (Blue) win over Defensive (Red), and reads the routed count and result reason from the recording.
- **Frames:** `node web/field-arena/capture-gameplay.mjs --v2 --frames-only --clip=aggressive-clash:195:475:80:55:3.4`. These are 1,680 genuine renderer frames covering ticks 195–475 (gitignored under `runs/`). The new `--clip` and `--frames-only` options only choose a window and camera from the same verified showcase.

**Timeline**

| Segment | Content |
| --- | --- |
| Opening | 3.5 s at 1× from first contact |
| Main fight | Shown at a labelled 5× speed |
| Close | Final captured frame held for 8 s under the result and closing cards |

**Provenance.** The source is the committed Phase 38A showcase:

- Source file: [`docs/phase38a/showcase.json`](../../phase38a/showcase.json)
- Match: Aggressive (Blue) vs Defensive (Red), 15v15, generated countryside, development seed 1001, decision cadence 10 ticks.
- Battle digest: `2b08e92ba3f1de2be15f67e5ebb74f0f07d0f5f665debe6421907ea68db49bf8`
- File SHA-256: `501f9028f263ad89cfcab7786323fa1662bf3961157e6cb42e612d7d9702d941`

The verified final state at tick 1137 shows:

- Blue wins by "Army broken".
- All 15 Red regiments are routing.
- 7 of 15 Blue regiments are routing.

The capture ends at tick 475, so the result card states the final result from the recording ("Army broken at tick 1137: 15 of 15 Defensive regiments routed") rather than showing it on screen. The "97 of 108" figure is Aggressive's record in the [Phase 38A development benchmark](../../phase38a/README.md) against Balanced, Defensive and Maneuver. Both generals are handcrafted; neither is a learned model.

**X caption (226 characters)**

> I gave one AI general a single instinct: attack. Here it meets a defensive general in a 15v15 Echelon battle (recorded replay, 5× speed). Every Arena battle is a deterministic replay you can verify. playechelon.org

## Concept 2: Interface before and after

- **File:** [echelon-redesign-before-after.mp4](echelon-redesign-before-after.mp4). 15.40 s, 1920 × 1080, 30 FPS, H.264 High, AAC LC stereo at 48 kHz.
- **SHA-256:** `a0cc6ea0dcc5604a431623629956da7b1a1818e7a6c6c67fa690bdd5797460b5`
- **Built by:** `web/scripts/make-phase40b-before-after.mjs`. It frames committed screenshots, adds left-wipe transitions, and uses an original procedural score.

**Comparisons**

| Screen | Before | Now |
| --- | --- | --- |
| Main menu | `docs/phase40/before/home-desktop.png` | `docs/phase40b/home-desktop.png` |
| Recruitment | `docs/phase40/before/army-builder.png` | `docs/phase40b/recruitment/ledger-desktop.png` |

The closing card says the battlefield redesign is still in progress.

> [!NOTE]
> This is the weakest of the three videos. The battle screen is deliberately left out because it has not changed enough yet. Re-run the script with new `PAIRS` after the battle HUD, soldier and terrain milestones, which will give a much stronger comparison.

**X caption (178 characters)**

> Rebuilding Echelon's interface, one screen at a time. Fewer buttons, parchment orders, illustrated regiments. Next up: the battlefield itself. Real screenshots. playechelon.org

## M2 checkpoint: design system before and after

- **File:** [echelon-m2-design-system.mp4](echelon-m2-design-system.mp4). 15.40 s, 1920 × 1080, 30 FPS, H.264 High, AAC LC stereo at 48 kHz.
- **SHA-256:** `70c4eca3756b37cb9ac72e9680c20f726e0817de7cfcfb529e72e7f853845a5f`
- **Built by:** `ECHELON_BEFORE_AFTER=m2 node web/scripts/make-phase40b-before-after.mjs docs/phase40b/promo/echelon-m2-design-system.mp4`

| Screen | Before (Phase 40 baseline) | Now (M2) |
| --- | --- | --- |
| Main menu | `docs/phase40/before/home-desktop.png` | `docs/phase40b/design-system/home-desktop.png` |
| Replay archive | `docs/phase40/before/replays.png` | `docs/phase40b/design-system/replays-desktop.png` |

The "Now" frames come from `web/scripts/capture-phase40b-design-system.mjs`. The battle screen is still excluded until M5.

**X caption (207 characters)**

> Echelon now speaks one visual language: parchment orders, two typefaces, one header on every page, and a Back button that stays in the game. Battle HUD is next. Real before/after screenshots. playechelon.org

## M3 checkpoint: Simple and Commander modes

- **File:** [echelon-m3-interface-modes.mp4](echelon-m3-interface-modes.mp4). 15.40 s, 1920 × 1080, 30 FPS, H.264 High (yuv420p), AAC LC stereo at 48 kHz.
- **SHA-256:** `2fc71992a652f2540eabbd010cf1e0a9b8c1d0c3317789e5f357a15dc68fa7ef`
- **Built by:** `ECHELON_BEFORE_AFTER=m3 node web/scripts/make-phase40b-before-after.mjs docs/phase40b/promo/echelon-m3-interface-modes.mp4`
- **Source frames:** `docs/phase40b/interface-modes/`, captured by `web/scripts/capture-phase40b-interface-modes.mjs` from a real V2 quick battle on the dev server. Simple deck, Commander deck, and Simple Mode's "More orders" menu. No mock-ups and no fabricated gameplay.

**X caption (206 characters)**

> Echelon now has Simple and Commander modes. New players get the essential orders; veterans get every formation, tactic and reading. Same battle, same rules. Switch any time, even mid-battle. playechelon.org

## M4 checkpoint: visual recruitment

- **File:** [echelon-m4-recruitment.mp4](echelon-m4-recruitment.mp4). 15.40 s, 1920 × 1080, 30 FPS, H.264 High (yuv420p), AAC LC stereo at 48 kHz.
- **SHA-256:** `9b081919cc935cf031c45cdf18a174c8f36a7e0ee552cacff457e7f4d035a9d2`
- **Built by:** `ECHELON_BEFORE_AFTER=m4 node web/scripts/make-phase40b-before-after.mjs docs/phase40b/promo/echelon-m4-recruitment.mp4`
- **Source frames:** before: `docs/phase40b/recruitment/before-m4/` (captured from the M3 commit); after: `docs/phase40b/recruitment/`, both captured by `web/scripts/capture-phase40b-recruitment.mjs` from the real Custom Battle page on the dev server. No mock-ups.

**X caption (222 characters)**

> Recruiting an army in Echelon is now a muster, not a form. Pick the battlefield, recruit regiments by card, see exactly why one is blocked, then review both armies and deploy. Real before/after screenshots. playechelon.org

## M5 checkpoint: battle HUD

- **File:** [echelon-m5-battle-hud.mp4](echelon-m5-battle-hud.mp4). 21.00 s, 1920 × 1080, 30 FPS, H.264 High (yuv420p), AAC LC stereo at 48 kHz.
- **SHA-256:** `0d4287c0fa16990132be176e4b639b2b39503acb0d8ebe3716d8fc209ed660b0`
- **Built by:** `ECHELON_BEFORE_AFTER=m5 node web/scripts/make-phase40b-before-after.mjs docs/phase40b/promo/echelon-m5-battle-hud.mp4`
- **Source frames:** before: `docs/phase40b/battle/before-m5/` (captured from the M4 commit); after: `docs/phase40b/battle/`, captured by `web/scripts/capture-phase40b-battle.mjs` from real quick battles on the dev server. The after-action report comes from a real 4v4 battle played to its end on a sped-up clock. No mock-ups.

**X caption (234 characters)**

> Echelon's battle screen is rebuilt: the field gets 82% of the screen, regiment cards show strength, morale and ammo at a glance, notices fade instead of piling up, and every battle ends with a real after-action report. playechelon.org

## M6 checkpoint: soldiers on the field

- **File:** [echelon-m6-battlefield.mp4](echelon-m6-battlefield.mp4). 21.00 s, 1920 × 1080, 30 FPS, H.264 High (yuv420p), AAC LC stereo at 48 kHz.
- **SHA-256:** `0e9bc3bddda8dc3770102807e2b838f1cb28ff5caa7cba0f6581d2a5c342ecaf`
- **Built by:** `ECHELON_BEFORE_AFTER=m6 node web/scripts/make-phase40b-before-after.mjs docs/phase40b/promo/echelon-m6-battlefield.mp4`
- **Source frames:** before: `docs/phase40b/graphics/before-m6/` (the M5 renderer); after: `docs/phase40b/graphics/`. Both captured by `web/scripts/capture-phase40b-graphics.mjs` from real quick battles on the dev server (full field, a 15v15 clash and an 8v8 close-up). The before and after battles are separate real-time runs, so casualty counts differ slightly. No mock-ups.

**X caption (234 characters)**

> Echelon's regiments are now soldiers instead of boxes: they march, fire volleys, cross bayonets and scatter when they rout, all driven by the real simulation. Woods and roads look natural too. Same rules, same replays. playechelon.org

## M7 checkpoint: one war council

- **File:** [echelon-m7-war-council.mp4](echelon-m7-war-council.mp4). 26.60 s, 1920 × 1080, 30 FPS, H.264 High (yuv420p), AAC LC stereo at 48 kHz, 3.25 MB.
- **SHA-256:** `e19d924b672b74542e76d1ec36e47baf1f493fa8cb45c60b9cb66aab7c14f2f6`
- **Built by:** `ECHELON_BEFORE_AFTER=m7 node web/scripts/make-phase40b-before-after.mjs docs/phase40b/promo/echelon-m7-war-council.mp4`
- **Source frames:** before and after captures of the same routes on the unified preview server:
  - multiplayer: `docs/phase40b/multiplayer/before-m7/` → `docs/phase40b/multiplayer/`, captured by `capture-phase40b-multiplayer.mjs` (a real two-browser match, with orders accepted by the server);
  - Arena: `docs/phase40b/arena/before-m7/` → `docs/phase40b/arena/`;
  - research: `docs/phase40b/research-hq/before-m7/` → `docs/phase40b/research-hq/`.

  The Arena and research battles are recorded replays, not live inference. No mock-ups.

**X caption (227 characters)**

> Echelon's multiplayer now uses the same battle screen as single-player, the lobby fits on one screen, and the AI Arena and research pages share the parchment-and-wood look. Same server, same rules, same replays. playechelon.org

## Version 1 (kept)

- **File:** [echelon-learning-x.mp4](echelon-learning-x.mp4). 25 s, 1920 × 1080, H.264 and AAC.
- **SHA-256:** `AB4ECC86…D7A2`
- **Built by:** `web/scripts/make-phase40b-promo.py`
- **Also kept:** [still](promotional-still.png) and [review sheet](review-contact.png)

Version 1 has the same provenance as v2. Its captions are small and it omits the 500k result, so v2 supersedes it for posting.

**Reproduce v1 and v2.** Install the Playwright dependencies and set `FFMPEG_EXE`. Then:

1. Run `node web/field-arena/capture-gameplay.mjs --material`. It verifies the digest before rendering 600 frames.
2. Run `py web/scripts/make-phase40b-promo-v2.py --frames runs/phase40b/material-capture/material-gameplay --ffmpeg <ffmpeg>`.
