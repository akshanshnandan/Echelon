// The 3D battlefield view: owns the WebGL renderer, scene, lights, RTS camera and the layers
// (terrain, soldiers, effects, overlays). It renders authoritative inputs only: a sampled Frame,
// the fractional tick, the recent authoritative events and the UI Overlay. It never advances,
// mutates or decides anything in the simulation. Battle.tsx (live play), replays and
// multiplayer can all drive it through render().
import * as THREE from "three";
import { centerOf, clamp, dimensions, type Event, type Frame, type Point, type Side, type Unit } from "../gameplay/field";
import type { Camera } from "../gameplay/map";
import { armyView, RtsCamera } from "./camera";
import { regimentFootprint, type Layout } from "./scale";
import { OverlayLayer, type Overlay3D, type ScreenPoint } from "./overlays";
import { pickUnitOnScreen, projectToScreen, rayGround, screenRay, unitsInScreenRect } from "./picking";
import { qualityPresets, type ArmyLayer, type BattlefieldSetup, type CameraPose, type CameraPreset, type EffectsLayer,
  type FrameInput, type HeightSampler, type LayerContext, type Quality, type QualitySettings, type TerrainLayer } from "./types";

export type SkyLayer = { object: THREE.Object3D; sunDirection: THREE.Vector3; sunColor: THREE.ColorRepresentation;
  ambientSky: THREE.ColorRepresentation; ambientGround: THREE.ColorRepresentation; fogColor: THREE.ColorRepresentation;
  sunIntensity?: number; ambientIntensity?: number;
  fogDensity?: number; update?(camera: THREE.Camera): void; dispose(): void };

/**
 * Colour grade applied inside tone mapping (no extra render pass): ACES filmic, then a gentle
 * Imperial-art grade - warm amber highlights, slightly cooler umber shadows, a touch more
 * saturation and contrast. Materials that opt out of tone mapping (sky, HUD overlays) are untouched.
 */
const gradeChunk = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  color = ACESFilmicToneMapping( color );
  float luma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 shadows = vec3( 0.985, 0.99, 1.015 ), highlights = vec3( 1.035, 1.0, 0.94 );
  color *= mix( shadows, highlights, smoothstep( 0.08, 0.75, luma ) );
  // Tone mapping output is still linear: saturation is floored at zero and contrast is a power
  // curve around linear mid-grey, so dark shadows and the small blue of grass are never crushed to black.
  color = max( mix( vec3( luma ), color, 1.03 ), 0.0 );
  color = 0.18 * pow( color / 0.18, vec3( 1.05 ) );
  return clamp( color, 0.0, 1.0 );
}`;
let gradeInstalled: boolean | undefined;
/** Installs the grade once; false when three's chunk lacks the expected CustomToneMapping stub. */
export function gradeAvailable() {
  if (gradeInstalled !== undefined) return gradeInstalled;
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  const custom = /vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/;
  gradeInstalled = custom.test(chunk);
  if (gradeInstalled) THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(custom, gradeChunk);
  return gradeInstalled;
}

export type LayerFactories = {
  terrain?: (ctx: { setup: BattlefieldSetup; settings: QualitySettings }) => TerrainLayer;
  sky?: (settings: QualitySettings) => SkyLayer;
  army?: (ctx: LayerContext) => ArmyLayer;
  effects?: (ctx: LayerContext) => EffectsLayer;
};

/**
 * What the opening view frames (pure): the footprint corners of the player's living regiments,
 * padded, plus a lead point ahead of the army towards the enemy, and the direction to look
 * (army centroid towards enemy centroid; without enemies, towards the far side of the field).
 */
export function openingPlan(units: readonly Unit[], player: Side): { points: Point[]; toward: number } | undefined {
  const own = units.filter(u => u.alive && u.side === player);
  if (own.length === 0) return undefined;
  const enemy = units.filter(u => u.alive && u.side !== player);
  const centre = (list: readonly Unit[]) => ({ x: list.reduce((s, u) => s + u.x, 0) / list.length, y: list.reduce((s, u) => s + u.y, 0) / list.length });
  const c = centre(own);
  const e = enemy.length ? centre(enemy) : { x: player === "blue" ? c.x + 1 : c.x - 1, y: c.y };
  const toward = Math.atan2(e.y - c.y, e.x - c.x);
  const gap = Math.hypot(e.x - c.x, e.y - c.y);
  const points: Point[] = [];
  const fx = Math.cos(toward), fy = Math.sin(toward);
  for (const u of own) {
    // A box around the footprint (any facing) in the view's axes: padded across and in front (for
    // the standards and markers), only a little behind, so the rear rank can sit low on screen.
    const { front, depth } = regimentFootprint(u.kind, ((u as { formation?: Layout }).formation ?? "line"));
    const half = Math.max(front, depth) / 2, side = half + armyView.pad, back = half + 0.6, ahead = half + armyView.pad;
    for (const along of [-back, ahead]) for (const across of [-side, side])
      points.push({ x: u.x + fx * along - fy * across, y: u.y + fy * along + fx * across });
  }
  const lead = Math.min(armyView.lead, gap * 0.4);
  points.push({ x: c.x + Math.cos(toward) * lead, y: c.y + Math.sin(toward) * lead });
  return { points, toward };
}

/**
 * What the neutral (spectator) opening view frames (pure): the padded footprint corners of every
 * living regiment on both sides, so neither army is favoured.
 */
export function battlePlan(units: readonly Unit[]): Point[] {
  return footprints(units.filter(u => u.alive));
}

/** Padded footprint corners of regiments (any facing). */
function footprints(units: readonly Unit[]): Point[] {
  const points: Point[] = [];
  for (const u of units) {
    const { front, depth } = regimentFootprint(u.kind, ((u as { formation?: Layout }).formation ?? "line"));
    const r = Math.max(front, depth) / 2 + armyView.pad;
    for (const dx of [-r, r]) for (const dy of [-r, r]) points.push({ x: u.x + dx, y: u.y + dy });
  }
  return points;
}

/** Enemy regiments within this many field units of one of yours count as "the action". */
export const actionReach = 24;

/**
 * What the Angled preset frames (pure, M-A5): your living regiments (or just `focus`) plus the
 * enemy regiments engaging them (within `actionReach`). With no enemy that close, a lead point
 * towards the enemy keeps the view looking over your lines. A neutral viewer frames everything.
 */
export function actionPlan(units: readonly Unit[], player: Side | "neutral", focus?: Unit): Point[] {
  const living = units.filter(u => u.alive);
  if (player === "neutral" && !focus) return footprints(living);
  const ownSide = focus?.side ?? player;
  const own = focus ? [focus] : living.filter(u => u.side === ownSide);
  if (!own.length) return [];
  const enemy = living.filter(u => u.side !== ownSide);
  const engaged = enemy.filter(e => own.some(u => Math.hypot(e.x - u.x, e.y - u.y) <= actionReach));
  const points = footprints([...own, ...engaged]);
  if (!engaged.length && enemy.length) {
    const c = centroid(own), e = centroid(enemy), toward = Math.atan2(e.y - c.y, e.x - c.x);
    const lead = Math.min(armyView.lead, Math.hypot(e.x - c.x, e.y - c.y) * 0.4);
    points.push({ x: c.x + Math.cos(toward) * lead, y: c.y + Math.sin(toward) * lead });
  }
  return points;
}

/**
 * Where the Ground preset stands (pure, M-A5): behind `focus`, or else your regiment nearest the
 * enemy (the front), looking at the nearest enemy regiment (or along its facing if none).
 */
export function groundPlan(units: readonly Unit[], player: Side | "neutral", focus?: Unit): { focus: Point; toward: number } | undefined {
  const living = units.filter(u => u.alive);
  const nearest = (u: Unit) => living.filter(e => e.side !== u.side)
    .reduce<{ unit?: Unit; d: number }>((best, e) => { const d = Math.hypot(e.x - u.x, e.y - u.y); return d < best.d ? { unit: e, d } : best; }, { d: Infinity });
  const candidates = focus ? [focus] : living.filter(u => player === "neutral" || u.side === player);
  let subject: Unit | undefined, foe: Unit | undefined, gap = Infinity;
  for (const u of candidates) {
    const n = nearest(u);
    if (!subject || n.d < gap) { subject = u; foe = n.unit; gap = n.d; }
  }
  if (!subject) return undefined;
  return { focus: { x: subject.x, y: subject.y }, toward: foe ? Math.atan2(foe.y - subject.y, foe.x - subject.x) : subject.facing };
}

const centroid = (list: readonly Unit[]) => ({ x: list.reduce((s, u) => s + u.x, 0) / list.length, y: list.reduce((s, u) => s + u.y, 0) / list.length });

export type View3DOptions = { setup: BattlefieldSetup; quality: Quality; multiple?: boolean; layers?: LayerFactories };

export { webglAvailable } from "./graphics";

/** Minimal flat terrain used when no terrain layer is supplied (tests, fallback). */
function flatTerrain(setup: BattlefieldSetup): TerrainLayer {
  const { width, height } = dimensions(setup.size);
  const geometry = new THREE.PlaneGeometry(width * 3, height * 3).rotateX(-Math.PI / 2).translate(width / 2, 0, height / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: "#5d6b3f" }));
  mesh.receiveShadow = true;
  return { object: mesh, heightAt: () => 0, extent: Math.min(width, height), stats: () => ({ triangles: 2 }),
    dispose: () => { geometry.dispose(); (mesh.material as THREE.Material).dispose(); } };
}

export class Battlefield3DView {
  readonly kind = "3d" as const;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.3, 4000);
  readonly rig: RtsCamera;
  readonly settings: QualitySettings;
  readonly heightAt: HeightSampler;
  private terrain: TerrainLayer;
  private sky?: SkyLayer;
  private army?: ArmyLayer;
  private effects?: EffectsLayer;
  private overlays: OverlayLayer;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private labels: HTMLCanvasElement;
  private vignette: HTMLDivElement;
  private labelContext: CanvasRenderingContext2D | null;
  private size = { width: 0, height: 0 };
  private started = performance.now();
  private last = performance.now();
  private synced?: Camera;
  private touches = new Map<number, ScreenPoint>();
  private gesture?: { distance: number; angle: number; mid: ScreenPoint };
  private fitted = false;
  readonly timings = { build: 0, frames: 0 };
  frame?: Frame;

  constructor(readonly canvas: HTMLCanvasElement, readonly options: View3DOptions) {
    const buildStart = performance.now();
    this.settings = qualityPresets[options.quality];
    const { setup } = options;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.settings.antialias, powerPreference: "high-performance", stencil: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.pixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = gradeAvailable() ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = this.settings.shadowMap > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const layers = options.layers ?? {};
    this.terrain = layers.terrain?.({ setup, settings: this.settings }) ?? flatTerrain(setup);
    this.heightAt = this.terrain.heightAt;
    this.scene.add(this.terrain.object);
    this.sky = layers.sky?.(this.settings);
    if (this.sky) this.scene.add(this.sky.object);
    this.scene.background = new THREE.Color(this.sky?.fogColor ?? "#c9c2ad");
    this.scene.fog = new THREE.Fog(new THREE.Color(this.sky?.fogColor ?? "#c9c2ad"), 200, 900);

    this.hemi = new THREE.HemisphereLight(this.sky?.ambientSky ?? "#d9e2ef", this.sky?.ambientGround ?? "#5b5136", this.sky?.ambientIntensity ?? 1.15);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(this.sky?.sunColor ?? "#ffe2b8", this.sky?.sunIntensity ?? 2.4);
    this.sun.castShadow = this.settings.shadowMap > 0;
    if (this.sun.castShadow) {
      this.sun.shadow.mapSize.set(this.settings.shadowMap, this.settings.shadowMap);
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.03;
      this.sun.shadow.radius = 2;
    }
    this.scene.add(this.sun, this.sun.target);

    const ctx: LayerContext = { setup, settings: this.settings, heightAt: this.heightAt };
    this.army = layers.army?.(ctx);
    if (this.army) this.scene.add(this.army.object);
    this.effects = layers.effects?.(ctx);
    if (this.effects) this.scene.add(this.effects.object);
    if (this.effects && this.sky) this.effects.setLighting?.(this.sky.sunDirection, this.sky.sunColor);
    this.overlays = new OverlayLayer(setup, this.heightAt, !!options.multiple);
    this.scene.add(this.overlays.object);

    const { width, height } = dimensions(setup.size);
    // The eye stays well inside the modelled landscape (flat fallback: a generous default).
    this.rig = new RtsCamera(this.camera, { width, height }, this.heightAt, (this.terrain.extent ?? Math.max(width, height)) * .82);

    this.labels = document.createElement("canvas");
    this.labels.className = "battlefield3d-labels";
    Object.assign(this.labels.style, { position: "absolute", left: "0", top: "0", pointerEvents: "none", zIndex: "1" });
    this.labels.setAttribute("aria-hidden", "true");
    canvas.insertAdjacentElement("afterend", this.labels);
    this.labelContext = this.labels.getContext("2d");
    // Soft vignette (CSS, no render cost) that frames the scene like the Imperial art; it never
    // reaches the centre of the screen, so tactical information is not obscured.
    this.vignette = document.createElement("div");
    this.vignette.className = "battlefield3d-vignette";
    this.vignette.setAttribute("aria-hidden", "true");
    Object.assign(this.vignette.style, { position: "absolute", inset: "0", pointerEvents: "none", zIndex: "0",
      background: "radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 62%, rgba(28,18,8,.26) 100%)" });
    canvas.insertAdjacentElement("afterend", this.vignette);
    canvas.dataset.renderer = "3d";
    canvas.addEventListener("pointerdown", this.onTouchDown);
    canvas.addEventListener("pointermove", this.onTouchMove);
    canvas.addEventListener("pointerup", this.onTouchUp);
    canvas.addEventListener("pointercancel", this.onTouchUp);
    this.timings.build = performance.now() - buildStart;
  }

  private resize() {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height) return false;
    if (width !== this.size.width || height !== this.size.height) {
      this.size = { width, height };
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      this.labels.width = Math.round(width * ratio);
      this.labels.height = Math.round(height * ratio);
      this.labels.style.width = `${width}px`;
      this.labels.style.height = `${height}px`;
      this.labelContext?.setTransform(ratio, 0, 0, ratio, 0, 0);
      // Until the player moves the camera, a resize (window, rotation, HUD layout) re-frames the opening view.
      const untouched = !this.fitted || this.atOpening();
      this.rig.refit();
      if (untouched) { this.openingView(true); this.fitted = true; }
    }
    return true;
  }

  /**
   * Synchronises with Battle.tsx's 2D camera ref (used by the minimap, navigate and the
   * cinematic director): external changes move the 3D target; afterwards the 3D pose is
   * written back so the minimap viewport stays meaningful.
   */
  private syncCamera(cam?: Camera) {
    if (!cam) return;
    const center = centerOf(this.options.setup.size);
    const s = this.synced;
    if (s && (Math.abs(s.x - cam.x) > 1e-6 || Math.abs(s.y - cam.y) > 1e-6 || Math.abs(s.zoom - cam.zoom) > 1e-6)) {
      this.rig.follow = undefined;
      this.rig.goal.target = this.rig.clampTarget({ x: center.x - cam.x, y: center.y - cam.y });
      if (Math.abs(s.zoom - cam.zoom) > 1e-6) this.rig.goal.distance = clamp(this.rig.fit() / cam.zoom, this.rig.minDistance, this.rig.maxDistance);
    }
  }
  private writeCamera(cam?: Camera) {
    if (!cam) return;
    const center = centerOf(this.options.setup.size);
    cam.x = center.x - this.rig.goal.target.x;
    cam.y = center.y - this.rig.goal.target.y;
    cam.zoom = clamp(this.rig.fit() / this.rig.goal.distance, 0.8, 3.6);
    this.synced = { ...cam };
  }

  render(frame: Frame, tick: number, recent: readonly Event[], overlay: Overlay3D, cam?: Camera) {
    this.frame = frame;
    if (!this.resize()) return;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.syncCamera(cam);
    this.rig.update(dt);
    this.writeCamera(cam);
    const time = (now - this.started) / 1000;

    // Fog: keep the battlefield clear, let the surrounding country fade (atmospheric perspective).
    const fog = this.scene.fog as THREE.Fog, distance = this.rig.pose.distance;
    fog.near = distance * 0.9 + 30;
    fog.far = distance * 2.6 + 420;

    // Sun shadows follow the camera target with an extent that matches the view.
    const sunDir = this.sky?.sunDirection ?? new THREE.Vector3(-0.55, 0.62, 0.42).normalize();
    const target = this.rig.pose.target;
    const extent = clamp(distance * 0.9, 14, Math.max(this.rig.bounds.width, this.rig.bounds.height) * 0.75);
    const ground = this.heightAt(target.x, target.y);
    this.sun.target.position.set(target.x, ground, target.y);
    this.sun.position.set(target.x + sunDir.x * 160, ground + sunDir.y * 160, target.y + sunDir.z * 160);
    if (this.sun.castShadow) {
      const shadow = this.sun.shadow.camera;
      shadow.left = shadow.bottom = -extent; shadow.right = shadow.top = extent;
      shadow.near = 10; shadow.far = 400;
      shadow.updateProjectionMatrix();
    }

    this.sky?.update?.(this.camera);
    // Trees are cut away around the sight line to the look target, or, while General's eye rides
    // with a regiment (looking ahead of it), around the line to the regiment itself.
    this.terrain.update?.(time, this.camera, this.rig.subject() ?? target);
    const input: FrameInput = { frame, tick, recent, overlay, time, dt, camera: this.camera };
    this.army?.update(input);
    this.effects?.update(input);
    // Outline widths scale with each segment's distance from the camera, so lines keep a similar
    // on-screen weight and close or ground-level views are not covered by thick ground lines.
    const eye = this.camera.position;
    this.overlays.update(frame, overlay, tick, 1, { x: eye.x, y: eye.z, z: eye.y, reference: this.rig.fit() });
    this.renderer.render(this.scene, this.camera);
    this.timings.frames++;
    if (this.labelContext) this.overlays.drawLabels(this.labelContext, this.camera, frame, overlay, tick, this.size.width, this.size.height,
      (x, y) => this.pixelsPerUnit(x, y));
  }

  /** Approximate screen pixels per field unit at a ground point (for label sizing). */
  pixelsPerUnit(x: number, y: number) {
    const h = this.heightAt(x, y);
    const a = projectToScreen(this.camera, x, h, y, this.size.width, this.size.height);
    const b = projectToScreen(this.camera, x, h + 1, y, this.size.width, this.size.height);
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private local(clientX: number, clientY: number): ScreenPoint {
    const bounds = this.canvas.getBoundingClientRect();
    return { x: clientX - bounds.left, y: clientY - bounds.top };
  }

  /** Ground point (field coordinates) under a client position. Snaps to a regiment under the cursor. */
  point(clientX: number, clientY: number, units?: readonly Unit[]): Point {
    const p = this.local(clientX, clientY);
    const bounds = this.canvas.getBoundingClientRect();
    if (units) {
      const unit = pickUnitOnScreen(units.filter(u => u.alive), this.camera, p, bounds.width, bounds.height, this.heightAt, 1.1);
      if (unit) return { x: unit.x, y: unit.y };
    }
    const { origin, direction } = screenRay(this.camera, p.x, p.y, bounds.width, bounds.height);
    return rayGround(origin, direction, this.heightAt);
  }

  unitsInScreenBox(a: ScreenPoint, b: ScreenPoint, units: readonly Unit[]) {
    const bounds = this.canvas.getBoundingClientRect();
    return unitsInScreenRect(units, this.camera, this.local(a.x, a.y), this.local(b.x, b.y), bounds.width, bounds.height, this.heightAt);
  }
  toLocal(clientX: number, clientY: number) { return this.local(clientX, clientY); }
  /** Client (page) coordinates of a field point on the ground, e.g. for automation and tooltips. */
  toClient(x: number, y: number, lift = 0.25) {
    const bounds = this.canvas.getBoundingClientRect();
    const p = projectToScreen(this.camera, x, this.heightAt(x, y) + lift, y, bounds.width, bounds.height);
    return { x: p.x + bounds.left, y: p.y + bounds.top, visible: p.depth >= -1 && p.depth <= 1 };
  }

  panPixels(dx: number, dy: number) { this.rig.panPixels(dx, dy, this.size.height || 1); }
  /** WASD: x = +1 left, y = +1 up (the 2D convention used by Battle.tsx), speed scales with distance. */
  keyPan(x: number, y: number, dt: number) {
    const speed = Math.max(6, this.rig.goal.distance * 0.9) * dt;
    this.rig.panView(-x * speed, y * speed);
  }
  zoomAt(multiplier: number, clientX?: number, clientY?: number) {
    const anchor = clientX === undefined || clientY === undefined ? undefined : this.point(clientX, clientY);
    this.rig.zoom(multiplier, anchor);
  }
  rotate(delta: number) { this.rig.rotate(delta); }
  tilt(delta: number) { this.rig.tilt(delta); }
  /**
   * Named view; angled and ground views centre on the given regiment when it is still on the field.
   * "reset" is the opening command view of the player's own army (see `openingView`).
   */
  preset(name: CameraPreset, focusId?: number) {
    if (name === "reset") { this.openingView(false); return; }
    const unit = focusId === undefined ? undefined : this.frame?.units.find(u => u.id === focusId && u.alive);
    // Angled and Ground frame your army and the action (or the given regiment) within the HUD-free
    // part of the canvas, rather than the field centre, which the HUD bands may cover.
    const units = this.frame?.units ?? [], player = this.options.setup.player ?? "blue";
    if (name === "angled") {
      const points = actionPlan(units, player, unit);
      if (points.length) { this.rig.angledOn(points, unit ? this.rig.fit() * 0.6 : undefined); return; }
    }
    if (name === "ground") {
      const plan = groundPlan(units, player, unit);
      if (plan) { this.rig.groundAt(plan.focus, plan.toward); return; }
    }
    this.rig.preset(name, unit ? { x: unit.x, y: unit.y } : undefined);
  }

  private opening?: CameraPose;
  /** True while the camera goal is still the last opening view (the player has not moved it). */
  private atOpening() {
    const o = this.opening, g = this.rig.goal;
    return !!o && Math.abs(o.distance - g.distance) < 1e-6 && Math.abs(o.yaw - g.yaw) < 1e-6 && Math.abs(o.pitch - g.pitch) < 1e-6
      && Math.abs(o.target.x - g.target.x) < 1e-6 && Math.abs(o.target.y - g.target.y) < 1e-6;
  }
  /**
   * Opening command view: the player's living regiments (setup.player, default blue) seen from
   * behind, looking towards the enemy, framed clear of the HUD bands (camera `armyView`). A neutral
   * viewer (spectator) gets both armies side-on instead (camera `battleView`). Without a
   * frame or an army it falls back to the whole-field default.
   */
  openingView(immediate: boolean) {
    const player = this.options.setup.player ?? "blue";
    if (player === "neutral") {
      const points = battlePlan(this.frame?.units ?? []);
      this.rig.frameBattle(points, immediate);
      if (immediate && !points.length) Object.assign(this.rig.pose, this.rig.goal, { target: { ...this.rig.goal.target } });
      this.opening = { ...this.rig.goal, target: { ...this.rig.goal.target } };
      return;
    }
    const plan = openingPlan(this.frame?.units ?? [], player);
    if (plan) this.rig.frameArmy(plan.points, plan.toward, immediate);
    else {
      this.rig.preset("reset");
      if (immediate) Object.assign(this.rig.pose, this.rig.goal, { target: { ...this.rig.goal.target } });
    }
    this.opening = { ...this.rig.goal, target: { ...this.rig.goal.target } };
  }
  setPose(pose: Partial<CameraPose>, immediate = false) { this.rig.setPose(pose, immediate); }
  /**
   * General's eye: a near-ground view from just behind the regiment, looking along its facing,
   * riding along with it until the player pans. Returns false if the regiment is gone.
   */
  generalEye(id: number | undefined) {
    const find = () => (id === undefined ? undefined : this.frame?.units.find(u => u.id === id && u.alive));
    const unit = find();
    if (!unit) return false;
    this.rig.general({ x: unit.x, y: unit.y }, unit.facing, () => {
      const u = find();
      return u ? { x: u.x, y: u.y } : undefined;
    });
    return true;
  }
  /** Follows a regiment until the player pans; returns false if it is gone. */
  followUnit(id: number | undefined) {
    if (id === undefined) { this.rig.follow = undefined; return false; }
    this.rig.follow = () => {
      const unit = this.frame?.units.find(u => u.id === id && u.alive);
      if (!unit) { this.rig.follow = undefined; return undefined; }
      return { x: unit.x, y: unit.y };
    };
    if (this.rig.goal.distance > 40) this.rig.goal.distance = 26;
    return true;
  }
  /** True while a two-finger touch gesture (pinch/rotate) is in progress. */
  gestureActive() { return this.touches.size >= 2 || !!this.gesture; }

  private onTouchDown = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    this.touches.set(event.pointerId, this.local(event.clientX, event.clientY));
  };
  private onTouchMove = (event: PointerEvent) => {
    if (event.pointerType !== "touch" || !this.touches.has(event.pointerId)) return;
    this.touches.set(event.pointerId, this.local(event.clientX, event.clientY));
    if (this.touches.size < 2) return;
    const [a, b] = [...this.touches.values()];
    const distance = Math.hypot(b.x - a.x, b.y - a.y), angle = Math.atan2(b.y - a.y, b.x - a.x);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (this.gesture) {
      this.rig.zoom(distance / Math.max(1, this.gesture.distance));
      this.rig.rotate(angle - this.gesture.angle);
      this.panPixels(mid.x - this.gesture.mid.x, mid.y - this.gesture.mid.y);
    }
    this.gesture = { distance, angle, mid };
  };
  private onTouchUp = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    this.touches.delete(event.pointerId);
    if (this.touches.size < 2) setTimeout(() => { if (this.touches.size < 2) this.gesture = undefined; }, 0);
  };

  stats() {
    const info = this.renderer.info;
    return { drawCalls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures,
      buildMs: Math.round(this.timings.build), terrain: this.terrain.stats(), army: this.army?.stats() ?? {}, effects: this.effects?.stats() ?? {} };
  }

  dispose() {
    this.canvas.removeEventListener("pointerdown", this.onTouchDown);
    this.canvas.removeEventListener("pointermove", this.onTouchMove);
    this.canvas.removeEventListener("pointerup", this.onTouchUp);
    this.canvas.removeEventListener("pointercancel", this.onTouchUp);
    delete this.canvas.dataset.renderer;
    this.labels.remove();
    this.vignette.remove();
    this.army?.dispose(); this.effects?.dispose(); this.overlays.dispose(); this.terrain.dispose(); this.sky?.dispose();
    this.renderer.dispose();
    // Release the GPU context only when the canvas is gone (graphics switch, leaving the battle).
    // A canvas that stays mounted (React fast refresh, effect re-runs) keeps its context so a new
    // view can reuse it; a force-lost context cannot be re-created on the same element.
    if (!this.canvas.isConnected) this.renderer.forceContextLoss();
  }
}
