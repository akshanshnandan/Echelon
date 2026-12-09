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
| `camera.ts` | `RtsCamera`: smoothed orbit rig (pan/zoom-to-cursor/rotate/pitch), presets, follow, battlefield fit, terrain collision |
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
view.followUnit(id);  view.rotate(rad);  view.tilt(rad);  view.zoomAt(multiplier);
view.toClient(x, y);  view.stats();  view.dispose();
```

Frames come from `sample(recording.frames, tick)` and events from the recording, exactly as
Battle.tsx does. In the live game, adding `&renderer=3d-high` to the URL selects 3D for that
session and exposes the view as `window.__echelon3d` for automation. The lab exposes
`window.__lab = { view, session, advance(sec), select(ids), pause(), setPace() }`.

## 3. Live game integration

* **Setting.** View menu → *Graphics*: 2D tactical (default), 3D · Low, 3D · Medium, 3D · High.
  Stored in `localStorage["echelon-graphics"]`; `?renderer=` overrides it for a session. Without
  WebGL (or if context creation fails) the game falls back to 2D and says so.
* **Lazy loading.** Battle.tsx imports only `battlefield3d/graphics.ts` statically; three.js and
  the 3D layers load with `import("../battlefield3d")` when 3D is chosen, so the 2D game does not
  download them.
* **Controls in 3D.** Left click / drag box select, right click / right-drag order (with facing),
  wheel zooms to the cursor, middle-drag pans, Shift/Ctrl/Alt + middle-drag orbits, WASD pans,
  Q/E rotate, Z/X tilt, F follows the selected regiment. View menu: Overhead, Angled, Ground,
  Follow, rotate ⟲/⟳, Reset view, Fit. Touch: one finger selects/orders as in 2D; two fingers pinch
  to zoom, twist to rotate and drag to pan.
* **2D unchanged.** With the 2D setting the paint path, input mapping and camera are the same as
  before (benchmark gate below).

## 4. Quality presets and budgets

| Preset | Pixel ratio cap | Shadows | Figures per man | Smoke / sparks / dust caps |
|---|---|---|---|---|
| Low | 1 | off | 0.5 | 90 / 40 / 40 |
| Medium | 1.5 | 2048 | 0.75 | 260 / 90 / 120 |
| High | 2 | 4096 | 1.0 | 600 / 180 / 260 |

Effects are hard-capped by these budgets and kept low and translucent so they never hide
selection rings, order paths or labels (overlays draw on top).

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

## 7. Benchmarks

See §7 results (filled in by the M-A1 benchmark run).

## 8. Tests

* `battlefield3d/picking.test.ts`: screen→ground→screen round trips at overhead, angled, low and
  reversed yaw over flat and hilly ground; first-hill hits; above-horizon fallback; regiment
  picking at any angle (and never behind the camera); rotated box select; camera fit tightness,
  blue-left default orientation, pan directions, drag-pan, zoom-to-cursor anchor, zoom clamps,
  terrain collision, presets and follow.
* `battlefield3d/graphics.test.ts`: setting parsing, URL override, WebGL fallback, preset budgets.
* Layer tests live next to each layer (`terrain/`, `soldiers/`, `effects/`).
