# Workstream A — 3D battlefield

Branch `feat/ws-a-3d-battlefield`. Owner: battlefield-3d (with helpers terrain-3d, soldiers-3d,
effects-3d). Milestone M-A1 = RC-C foundation: a genuine, playable 3D battlefield in live
single-player battles, behind a graphics setting, with the 2D tactical map kept as the default
and as the automatic fallback.

## 1. Audit (baseline `eb2b527`)

| Area | What exists | Reused? |
|---|---|---|
| `web/src/gameplay/map.ts` | 2D canvas `paint()` (terrain patches, regiments, overlays, effects), `mapView()` screen↔field transform, `zoomCamera()`, `closest()` | Its `Overlay` type and semantics are the contract the 3D overlays mirror. Untouched. |
| `web/src/gameplay/Battle.tsx` | Live battle and replay screen: one rAF loop advances the `Session` (or samples a `Recording`), builds the `Overlay`, collects recent authoritative events and calls `paint()`. Pointer/keyboard input → `session.issue()` | The renderer seam. 3D plugs in at the paint call and at `pointAt`/box-select/pan/zoom. |
| `web/src/gameplay/soldiers.ts`, `effects.ts` | 2D figure layout, `FallenField`, `effectWindow`/`effectLimit`, `cinematicTarget` | Event window constants and cinematic director are reused unchanged. |
| `web/experimental/battlefield/` | Standalone Three.js experiment (`render.js` draws a 2D canvas onto a plane; `scene.js`, `motion.js`), reads a JSON sample, not wired into the game | Not reused: it is a textured overhead plane, not a 3D battlefield. Left in place. |
| `web/src/field-arena`, `web/src/arena-v2` | AI arena viewers (2D) | Unchanged. Future candidates for the presentation API below. |
| `three@0.180.0` | Already a pinned dependency; no types | Added `@types/three@0.180.0` (dev only, types). |

Authoritative data the renderer can rely on: `Frame` (tick, phase, units with x/y/facing/alive/
killed/wounded/morale/routing/lastMove/orders, V4 formation/pendingFormation/lastEngagement/energy,
V5 faction/special/stance/entrenched/chargeApproach, objective/objectives/control), `Event`
(id, tick, type, unit, target, point, killed, wounded), `stepSeconds = 0.2`, field dimensions per
size (4→108×64 … 25→190×130) and terrain patches (`patches(size, map, generated)`; woods, road,
marsh, river crossings etc. from the deterministic battlefield generator).

## 2. Architecture and presentation contract

```mermaid
flowchart LR
  S["Session (live) / Recording (replay) / online frames"] -->|"Frame, tick, recent Events"| B["Battle.tsx loop"]
  B -->|"Overlay (selection, orders, slots, ranges)"| R{"Graphics setting"}
  R -->|2d| P["map.ts paint()"]
  R -->|"3d-low/medium/high"| V["Battlefield3DView.render()"]
  V --> T["terrain layer"]
  V --> A["army layer (soldiers)"]
  V --> E["effects layer"]
  V --> O["overlay layer + label canvas"]
  B -->|"pointer"| K["view.point() / unitsInScreenBox()"]
  K -->|"field Point / unit ids"| B
  B -->|"Action"| S
```

* **One-way data flow.** `Battlefield3DView.render(frame, tick, recent, overlay, camera2d?)`
  consumes exactly what `paint()` consumes. It never advances, mutates or decides anything in the
  simulation; it imports gameplay modules only for types, constants and pure lookups (catalog,
  terrain patches, field dimensions).
* **Every visual action is event-driven.** Muzzle flashes, smoke, projectiles, impacts, melee
  clashes, falling figures and routing all derive from authoritative `Event`s (`fire`, `hit`,
  `charge_hit`, `bayonet_hit`, `route`, …) and unit state (`alive`, `routing`, `lastMove`,
  `lastEngagementTick`). Figures fall only in proportion to the authoritative `killed`/`alive`
  numbers — there are no fictitious casualties.
* **Visual elevation is cosmetic.** The terrain heightfield is a visual surface derived
  deterministically from the battlefield setup. The combat rules are flat; hills do not change
  line of sight, range or movement. The UI does not claim otherwise.
* **Input mapping.** `view.point(clientX, clientY, units?)` returns the field point under the
  cursor by marching the camera ray against the visual heightfield (snapping to a regiment whose
  figures are under the cursor), so orders land where the player sees them at any camera angle.
  `view.unitsInScreenBox(a, b, units)` box-selects by projected position. Battle.tsx then issues the
  same `Action`s as in 2D.
* **Reuse.** Replays already work (Battle.tsx samples recordings through the same loop).
  Multiplayer and other viewers only need to supply a `Frame` + recent `Event`s + `Overlay`.

### Module map (`web/src/battlefield3d/`)

| File | Purpose |
|---|---|
| `types.ts` | Contracts: `BattlefieldSetup`, `QualitySettings` + `qualityPresets`, `FrameInput`, `TerrainLayer`/`ArmyLayer`/`EffectsLayer`, `CameraPose`, `CameraPreset` |
| `view3d.ts` | `Battlefield3DView`: renderer, lights, fog, shadows, layers, camera, picking API, touch gestures, stats, dispose |
| `camera.ts` | `RtsCamera`: smoothed orbit rig (pan/zoom-to-cursor/rotate/pitch), presets, follow, battlefield fit, terrain collision, landscape reach (the eye stays inside the modelled ring, `TerrainLayer.extent`) |
| `picking.ts` | Pure ray/heightfield picking, projection, unit picking and screen-box selection |
| `overlays.ts` | Ground-conforming selection rings, order paths, slots, ranges, charge targets, deploy zone, objectives; label canvas (morale bars, icons, objective names, drag box) |
| `graphics.ts` | Graphics setting (`2d`, `3d-low`, `3d-medium`, `3d-high`), URL override, WebGL detection (three.js-free) |
| `scale.ts` | Shared visual scale: soldier height, regiment footprints per formation |
| `terrain/` | Heightfield, ground material, roads, rivers/crossings, woods, surrounding country, sky |
| `soldiers/` | Procedural soldier/horse/cannon models, faction uniforms, instancing, LOD, animation |
| `effects/` | Event-driven muzzle flashes, smoke, projectiles, roundshot impacts, dust, bounded budgets |
| `index.ts` | Lazy entry point: `createBattlefield3D(canvas, { setup, quality, multiple })` |
| `lab/lab.ts` + `web/battlefield3d-lab.html` | Dev-only lab (not a build input): runs an authoritative `Session` and renders it in 3D |

### Camera / capture API (for cinematic-studio and tools)

```ts
import { createBattlefield3D } from "./battlefield3d";
const view = createBattlefield3D(canvas, { setup, quality: "high" });   // setup = recording.setup
view.render(frame, tick, recentEvents, { selected: [], clean: true });  // each animation frame
view.setPose({ target: { x, y }, distance, yaw, pitch }, /* immediate */ true);
view.preset("overhead" | "angled" | "ground" | "fit" | "reset");
view.generalEye(id);  // M-A3: near-ground view behind regiment `id`, looking along its facing; rides along
view.followUnit(id);  view.rotate(rad);  view.tilt(rad);  view.zoomAt(multiplier);
view.toClient(x, y);  view.stats();  view.dispose();
```

Frames come from `sample(recording.frames, tick)` and events from the recording, exactly as
Battle.tsx does. In the live game, adding `&renderer=3d-high` to the URL selects 3D for that
session and exposes the view as `window.__echelon3d` for automation. The lab exposes
`window.__lab = { view, session, advance(sec), select(ids), pause(), setPace() }`.

`web/scripts/record-3d-battle.mjs <size> <preset>` records a live battle as a 1280×720 webm
driven only by real input (wheel zoom, middle-drag pan, Alt+middle-drag orbit, Q/E/Z keys,
click and box select, right-click attack). It reads `__echelon3d.rig.pose` only to log the camera
pose next to each elapsed-time mark, so a shot can be reproduced with `setPose`. Env:
`ECHELON_HEADED=1` (needed for real GPU rendering), `ECHELON_CAPTURE_DIR`,
`ECHELON_CAPTURE_PREFIX`, `ECHELON_HOLD` (seconds of combat to keep, default 30).
`capture-3d-battle.mjs` takes fixed-pose stills (it may set poses directly).

## 3. Live game integration

* **Setting.** View menu → *Graphics*: 2D tactical (default), 3D · Low, 3D · Medium, 3D · High.
  Stored in `localStorage["echelon-graphics"]`; `?renderer=` overrides it for a session. Without
  WebGL (or if context creation fails) the game falls back to 2D and says so.
* **Lazy loading.** Battle.tsx imports only `battlefield3d/graphics.ts` statically; three.js and
  the 3D layers load with `import("../battlefield3d")` when 3D is chosen, so the 2D game does not
  download them.
* **Controls in 3D.** Left click / drag box select, right click / right-drag order (with facing),
  wheel zooms to the cursor, middle-drag pans, Shift/Ctrl/Alt + middle-drag orbits, WASD pans,
  Q/E rotate, Z/X tilt, F follows the selected regiment, G gives the General's eye on it. View
  menu: Overhead, Angled, Ground, General's eye, Follow, rotate ⟲/⟳, Reset view, Fit. Touch: one
  finger selects/orders as in 2D; two fingers pinch to zoom, twist to rotate and drag to pan.
* **2D unchanged.** With the 2D setting the paint path, input mapping and camera are the same as
  before (benchmark gate below).

### Readable soldiers at the default camera (M-A4)

The old default was the whole-field fit from the south: at 1920×1080 an 8v8 regiment got about
8 px per field unit, a soldier was 3 px tall and every regiment read as its marker plate. Now:

* **Opening command view** (`RtsCamera.frameArmy`, `armyView` in `camera.ts`; `openingPlan` in
  `view3d.ts`). The battle opens behind the player's own army looking towards the enemy (Blue looks
  east, Red west), with the army's rear rank anchored near the bottom of the battle canvas (which sits between the
  top bar and the bottom HUD) and its standards and markers inside it. The distance is the smallest that frames the army,
  capped at 32 field units (about 30 px per unit at 1080 px tall, four times the old view). A wide
  army keeps its centre on screen and its wings run off the sides; on screens narrower than 16:9
  the cap grows with the square root of the lost width, so a 390×844 phone opens on the middle of
  Blue's line (it used to show the objective and none of Blue's troops). **Reset view** returns to
  this view around the army where it now stands; **Fit** is still the whole field. The player's
  side comes from `BattlefieldSetup.player` (presentation only; OnlineBattle passes its seat).
* **Figure legibility** (`farFigureBoost`, `soldiers/presentation.ts`). Figures beyond 16 units
  from the camera are drawn progressively larger, easing out to 1.6x by 60 units, so a soldier is
  about 1.35x at the opening distance and ranks, coats, white belts and standards read. Close and
  ground-level views are untouched. Slot positions, frontage, footprints, picking and every rule
  are unchanged: this is a visual aid only, with no gameplay effect.
* **Markers.** At the opening view the pixels per unit are above the plate threshold (14), so
  regiments show their soldiers and morale bars, not plates. Plates and glyphs still appear when
  zoomed out (Fit, big battles).
* `web/scripts/look-readability.mjs` captures the default view in deployment and after Reset with
  the lines in contact, with native-size crops and px-per-unit metrics.

### Replays and other screens (M-A2)

* **Single-player replays already render in 3D.** "Watch Replay" and the replay import both open
  Battle.tsx with a `recording`, so the same Graphics setting applies. Seeking backwards resets the
  soldier layer (it notices the tick going down or strength going up) and clears the effects
  schedule, so no smoke or roundshot from the old position is left behind. In a replay a click
  inspects (pins) a regiment. **F** follows the pinned unit, and Angled/Ground centre on it.
  `web/scripts/capture-3d-replay.mjs` plays a quick battle, opens its replay and takes stills.
* **`useBattlefield3D(canvas, { setup, multiple, invalidate, onFallback })`** is the reusable
  React seam (`battlefield3d/useBattlefield3D.ts`, tested). It owns the Graphics setting, loads
  three.js lazily, falls back to 2D when WebGL fails, sets the automation hook and disposes the
  view. It returns `{ graphics, chooseGraphics, view, want3d }`. Any screen keeps its own input
  and orders. Each frame it calls `view.current.render(frame, tick, events, overlay, camera)` when
  a view exists, or `paint(...)` when `!want3d.current`.
* **Online battle.** OnlineBattle.tsx uses the same hook. Server frames, events and overlays
  (queued paths, destination slots, charge targets) go to `render` unchanged. Picking is done with
  the 3D ground raycast and screen-space box selection, and orders still go through
  `prepareCommand`/`send`. Landed in 190601a. Viewing
  online recordings (`field-v5-online-v1`, commands + digest) needs the recording re-simulated in
  the browser first; that is a follow-up with the multiplayer workstream.

### Online, spectator, replay and phone parity (M-A5)

* **Spectators get 3D.** SpectatorBattle.tsx uses the same `useBattlefield3D` seam as the
  player screens, with `ready: !!frame` (the view is built once the first delayed frame tells it
  the map and armies) and `player: "neutral"`. The spectator view is input-only for the camera: drag
  pans, Shift/Ctrl/Alt-drag rotates/tilts, the wheel zooms, and the View menu holds Overhead /
  Angled / Ground / rotate / Reset / Fit and the Graphics select. There is no selection and no
  orders. Frames are still the server's 30 s delayed spectator frames; nothing new is sent.
* **`BattlefieldSetup.player: Side | "neutral"`** (presentation only). `"neutral"` opens
  side-on with both armies in view (`RtsCamera.frameBattle`, `battlePlan`): Blue on the left on
  desktop and landscape phones, and Blue at the bottom and Red at the top on portrait phones. Reset
  returns to that view. Single-player replays (Battle.tsx `recording`) pass no `player` and so open
  behind Blue, which is the player's side in a single-player recording. There is no in-browser
  viewer for online recordings yet (they need re-simulating); when there is one it should pass
  `"neutral"` or the viewer's seat.
* **`useBattlefield3D(..., { ready })`**: when `ready` is false the hook neither builds a view nor
  falls back. It builds the view when `ready` turns true, for screens whose setup arrives later.
* **Portrait phones (#585.1).** Behind the army, a 390×844 screen showed 2 of 8 regiments. Below an
  aspect of 0.75 (`portraitView`), `frameArmy` now looks along the player's line from its flank:
  the line runs up the screen, the enemy is on the right, and the pitch is steeper (0.95). Every
  own regiment fits inside the HUD-free window. Landscape phones and desktops keep the view from
  behind the army.
* **Angled and Ground presets frame the action (#585.2).** They used to orbit the field centre.
  * **Angled** (`angledOn(actionPlan(...))`) keeps the user's heading, tilts to 0.78 and frames
    your own regiments plus every enemy within `actionReach` (24 units) inside the HUD-free window.
    Before contact it adds a lead point towards the enemy. With a pinned or selected regiment it
    frames that regiment and its fight, capped at 0.6 × fit.
  * **Ground** (`groundAt(groundPlan(...))`) goes to the regiment nearest the enemy (or the focused
    one) at near-ground pitch, looking at its nearest enemy (or along its facing), with the enemy
    up-screen.
  * The Overhead, Fit and Reset presets are unchanged.
* **Online e2e** (`web/e2e/online-3d.spec.ts`, skipped unless `ECHELON_ONLINE_3D_TEST=1`). It
  needs the online server and vite pointed at it:
  `npm run build:online; $env:PORT=8782; $env:ECHELON_MULTIPLAYER_SEAMLESS=1; node dist-online/server.js`
  and `$env:ECHELON_ONLINE_PORT=8782; npx vite --port 5182`. It then runs with
  `ECHELON_BASE_URL=http://127.0.0.1:5182`. The test does the following:
  * A host and a guest play in `renderer=3d-low` and each opens behind its own army (Blue's yaw ≈ π,
    Red's ≈ 0).
  * Each player selects a regiment by clicking it in 3D and checks Follow, Rotate and Reset.
  * Blue right-click-orders its troops forward and they advance.
  * A spectator opens side-on with Blue on the left, has no selection controls, and checks
    Overhead and Reset. It then switches to 2D.

### Presentation polish (M-A2)

* **Lighting** (`terrain/sky.ts`). There are two lighting moods. *Golden* (default) has a low
  sun, about 22°, from the south-west, giving long raking shadows. *Day* is the M-A1 light. Each
  palette sets its own sun and ambient intensity.
* **Grade** (`view3d.ts`). It runs inside three's tone mapping (ACES), so there is no extra pass.
  It warms the highlights, cools the shadows slightly, adds 3% saturation and applies a mild
  contrast curve that pivots on *linear* mid-grey (0.18). The first version applied
  `(c−0.5)·k+0.5` to linear values. That crushed everything below linear 0.024 to black, which is
  why shadows were pure black and grass had no blue channel. A CSS vignette darkens the edges
  only.
* **Contact shadows** (`soldiers/contact.ts`). One instanced draw puts a soft blob under every
  standing figure, horse and gun. It also works on Low, which has no shadow map.
* **LOD and colours.** The hi-detail LOD distances are now 18/30/44, so close views read as full
  regiments. Standards are larger: infantry 1.25×0.95 on a 3.7 pole, cavalry 0.95×0.72 on 3.3.
* **Overlays.** The deployment zone is a feathered wash with a thin dashed edge on the exact legal
  boundary, instead of a hard pale rectangle. Regiment side tints are lighter (.28) and fade out at
  close range.
* **Terrain.**
  * The ground material (`terrain/groundMaterial.ts`) is seamless, with higher-frequency grass
    variation.
  * A pasture margin and a weathered post-and-rail fence (`terrain/meadow.ts`) blend the playable
    field into the surrounding country. They lie outside the authoritative boundary and are drawn
    only when the preset has the surround.
  * There is also a rutted cart track, a loam floor under woods, and lighter hedges.
  * All of this is visual only: boundaries and movement are unchanged.
* **Camera.** Angled and Ground centre on the selected (or inspected) regiment. Overhead and Fit
  stay centred on the field. (Since M-A4, Reset opens the army command view described above.)

### Field, formations and smoke (M-A2 part 1)

* **Field variation** (`terrain/ground.ts`, `groundMaterial.ts`, 76c9da9). Field interiors get
  low-frequency meadow/grazed/trodden variation, so the open centre no longer reads as one flat
  colour.
* **Ground scatter** (`terrain/scatter.ts`, `clutter.ts`, tested). Grass tussocks, wildflower
  clusters and field stones are instanced and gather in noise-driven patches. They are
  deterministic per setup and scaled by the preset's foliage factor. The tested rules:
  * Scatter only sits on open ground inside the boundary and stays clear of the drawn cart track.
  * It is never taller than about a third of a figure (≤ .14), so it never hides a soldier.
* **Denser woods with undergrowth** (`terrain/placement.ts`, `scatter.ts`). Shrubs and brambles
  grow under the canopy, with their whole footprint inside the woods ellipse, so a wood never
  looks bigger than the area that gives cover. Woods covered by marsh (earlier patches win in
  `groundAt`) correctly get none.
* **Wide-zoom readability** (`overlays.ts`, `soldiers/presentation.ts`, c395a49).
  * Real formations stay visible at fit/overview zoom. Beyond 50 units, figures, contact shadows
    and corpses scale smoothly up to 1.6× (`farFigureBoost`).
  * Side tints strengthen with distance (`tintFar`).
  * In battles of up to 30 regiments, a staff-and-plate marker (side colour, type glyph, ↯ when
    routing) stands above each block when it is too small on screen. Close views show the
    regiment itself without the plate.
  * All of this is presentation only: picking and orders use the same authoritative positions.
* **Wispy, sun-lit smoke** (`effects/textures.ts`, `effects/index.ts`, c12c735).
  * Smoke puffs sample one of four procedural wisp variants from a 2×2 atlas: blob lobes plus
    fbm erosion, with transparent cell borders so mipmaps don't bleed. The variant is stable for
    each puff.
  * The scene sun lights the puffs: a faint warm cast, plus forward-scattered glow on thin edges
    when looking towards the sun.
  * Flashes, budgets, the opacity cap (.3) and the event → effect mapping are unchanged.
* **Firing-line life** (`soldiers/presentation.ts` `figureFlags`, `materials.ts`, e7d677b).
  * Pike blocks level their pikes in the front two ranks only. The ranks behind hold theirs
    raised at the port during melee and charge.
  * About 60% of routing foot rankers (stable per man) are drawn without their weapon. They
    re-arm when the regiment rallies.
  * Per-figure volley stagger and musket recoil already existed and were kept.

### Combat readability, General's eye, cavalry and field (M-A3)

All presentation only: no simulation, rule, encoding or replay change. Every pose is driven by
the same authoritative activity/events as before (fire → volley, melee contact → melee, casualty
→ fall); nothing here invents a shot, a blow or a casualty.

* **Volley ripple** (`scale.ts` `volleyDelay`, `effects/schedule.ts`, `soldiers/presentation.ts`).
  A volley rolls from the line's right to its left over `volleyRippleTicks` (0.6 tick). The
  muzzle flash and smoke of a file and the recoil of the men in it use the same delay, so flash and
  kick coincide. With *Reduced effects* the flashes are not staggered.
* **Gun crews** (`presentation.ts` `FLAG.crew`, `materials.ts`). At the discharge the crew flinch
  back, hands to their ears, then recover. The barrel kicks and the carriage runs back 0.55.
* **Spoked wheels** (`models.ts` `PART.wheel`). Wooden felloe, iron tyre, hub and 10 (hi) / 6 (lo)
  spokes, on their own part, so they roll without slipping: with the recoil (angle = distance /
  radius) and when the piece is moved (one turn per wheel circumference, `gunWheelStride`).
* **Muzzle-blast dust** (`schedule.ts` `cannon`). 2–8 low tan dust clumps at the muzzle on each
  discharge, before the roundshot's graze dust. They are bounded by the same effect budgets.
* **Melee clash** (`materials.ts` `meleeVariant`). Each man in a melee takes one of three seeded
  actions: a lunging bayonet thrust (45%), a raised parry (30%) or an overhead butt-stroke (25%).
  The line also surges forward over the first 0.4 s of contact. Crews keep the rammer jab; swords,
  bows and port-held pikes keep their own poses.
* **The fallen persist** (`soldiers/index.ts`). Corpse caps were raised from 150/260/400 to
  250/500/900 (low/medium/high). Corpses draw in the instance slot their man left (bucket
  capacity = the regiment's starting figures), so this costs no GPU work beyond the opening frame.
  Beyond the cap, the oldest still fade out over 2.5 s.
* **General's eye** (`camera.ts` `RtsCamera.general`, `view3d.ts` `generalEye`, **G** or the View
  menu). The camera rises about 3.4 units, 7.5 units behind the selected (or inspected) regiment,
  and looks along its facing. The ranks fill the lower third and the enemy the middle. The camera
  turns the short way round and rides along until the player pans. Preset changes now glide: the
  ease rate ramps from 2/s to 9/s over 1.4 s, so a view change starts softly. Any input cancels the
  glide. Picking is tested at this pose.
* **Cavalry knees** (`models.ts` `PART.shin*`, `materials.ts`). Each horse leg has two segments. The
  lower one folds at the knee (front, cannon tucks back) or hock (hind, tucks forward) during the
  swing phase of walk, trot and gallop, then swings with the upper leg about the shoulder or hip.
  The far LOD has 1.45× thicker legs so four legs still read at mid zoom.
* **Field interior** (`terrain/fieldDressing.ts`, `ground.ts`, `groundMaterial.ts`). This adds
  broad dry/lush drifts, mown or grazed swathes of alternating 2.2–3.8 unit bands and bare soil
  patches on open ground, all kept 3 units inside the boundary. *Visual-only swells* tilt only the
  shading normal, from a ~36-unit noise height, so open ground reads as gently rolling without
  moving a vertex: picking, movement and figure placement still use the authoritative heightfield.
  Large meadow hue zones (dry / cool / russet, radius 22–40, alpha ≤ .2, one or more per quarter of
  the field) break the remaining uniform green. They are painted into the ground texture only.
* **Woods cutaway for the General's eye** (`terrain/cutaway.ts`). Tree fragments inside a capsule
  between the camera and the regiment are dithered away. The capsule widens towards the regiment
  (radius 3.5 at the camera, 7 at the regiment) and is centred on the regiment itself
  (`RtsCamera.subject()`), not on the look target 5 units ahead of it, so a regiment standing in a
  wood stays visible. Purely visual; woods still affect movement and cover exactly as before.
  The widening applies in **every** view where the camera is within about 41–46 units of its target,
  not only in General's eye. This is intended: a regiment seen at an angled view is cleared across
  its frontage instead of through a 3.5-unit slot. Since the M-A3 review, `widen` is a shader uniform
  (`uCutWiden`), so a custom `createCutawayUniforms({ widen })` reaches the GLSL, not just the
  reference `cutawayWeight`.

**M-A3 review notes (verifier-2, #454).**

- *Ride yaw.* General's eye keeps the yaw it started with while it rides along. When the regiment
  wheels, the view keeps looking along the old facing. This is intended: the camera should not swing
  on its own under the player. Press **G** again to re-align.
- *Follow when the target is gone.* `RtsCamera.update()` drops `follow` once the followed regiment no
  longer exists. F-follow now stops where the regiment was destroyed instead of holding a stale
  target. Nothing else changes.
- *Fallen caps.* The 250/500/900 per-preset caps (`corpseCapFor` in `soldiers/presentation.ts`) are
  now tested: beyond each cap, only the oldest bodies sink.
- *Stippled crowns in Angled view.* This is not level-of-detail dithering, because trees have no LOD.
  By construction it should not be the cut-away either: the cut capsule lies at most 7 units from the
  camera–target line, and those crowns are about 30 units off it. The likely cause is soft-shadow
  penumbra noise in three 0.180's PCF on overlapping crowns. This is unconfirmed; the next headed run
  will check it with the cut-away and shadows switched off in turn.

**M-A3 recording.** `web/scripts/record-3d-battle.mjs` with `ECHELON_GENERAL=1` plays an 8v8
battle with real mouse and keyboard input: box select, attack order, advance, combat close-up,
orbit, then the General's eye on the guns, the cavalry and a line regiment. The script checks the
inspection panel before each General's eye visit, so it never shows the wrong regiment. The media
is kept outside the repository. Known gaps: melee sparks were not caught on camera in this take,
and the AI's guns often rout early, so the gun crew shots are of a routing battery.

**Field variety and gun legibility (after M-A3, verifier-2 #454 note 7).**

- *Cultivated parcels* (`terrain/fieldDressing.ts` `parcels`, painted in `ground.ts`). These are large
  rectangles of stubble, ploughland, clover or fallow, skewed by up to ±0.25 rad, with row striping
  0.8–1.3 units apart, a soft edge and only a faint, blurred headland (an early dark headland
  stroke read as a drawn outline, so it was softened). They give the open interior colour
  blocks and row direction at angled range, and they echo the crop patchwork in the landscape ring.
  Placement uses a coarse grid (`parcelGrid`, about one cell per 36×30 units) with at most one
  parcel per cell. A parcel is slid within its cell (±0.28 of a cell, e.g. off a road) and then shrunk
  (×1 down to ×0.4) until its 3×3 probe grid is all open ground
  inside the 3-unit margin and it overlaps no other parcel. Parcels are drawn last from the dressing
  random stream (nine values per cell, always), so the swathes, soil, drifts and meadow zones of
  every seed are unchanged (tested). Fills are ≤ .4 alpha and rows ≤ .3 alpha, so units, rings and
  order markers stay readable.
- **Parcels are cosmetic.** To the rules they are open ground: they do not slow, shelter or block
  anyone, and they appear only in the 3D ground texture, not in the 2D renderer. For that reason
  there are no 3D hedgerows inside the playable field (a hedge would read as an obstacle); hedges
  stay in the landscape ring.
- *Gun wheels.* The carriage is now laid out from `gunWheelRadius` = 0.58 (was 0.45). The wheel is
  0.77 of a man's height, close to a field gun's ~1.4 m wheels; before it was 0.6. The far model,
  which is the one drawn at the default zoom, has 8 spokes 0.085 thick (was 6 at 0.035) and a
  heavier felloe. The near model has 12 spokes. Spokes are a lighter weathered shade of the
  carriage colour against the dark iron tyre, so the wheel reads as spoked rather than as a disc.
  The rolling stride and recoil roll follow the radius automatically. Crew slots are unchanged.
- *View menu staleness (#454 note 6).* Opening the View menu re-renders it, so the disabled state of
  General's eye and Follow (read from the selection refs) is current when the buttons are shown.

### Reuse from the trailer renderer (cinematic-studio, `feat/ws-e-community` @ b5fabbe)

The trailer engine (`trailers/engine/*`, `films/*`) is original project code. We copied ideas
and code into the live renderer and credited them in each commit message. We did **not** merge
the branch.

| Trailer source | Taken into the live renderer | Status |
|---|---|---|
| `engine/fx.js` `smokeAtlas` L8-46 | Wispy 4-variant smoke atlas. Re-done without a 2D canvas, so it is testable | c12c735 |
| `engine/fx.js` smoke lighting L216-220 | Sun-tinted, forward-scattered smoke | c12c735 |
| `engine/army.js` L336-358 | Pike rank levelling; weapons thrown away on rout | e7d677b |
| `engine/army.js` volley stagger and recoil | Volley now ripples down the line, shared with the muzzle flashes (`volleyDelay`) | M-A3 |
| `engine/army.js` L40-90 two-segment knees | Two-segment horse legs: knee/hock folds in the swing phase | M-A3 |
| `scenes.js` L305-321 spoked rolling wheels; `films/two.js` L161-177 double flash, smoke jet, ground blast | Spoked wheels that roll with recoil and movement; muzzle-blast ground dust | M-A3 |
| Sky palettes (overcast/dusk), fbm clouds, grass sway, handheld shake | Candidates; camera shake is not suitable for a playable RTS | not taken |
| Trailer audio | Not used. Three files are CC BY-SA, and the CC BY files would need credits | not taken |

### Battle HUD wiring (M-A2 item 5, imperial-ui kit)

The live battle screen (`web/src/gameplay/Battle.tsx`) now uses the imperial-ui HUD kit
(`web/src/imperial/hud/`, spec `docs/design-system/HUD_KIT.md`). The HUD is the same for the 2D
and 3D renderers. Nothing changed in the simulation, orders or events: every button calls the
same handler as before.

- **Top band** `header.field-hud.imp-hud-top` contains three parts:
  - `HudBrand` (home, behind the leave guard) and the Menu button;
  - `HudObjective`: map name, status and clock, plus objective control in hold modes or army strength (fit troops) in elimination;
  - `HudTimeControls`: Begin/Pause, Help, and the single "Battle speed" select. It also holds the existing View menu.
- **Bottom table** `footer.field-dock.battle-command-deck.imp-hud-deck` is laid out as
  `details | orders | roster`:
  - `UnitDetailsPanel` wraps the existing regiment inspection, shown as ink on parchment;
  - `CommandBar` shows square order plates (icon over the word, in two rows). `CommandMenu` holds Tactics, Formation and More orders;
  - the roster is unchanged (`BattleRegiment` cards, Select all, divisions).
- **Other kit parts:** `MinimapFrame` wraps the chart, and `LeaveBattleDialog` replaces the leave dialog.
- **Legacy paint is scoped, not deleted.** `OnlineBattle.tsx` still uses the old markup, so the
  old `.field-hud`, `.field-dock` and minimap rules now carry `:not(.imp-hud-*)`. `battle.css`
  sets only layout and density for the kit parts. Materials and colours come from `hud.css`
  and the tokens.
- **Band heights** (top / bottom) and the share of the screen they take, measured with
  `web/scripts/capture-battle-hud.mjs 2d 8`, with no page scroll at any size:

  | Viewport | Before | After |
  |---|---|---|
  | 1920x1080 | 48 / 148 px, 18.1% | 48 / 148 px, 18.1% |
  | 1440x900 | 48 / 148 px, 21.8% | 48 / 148 px, 21.8% |
  | 1280x720 | 44 / 112 px, 21.7% | 44 / 112 px, 21.7% |
  | 844x390 | 40 / 104 px, 36.9% (over the 30% budget) | 40 / 60 px, 25.6% |
  | 390x844 | 78 / 130 px, 24.6% | 78 / 140 px, 25.8% |

  On phones the dispatch panel is hidden, and orders become one scrolling row above the roster.
  Landscape phones use a single-row table, and the clock stays visible.
  When the order bar has to scroll, open order menus appear as a sheet above the table.
- **Keys and menus** (`web/src/gameplay/hudControls.ts`, after verifier-2 #541):
  - `hotkeyOrder` is the single key → order map: O move, C charge, R withdraw, B bayonet (experimental rules only). It also checks the ruleset, replay and selection. `battleHudWiring.test` checks that each plate's `keys` cap arms the same order as clicking it.
  - Only one order menu (Tactics, Formation, More orders) is open at a time. Opening one closes the others.
  - The first Escape closes an open menu and keeps the selection. The next Escape cancels targeting or clears the selection, as before.
  - The 3D e2e step (`field-command.spec.ts`, "3D battlefield keeps one order menu open…") covers menus, Escape and a Column change at `renderer=3d-low`. Run it when the machine is quiet: under load, WebGL can starve Playwright's stability checks.
- **Pending:**
  - ~~The kit's `CommandButton` has no `aria-keyshortcuts` prop.~~ Done: the `keys` prop now provides `aria-keyshortcuts` and the key cap (see Keys and menus).
  - The roster moves to `HudRegimentCard` once imperial-ui's `className`/`tone` passthrough (b8b9796) reaches `integration/next`.
  - imperial-ui takes over the HUD styling in `battle.css` after this commit.

## 4. Quality presets and budgets

| Preset | Pixel ratio cap | Shadows | Figures per man | Smoke / sparks / dust caps |
|---|---|---|---|---|
| Low | 1 | off | 0.5 | 90 / 40 / 40 |
| Medium | 1.5 | 2048 | 0.75 | 260 / 90 / 120 |
| High | 2 | 4096 | 1.0 | 600 / 180 / 260 |

Effects are hard-capped by these budgets and kept low and translucent so they never hide
selection rings, order paths or labels (overlays draw on top).

### Layers

* **Terrain (`terrain/`).** `plan.ts` turns the authoritative setup (size, map, generated
  patches) into an extensible feature plan (fields, woods, roads, rivers/crossings, marsh,
  hamlets). `heightfield.ts` builds a deterministic rolling heightfield that is flattened under
  roads and water and kept gentle inside the playable rectangle (visual only). `ground.ts` paints
  grass/dirt/crop variation, worn roads and field boundaries; `trees.ts` instances several tree
  silhouettes (deciduous, conifer, poplar, fruit) with wind sway; `water.ts` draws rivers, marsh
  water and bridges where the map has them; `surround.ts` adds the distant farm country, hedges
  and farmsteads beyond the
  boundary; `sky.ts` the sky dome and atmospheric fog. Shadows come from one sun.
  `cutaway.ts`: when the camera is closer than ~41–46 units, tree fragments inside a capsule
  around the camera→focus sight line (and any within 4 units of the camera) are screen-door
  dithered away so regiments inside woods stay visible. Shadows are unchanged.
* **Soldiers (`soldiers/`).** `models.ts` builds original procedural models: line infantry
  (musket, bayonet, shako/bicorne/helmet by faction), pikemen, archers (bow, quiver), heavy and
  light cavalry (rider + horse as one instance), artillery (cannon, carriage, crew), standard
  bearers with faction flag devices and drummers. `palette.ts`: side decides the coat colour
  (blue/red, as in 2D); faction decides headgear, facings, trousers and flag. `materials.ts`: a
  vertex-shader pose system (no bones) animated by a per-instance state: idle, march, run, turn,
  charge, fire (musket/bow/cannon recoil), reload, melee, rout (retreat), fall and fallen, with
  a cavalry gait and per-figure phase/seed offsets; the depth material shares the pose so shadows
  follow. `presentation.ts` (pure, tested) gives every figure a stable formation slot, eases it
  toward its slot (no teleporting or slot swaps), picks the animation from unit state and the
  authoritative event window, and makes figures fall only when `alive` crosses a figure threshold.
  One InstancedMesh per (model, side, LOD); three LOD levels (14/24/34 units); corpse caps per
  preset (150/260/400).
* **Effects (`effects/`).** `schedule.ts` (pure, tested) maps authoritative events to effects:
  musket volleys → muzzle flashes + powder smoke along the firing rank; artillery `fire` → muzzle
  blast, heavy smoke, a visible roundshot arc and a period-appropriate impact (earth spray and a
  graze decal where the ball strikes and skips — no modern explosions); cavalry movement/charges → dust; melee hits →
  sparks and dust. Every pool has a hard per-preset cap; smoke is translucent, stays low and is
  drawn under the overlays.

## 5. Assets and provenance

All 3D content is generated procedurally in code in this repository (geometry built from
three.js primitives and custom buffers, colours from the existing faction/palette data, canvas
textures generated at runtime). No third-party models, textures or fonts were added.
`three@0.180.0` (MIT) was already a dependency; `@types/three@0.180.0` (MIT) is a dev dependency
for type checking only.

## 6. Honesty notes

* One figure stands for several men (see presets); figure counts track the authoritative
  `alive` count of each regiment, and fallen figures track `killed`.
* Coat colour follows the side (blue/red, as in 2D, so allegiance stays readable); faction decides
  headgear, facings and flags.
* Elevation, trees and smoke are visual only; they have no effect on the simulation.

### Known limitations (M-A1)

* Fire/reload/melee poses are implemented and unit-tested at the state level but were only
  spot-checked in captures: headless Chromium renders WebGL in software at a few FPS, so short
  poses are hard to catch in screenshots.
* The tree cut-away clears the sight line to the camera focus. Regiments in a wood elsewhere in
  a close, low view can still be partly hidden; use a higher pitch or the overhead preset.
* At the default fit view of large battles the figures are small. The tactical markers above
  each regiment keep it readable; zoom in for detail.

## 7. Benchmarks

`web/scripts/benchmark-3d.mjs` drives the live single-player quick battle
(`field-command.html?v2preview=1&quick=1&size=N&renderer=3d-<preset>`) at 1920×1080, DPR 1, at
2× speed. For each run it samples 8 s of real battle (combat included) and reports actor counts,
FPS, frame-interval percentiles, render CPU (time inside `view.render`), main-thread CPU (CDP
`TaskDuration`), JS heap, load time (navigation → first 3D frame) and input latency (pointer-up on
a regiment → the end of the render call whose overlay shows the new selection). Raw data:
[a-3d-benchmark-ws-a-3d-headed.json](a-3d-benchmark-ws-a-3d-headed.json).

Run on 2026-12-09, Vite dev server (unminified React dev build), headed Chromium 159 on the
desktop GPU (ANGLE / Intel Arc integrated graphics, D3D11). The machine was heavily loaded by
other jobs, so treat CPU percentages as upper bounds.

| Preset | Size | Figures / horses / guns | Draw calls | FPS | Frame p50 / p95 ms | Render CPU p50 ms | Main thread CPU | JS heap MB | Load ms | Input latency p50 ms |
|---|---|---|---|---|---|---|---|---|---|---|
| Low | 4v4 | 133 / 9 / 1 | 29 | 60.0 | 16.7 / 16.8 | 1.7 | 31% | 34 | 4575 (cold) | 20.8 |
| Low | 8v8 | 254 / 29 / 2 | 37 | 59.9 | 16.7 / 16.8 | 1.9 | 31% | 57 | 1187 | 22.0 |
| Low | 15v15 | 495 / 48 / 3 | 38 | 59.9 | 16.7 / 16.9 | 2.1 | 34% | 52 | 1018 | 22.6 |
| Low | 25v25 | 806 / 87 / 6 | 38 | 59.9 | 16.7 / 16.8 | 2.3 | 40% | 63 | 1107 | 32.1 |
| Medium | 4v4 | 191 / 13 / 1 | 31 | 59.9 | 16.7 / 16.8 | 2.1 | 32% | 59 | 2499 | 20.2 |
| Medium | 8v8 | 364 / 41 / 2 | 39 | 59.9 | 16.7 / 16.8 | 2.4 | 39% | 82 | 1061 | 21.6 |
| Medium | 15v15 | 709 / 68 / 3 | 40 | 60.0 | 16.7 / 16.8 | 2.4 | 37% | 76 | 1070 | 21.5 |
| Medium | 25v25 | 1155 / 123 / 6 | 40 | 60.0 | 16.7 / 16.9 | 3.0 | 46% | 78 | 1171 | 30.7 |
| High | 4v4 | 246 / 16 / 1 | 31 | 60.0 | 16.7 / 16.8 | 2.1 | 33% | 55 | 1202 | 21.7 |
| High | 8v8 | 469 / 52 / 2 | 39 | 59.9 | 16.7 / 16.8 | 2.1 | 34% | 59 | 1214 | 20.2 |
| High | 15v15 | 914 / 86 / 3 | 40 | 59.2 | 16.7 / 16.9 | 2.5 | 39% | 58 | 1266 | 25.5 |
| High | 25v25 | 1489 / 156 / 6 | 40 | 59.9 | 16.7 / 17.5 | 3.3 | 54% | 63 | 1548 | 34.1 |

* **Target met on this hardware:** 60 FPS (vsync-limited) at every size and preset, frame p95 ≤
  17.5 ms. Main-thread CPU includes the simulation and React HUD, not only rendering.
* **Load time** is measured from navigation, on a warm Vite cache except the first run (cold
  module transform, 4.6 s). The 3D scene itself builds in ~100 ms (`stats().buildMs`).
* **Input latency** is software latency up to frame submission (not display scan-out); it
  includes waiting for the next animation frame.
* **Bundle (production build):** three.js and the 3D layers live in a lazy chunk
  `battlefield3d-*.js` of 619 kB (169 kB gzip), downloaded only when a 3D preset is chosen.
  After M-A2 part 1 the chunk is 643 kB (178 kB gzip).
  `fieldCommand` 85 kB, `index` 126 kB, `module` 364 kB are unchanged in size from before.
* **Headless:** in headless Chromium WebGL is software-rendered (SwiftShader) and runs at a few
  FPS; those numbers say nothing about real hardware and were not used.
* **Use the dev server for size runs.** `quick=1&size=N` is honoured only when `localPreview()`
  is true (dev mode, or `VITE_LOCAL_EXPERIMENTAL=1` on localhost). A `vite preview` build silently
  falls back to 4v4, so size-labelled numbers from a preview build are invalid.

### M-A2 part 1 (field, formations, smoke) — honest cost

Run on 2026-12-10, same machine and method as above. It was not quiet: another game was running and
using the same integrated GPU (about 3.6 GB), and other agents were busy. So the absolute FPS are
much lower than the M-A1 table and are **not comparable to it**. Raw data:
[a-3d-benchmark-ws-a-3d-ma2-headed.json](a-3d-benchmark-ws-a-3d-ma2-headed.json). This run came
before the scatter trim described below.

| Preset | 4v4 FPS | 8v8 FPS | 15v15 FPS | 25v25 FPS |
|---|---|---|---|---|
| Low | 51 | 46 | 52 | 34 |
| Medium | 48 | 41 | 26 | 24 |
| High | 42 | 35 | 35 | 27 |

* Draw calls are 34–46. Load times are 2.5–5 s. Input latency p50 is 32–100 ms, which rises with
  main-thread contention.
* The only valid comparison is an **interleaved A/B on the same machine**. It runs M-A1
  (`e9f7988`, a detached worktree on port 5199) and this branch (port 5182) one after the other,
  on the high preset. Raw data: `a-3d-benchmark-ab2-*.json`.

  | Run | 8v8 FPS | 8v8 render CPU p50 | 25v25 FPS | 25v25 render CPU p50 |
  |---|---|---|---|---|
  | M-A1, runs 1 and 2 | 42.3 / 41.6 | 5.4 / 5.7 ms | 31.4 / 33.9 | 8.1 / 7.3 ms |
  | M-A2 part 1, runs 1 and 2 (after the trim) | 38.2 / 48.4 | 6.5 / 5.7 ms | 22.8 / 30.4 | 8.7 / 8.0 ms |

  * At 8v8 the two branches are level within the noise.
  * At 25v25 this branch costs about 10–25% FPS under contention. At that size the main thread was
    90% busy in both branches.
* **Where the cost comes from.** A CPU profile shows more idle time on this branch than on M-A1, so
  the extra cost is on the GPU. At 8v8 high there are 729k triangles, against 511k for M-A1.
  * The additions are the ground scatter (shrubs, which also cast shadows, plus tussocks, flowers
    and stones) and the fuller tree crowns.
  * An in-page toggle test found no single culprit. Hiding the scatter, the trees, the shadows, the
    smoke or the ground textures each won back only a few FPS.
* **Scatter trim (this commit), visual only:**
  * Tussock blades and flower stems are now open-ended, because their caps are never visible.
  * Each flower clump has five heads instead of six.
  * The result is 28 instead of 56 triangles per tussock, and 75 instead of 130 per flower
    clump.
  * `scatter.test.ts` now enforces a triangle budget for each clump.
* On a quiet machine we expect M-A1's 60 FPS vsync cap. Re-run `benchmark-3d.mjs` on one before
  release.

### M-A3 (combat readability, General's eye, knees, field) — CONTENDED A/B

Run on 2026-12-10 with `benchmark-3d.mjs <label> high`, headed. **Contended:** the integrator's
full RC-A gate was running on the same machine at the same time. The numbers are therefore only a
rough indication. A quiet M-A1 vs HEAD rerun is pending, as the only heavy job, in an exclusive
window. Raw data: `a-3d-benchmark-ma3-ab-base.json` (M-A1 `e9f7988`, port 5199) and
`a-3d-benchmark-ma3-ab-head.json` (this branch, port 5182, run second and more contended).

| Size (figures / horses / guns) | M-A1 FPS | M-A3 FPS | M-A1 frame p95 | M-A3 frame p95 | M-A1 render CPU p50 | M-A3 render CPU p50 | Draws M-A1 / M-A3 |
|---|---|---|---|---|---|---|---|
| 4v4 (246 / 16 / 1) | 40.1 | 44.3 | 33.8 ms | 34.2 ms | 4.3 ms | 4.5 ms | 31 / 37 |
| 8v8 (469 / 52 / 2) | 44.5 | 42.8 | 33.5 ms | 49.9 ms | 4.5 ms | 5.2 ms | 39 / 45 |
| 15v15 (914 figures) | 40.5 | 39.2 | 33.5 ms | 50.1 ms | 5.6 ms | 5.9 ms | 40 / 46 |
| 25v25 (1489 / 156 / 6) | 40.4 | 23.5 | 33.8 ms | 83.2 ms | 6.1 ms | 8.5 ms | 40 / 46 |

* At 25v25 the main thread was 79% busy (M-A1) and 82% busy (M-A3). Heap was 73 MB and 53 MB.
  Input latency p50 was 70 ms and 77 ms. Load time for M-A1 was 2.6 s.
* Up to 15v15 the two builds are level within the noise. At 25v25 under contention, M-A3 costs
  6 more draw calls (the new M-A3 meshes and effect batches) and about
  2.4 ms more render CPU. The FPS gap is larger than that alone explains, because the head run
  was the more contended one. Do not quote the 25v25 figure until the quiet rerun.


`web/src/gameplay/map.ts` (`paint()`) is byte-identical to `eb2b527`; with the 2D setting
Battle.tsx calls it exactly as before.

| Run | 4v4 p95 | 8v8 p95 | 15v15 p95 | 25v25 p95 (gate ≤ 3 ms) | 25v25 ×2.4 p95 | FPS |
|---|---|---|---|---|---|---|
| Headed, dev server | 1.4 | 1.7 | 2.0 | **2.7** | 2.8 | 60 |
| Headless, dev server, run 1 | 1.8 | 2.6 | 3.1 | 4.6 | 4.5 | 37–42 |
| Headless, dev server, run 2 | 1.5 | 2.5 | 3.5 | 4.5 | 4.4 | 34–45 |
| M-A2 part 1, headed, run 1 (2026-12-10, contended) | 3.8 | 3.1 | 4.2 | 6.6 | 7.1 | 1–60 |
| **M-A1 `e9f7988`**, headed, interleaved, same session | 3.2 | 4.5 | 4.7 | 8.4 | 6.3 | 38–59 |
| M-A2 part 1, headed, run 2, interleaved | 2.2 | 2.9 | 5.2 | 8.4 | 6.9 | 49–60 |
| **M-A1 `e9f7988`**, M-A3 session, run 1 | 1.4 | 1.8 | 2.1 | **2.7** | 2.6 | 60 |
| M-A3, run 1 (contended, 8v8 dipped to 45 FPS) | 1.2 | 1.9 | 3.1 | 3.9 | 4.9 | 45–60 |
| M-A3, run 2 | 1.2 | 1.6 | 2.1 | **2.8** | 2.5 | 59–60 |
| **M-A1 `e9f7988`**, run 2 | 1.0 | 1.9 | 2.2 | **2.9** | 2.9 | 60 |

**M-A3 runs (2026-12-10).** `map.ts` is still byte-identical to `eb2b527`. Run 2 passes the gate at
2.8 ms, against 2.7 and 2.9 ms for M-A1 in the same session. Run 1 was hit by contention (its 8v8
pass fell to 45 FPS). Files: `docs/phase40b/graphics/benchmark-ma3-2d-*.json`.

**M-A2 part 1 runs (2026-12-10).** The 2D paint code is still byte-identical to `eb2b527`. Yet on
the busy machine the accepted M-A1 build gave the same 25v25 p95, 8.4 ms, in the same session. So
the gate miss comes from contention (another game was using the GPU and CPU), not from this
branch. In run 1, the 4v4 pass dropped to 1 FPS for a moment, which shows how loaded the machine
was. Files: `docs/phase40b/graphics/benchmark-ws-a-3d-ma2-headed*.json`.

The headed run passes the gate (baseline 2.5 ms). The headless runs exceed it, but they ran
while other agents loaded the machine: even 4v4 dropped to ~40 FPS with a 50 ms frame p95,
against 60 FPS for the earlier baselines. Because the paint code is unchanged, we read the
headless numbers as contention, not a regression. They should be re-run on a quiet machine
before release. Files: `docs/phase40b/graphics/benchmark-ws-a-3d*.json`.

## 8. Tests

* `battlefield3d/picking.test.ts`: screen→ground→screen round trips at overhead, angled, low and
  reversed yaw over flat and hilly ground; first-hill hits; above-horizon fallback; regiment
  picking at any angle (and never behind the camera); rotated box select; camera fit tightness,
  blue-left default orientation, pan directions, drag-pan, zoom-to-cursor anchor, zoom clamps,
  terrain collision, landscape reach (wide/low/edge poses never put the eye beyond the modelled
  ground), presets and follow.
* `battlefield3d/graphics.test.ts`: setting parsing, URL override, WebGL fallback, preset budgets.
* `battlefield3d/useBattlefield3D.test.tsx`: 2D never loads the 3D module; a 3D choice persists,
  builds one view at that quality and disposes it on switching back; a failed start falls back to
  2D with a message; without WebGL the choice is remembered but 2D is kept.
* Layer tests live next to each layer (`terrain/`, `soldiers/`, `effects/`). M-A2 part 1 added:
  * `terrain/scatter.test.ts`: scatter is deterministic, stays on open ground inside the boundary
    and off the cart track, never exceeds .14 in height, and scales with the foliage factor.
    Undergrowth stays wholly inside its woods ellipse, and marsh-covered woods get none.
  * `effects/textures.test.ts`: the smoke atlas is deterministic, has 4 distinct cells with
    transparent borders, and gives each puff a stable variant (all 4 are used).
  * `soldiers/presentation.test.ts` (`figureFlags`): about 60% of routing foot rankers drop their
    weapons (stable per man) and re-arm on rally, cavalry are never disarmed, and only pike
    ranks ≥ 2 hold at the port in melee and charge.
* M-A3 added:
  * `effects/schedule.test.ts`: a volley's muzzle flashes and smoke ripple across the line (`volleyDelay`, from the flank inward, inside `volleyRippleTicks`), with one flash per authoritative shooter and no extra shots.
  * `soldiers/presentation.test.ts`: the fire pose starts with the same ripple delay as the flash; gun crews carry the crew flag and flinch at the shot.
  * `soldiers/models.test.ts`: guns have spoked wheels on the wheel part; horse legs are jointed (`horseHipY`/`horseKneeY` shins on parts 31–34, the knee ball only on high LOD); melee variants (`meleeVariant`) cover thrust, parry and butt-stroke, and crews always thrust.
  * `picking.test.ts`: General's eye places the camera behind the regiment at the preset pitch and distance, glides there, keeps picking exact, rides along with a moving regiment, clears the follow when the regiment is gone, and turns the short way round.
  * `terrain/fieldDressing.test.ts`: swathes, soil patches and drifts are deterministic and stay on open ground inside the field; cultivated parcels stay on open ground inside the margin without overlapping, come in more than one crop, stay translucent, and leave every earlier layer of a seed unchanged; band alpha fades at the edges; the swell shader changes only the normal, so the vertex heights stay authoritative; meadow zones cover every quarter of the field with both dry and cool tones and stay subtle (alpha ≤ .22).
  * `terrain/cutaway.test.ts`: the cutaway capsule widens towards the focus (in TypeScript and in the GLSL string), keeps fragments well below the sight line, and fades out with distance.
  * `picking.test.ts`: while riding in General's eye, `subject()` is the regiment (the look target is ahead of it); a pan clears it.
