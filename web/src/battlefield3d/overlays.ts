// Tactical overlays for the 3D battlefield: terrain-conforming ribbons for selection rings,
// order paths, slot previews, ranges and charge targets, static zone/objective meshes, and a
// screen-space label canvas (morale bars, type icons, objective names, drag box).
// Everything here mirrors what the 2D tactical canvas (gameplay/map.ts) shows, from the same
// Overlay and Frame inputs; nothing is invented.
import * as THREE from "three";
import { catalog } from "../gameplay/catalog";
import { centerOf, dimensions, type Frame, type Point, type Unit } from "../gameplay/field";
import type { Overlay } from "../gameplay/map";
import { rulesV2 } from "../gameplay/rules-v2";
import type { UnitV4 } from "../gameplay/rules-v4";
import type { UnitV5 } from "../gameplay/rules-v5";
import { projectToScreen } from "./picking";
import { regimentFootprint, type Layout } from "./scale";
import type { BattlefieldSetup, HeightSampler } from "./types";

export type ScreenPoint = { x: number; y: number };
export type Overlay3D = Overlay & { screenBox?: [ScreenPoint, ScreenPoint]; hovered?: number };

const lift = 0.07;
type RGBA = [number, number, number, number];
const rgba = (hex: string, alpha = 1): RGBA => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b, alpha];
};
const colors = {
  select: rgba("#fff0bc", .95), order: rgba("#ffedb9", .85), blueTint: rgba("#8fc4ec", .38), redTint: rgba("#f1a08a", .38),
  slot: rgba("#f5e5b7", .9), blocked: rgba("#ff9985", .95), rangeBlue: rgba("#fae2a7", .8), rangeRed: rgba("#ffb1a0", .8),
  chargeReady: rgba("#f4d58d", .95), chargeAway: rgba("#b8d8c7", .85), earthwork: rgba("#d8b787", .9), pending: rgba("#e8ddb8", .75),
  hover: rgba("#fff7da", .6), deployEdge: rgba("#a9dcf0", .7),
};

/** Width factor for a ribbon point seen from `eye`: distance / reference, clamped to [0.04, 1.4]. */
export const eyeScale = (eye: { x: number; y: number; z: number; reference: number }, x: number, y: number, heightAt: HeightSampler) =>
  Math.min(1.4, Math.max(0.04, Math.hypot(x - eye.x, y - eye.y, heightAt(x, y) - eye.z) / Math.max(1e-6, eye.reference)));

/** Opacity factor of the regiment side tint by camera distance: 0 within ~14 units, 1 beyond ~45. */
export const tintFade = (distance: number) => {
  const t = Math.min(1, Math.max(0, (distance - 14) / 31));
  return t * t * (3 - 2 * t);
};

/** Extra side-tint strength far out (0 within 60 units, 1 beyond 120), where figures are a few pixels. */
export const tintFar = (distance: number) => Math.min(1, Math.max(0, (distance - 60) / 60));

/** Battles up to this many regiments (15v15) get banner plates at wide zoom instead of type glyphs. */
export const plateBattleLimit = 30;

/**
 * How a regiment is marked above its morale bar: nothing up close (the figures carry it), a small
 * side-coloured banner plate on a pole at wide zoom in small battles (so the real formation stays
 * the thing you look at), or the compact type glyph in big battles. Routing always shows a mark.
 */
export function unitMarker(regiments: number, pixelsPerUnit: number, routing: boolean): "none" | "plate" | "glyph" {
  if (pixelsPerUnit >= 14) return routing ? "glyph" : "none";
  return regiments <= plateBattleLimit ? "plate" : "glyph";
}

/** A dynamic batch of flat ribbons that follow the ground. */
export class RibbonBatch {
  readonly mesh: THREE.Mesh;
  private positions: Float32Array;
  private colours: Float32Array;
  private count = 0;
  /** Multiplier on line widths so outlines keep a similar on-screen weight at any zoom. */
  scale = 1;
  /**
   * Optional camera position (field x, field y, height) and reference distance: when set, each
   * segment's width is also scaled by its distance from the eye / reference (clamped), so lines
   * keep a near-constant on-screen weight even right in front of a low camera.
   */
  eye?: { x: number; y: number; z: number; reference: number };
  constructor(private heightAt: HeightSampler, private capacity = 60000) {
    this.positions = new Float32Array(capacity * 3);
    this.colours = new Float32Array(capacity * 4);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.colours, 4).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }
  begin() { this.count = 0; }
  private vertex(x: number, y: number, c: RGBA) {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.positions[i * 3] = x; this.positions[i * 3 + 1] = this.heightAt(x, y) + lift; this.positions[i * 3 + 2] = y;
    this.colours.set(c, i * 4);
  }
  /** Adds a polyline of the given world width; dash = [on, off] in field units. */
  polyline(points: readonly Point[], width: number, c: RGBA, closed = false, dash?: [number, number]) {
    const path = closed ? [...points, points[0]] : points;
    // Subdivide so the ribbon follows relief.
    const dense: Point[] = [];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], length = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.max(1, Math.ceil(length / 1.2));
      for (let s = 0; s < steps; s++) dense.push({ x: a.x + (b.x - a.x) * s / steps, y: a.y + (b.y - a.y) * s / steps });
    }
    dense.push(path[path.length - 1]);
    let travelled = 0;
    const base = width * this.scale / 2, eye = this.eye;
    for (let i = 0; i < dense.length - 1; i++) {
      const a = dense[i], b = dense[i + 1], length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 1e-6) continue;
      const half = eye ? base * eyeScale(eye, (a.x + b.x) / 2, (a.y + b.y) / 2, this.heightAt) : base;
      const nx = -(b.y - a.y) / length * half, ny = (b.x - a.x) / length * half;
      const start = travelled;
      travelled += length;
      if (dash) {
        const period = dash[0] + dash[1];
        const phase = start % period;
        if (phase > dash[0]) continue;
      }
      this.vertex(a.x + nx, a.y + ny, c); this.vertex(a.x - nx, a.y - ny, c); this.vertex(b.x + nx, b.y + ny, c);
      this.vertex(b.x + nx, b.y + ny, c); this.vertex(a.x - nx, a.y - ny, c); this.vertex(b.x - nx, b.y - ny, c);
    }
  }
  ellipse(center: Point, rx: number, ry: number, rotation: number, width: number, c: RGBA, dash?: [number, number]) {
    const points: Point[] = [];
    const segments = Math.max(24, Math.min(96, Math.round((rx + ry) * 5)));
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    for (let i = 0; i < segments; i++) {
      const t = i / segments * Math.PI * 2, x = Math.cos(t) * rx, y = Math.sin(t) * ry;
      points.push({ x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos });
    }
    this.polyline(points, width, c, true, dash);
  }
  rect(center: Point, depth: number, front: number, rotation: number, width: number, c: RGBA, dash?: [number, number]) {
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const corners = [[depth / 2, -front / 2], [depth / 2, front / 2], [-depth / 2, front / 2], [-depth / 2, -front / 2]]
      .map(([x, y]) => ({ x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos }));
    this.polyline(corners, width, c, true, dash);
  }
  /** A filled quad (two triangles per relief cell) for unit ground tints. */
  fillRect(center: Point, depth: number, front: number, rotation: number, c: RGBA) {
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const at = (x: number, y: number): Point => ({ x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos });
    const nx = 2, ny = 3;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x0 = -depth / 2 + depth * i / nx, x1 = -depth / 2 + depth * (i + 1) / nx;
      const y0 = -front / 2 + front * j / ny, y1 = -front / 2 + front * (j + 1) / ny;
      const a = at(x0, y0), b = at(x1, y0), d = at(x0, y1), e = at(x1, y1);
      this.vertex(a.x, a.y, c); this.vertex(b.x, b.y, c); this.vertex(e.x, e.y, c);
      this.vertex(a.x, a.y, c); this.vertex(e.x, e.y, c); this.vertex(d.x, d.y, c);
    }
  }
  end() {
    const geometry = this.mesh.geometry;
    geometry.setDrawRange(0, this.count);
    (geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    return this.count;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/**
 * A subdivided, terrain-conforming flat patch used for static zones (deployment, objectives).
 * `feather` fades the outermost row of cells to transparent so the zone has no hard plate edge.
 */
export function groundPatch(heightAt: HeightSampler, shape: (u: number, v: number) => Point, nu: number, nv: number, color: string, opacity: number, feather = false) {
  const positions: number[] = [], index: number[] = [], colours: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = shape(i / nu, j / nv);
    positions.push(p.x, heightAt(p.x, p.y) + lift * .6, p.y);
    colours.push(1, 1, 1, feather ? Math.min(1, i, nu - i, j, nv - j) : 1);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    index.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (feather) geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 4));
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    vertexColors: feather, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 5;
  return mesh;
}

export const layoutOf = (unit: Unit): Layout => {
  const tactical = unit as Partial<UnitV4>;
  return tactical.pendingFormation ?? tactical.formation ?? "line";
};

export class OverlayLayer {
  readonly object = new THREE.Group();
  readonly ribbons: RibbonBatch;
  readonly tints: RibbonBatch;
  private deploy: THREE.Mesh;
  private deployZone: Point[];
  private objectiveDiscs: THREE.Mesh[] = [];
  private objectiveCenters: Point[];
  private objectiveRadius: number;

  constructor(private setup: BattlefieldSetup, private heightAt: HeightSampler, multiple: boolean) {
    const { width, height } = dimensions(setup.size);
    this.ribbons = new RibbonBatch(heightAt);
    this.tints = new RibbonBatch(heightAt, 30000);
    this.tints.mesh.renderOrder = 6;
    this.object.add(this.tints.mesh, this.ribbons.mesh);
    // Deployment zone: a light feathered wash (no hard plate) plus a thin dashed outline drawn as a
    // ribbon each deploy frame, so the exact legal boundary stays readable.
    const x0 = 2, x1 = width / 4, y0 = 2, y1 = height - 2;
    this.deployZone = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    this.deploy = groundPatch(heightAt, (u, v) => ({ x: x0 + u * (x1 - x0), y: y0 + v * (y1 - y0) }), 12, 24, "#8acce4", .13, true);
    this.object.add(this.deploy);
    const center = centerOf(setup.size);
    this.objectiveCenters = multiple ? [-1, 0, 1].map(i => ({ x: center.x, y: center.y + height * i * .22 })) : [center];
    this.objectiveRadius = multiple ? 8 : 10;
    for (const c of this.objectiveCenters) {
      const r = this.objectiveRadius;
      const disc = groundPatch(heightAt, (u, v) => ({ x: c.x + Math.cos(u * Math.PI * 2) * r * v, y: c.y + Math.sin(u * Math.PI * 2) * r * v }), 64, 6, "#f4e3ae", .08);
      this.objectiveDiscs.push(disc);
      this.object.add(disc);
    }
  }

  update(frame: Frame, overlay: Overlay3D, tick: number, widthScale = 1, eye?: RibbonBatch["eye"]) {
    this.ribbons.scale = eye ? 1 : widthScale;
    this.ribbons.eye = eye;
    const { selected, liveOrders, slots, blocked, aim, clean, range, chargeTargets } = overlay;
    this.deploy.visible = frame.phase === "deploy" && !clean;
    const owners = frame.objectives?.length === 3 ? frame.objectives : [frame.objective];
    const showObjectives = frame.objectives?.length === 3 || frame.objectives === undefined;
    const r = this.ribbons, t = this.tints;
    r.begin(); t.begin();
    if (this.deploy.visible) r.polyline(this.deployZone, .1, colors.deployEdge, true, [.9, .55]);
    // Objective rings are ribbons so their outline keeps its on-screen weight when zoomed in.
    this.objectiveDiscs.forEach((disc, i) => {
      const owner = owners[i] ?? null;
      const shade = owner === "blue" ? "#b8deef" : owner === "red" ? "#ffc0a7" : "#f4e3ae";
      (disc.material as THREE.MeshBasicMaterial).color.set(shade);
      disc.visible = showObjectives;
      if (showObjectives) r.ellipse(this.objectiveCenters[i], this.objectiveRadius, this.objectiveRadius, 0, .28, rgba(shade, .85));
    });
    if (!clean && range) {
      const unit = frame.units.find(u => u.id === range.id);
      if (unit) {
        const c = unit.side === "red" ? colors.rangeRed : colors.rangeBlue;
        r.ellipse(unit, range.maximum, range.maximum, 0, .16, c, range.blocked ? [.65, .5] : undefined);
        if (range.minimum) r.ellipse(unit, range.minimum, range.minimum, 0, .12, c, [.4, .4]);
      }
    }
    for (const unit of frame.units) {
      if (!unit.alive) continue;
      const layout = layoutOf(unit);
      const { front, depth } = regimentFootprint(unit.kind, layout);
      const tint = unit.side === "blue" ? colors.blueTint : colors.redTint;
      const faded: RGBA = unit.routing ? [tint[0], tint[1], tint[2], tint[3] * .5] : tint;
      if (!clean) {
        // The side tint helps at tactical distances; up close the uniforms and contact shadows carry
        // it, so the plate fades out instead of reading as a pale board under the ranks.
        const eye = this.ribbons.eye;
        const distance = eye ? Math.hypot(unit.x - eye.x, unit.y - eye.y, this.heightAt(unit.x, unit.y) - eye.z) : 45;
        const near = eye ? tintFade(distance) * (1 + tintFar(distance)) : 1;
        if (near > .01) t.fillRect(unit, depth + .3, front + .3, unit.facing, [faded[0], faded[1], faded[2], faded[3] * .28 * near]);
        // Facing chevron ahead of the regiment.
        const f = { x: Math.cos(unit.facing), y: Math.sin(unit.facing) }, s = { x: -f.y, y: f.x };
        const tip = { x: unit.x + f.x * (depth / 2 + .55), y: unit.y + f.y * (depth / 2 + .55) };
        r.polyline([{ x: tip.x - f.x * .32 + s.x * .28, y: tip.y - f.y * .32 + s.y * .28 }, tip,
          { x: tip.x - f.x * .32 - s.x * .28, y: tip.y - f.y * .32 - s.y * .28 }], .09, faded);
      }
      const v5 = unit as Partial<UnitV5>;
      if (v5.entrenched || (v5.entrenchUntil ?? 0) > tick)
        r.rect(unit, depth + .8, front + .8, unit.facing, .16, colors.earthwork, v5.entrenched ? undefined : [.3, .24]);
      if (!clean && (unit as Partial<UnitV4>).pendingFormation) r.rect(unit, depth + .5, front + .5, unit.facing, .08, colors.pending, [.32, .2]);
      if (!clean && overlay.hovered === unit.id && !selected.includes(unit.id))
        r.ellipse(unit, depth / 2 + .5, front / 2 + .5, unit.facing, .08, colors.hover);
      const mark = chargeTargets?.find(target => target.id === unit.id);
      if (mark) r.ellipse(unit, 3.4, 3.4, 0, .2, mark.ready ? colors.chargeReady : colors.chargeAway, mark.ready ? undefined : [.55, .4]);
      if (selected.includes(unit.id)) {
        r.ellipse(unit, depth / 2 + .55, front / 2 + .55, unit.facing, .16, colors.select);
        let origin: Point = unit;
        for (const [index, order] of (liveOrders?.[unit.id]?.orders ?? unit.orders).entries()) {
          const target = order.target === undefined ? order.point : frame.units[order.target] ?? order.point;
          r.polyline([origin, target], .12, colors.order, false, [.45, .35]);
          r.ellipse(target, index ? .32 : .62, index ? .32 : .62, 0, .1, colors.order);
          if (!index) r.ellipse(target, .12, .12, 0, .16, colors.select);
          origin = target;
        }
      }
    }
    if (!clean) {
      const facing = aim ? Math.atan2(aim[1].y - aim[0].y, aim[1].x - aim[0].x) : 0;
      for (const slot of slots ?? []) r.rect(slot, 1.2, 2.1, facing, .1, colors.slot);
      if (aim) {
        const [a, b] = aim, length = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
        r.polyline([a, b], .12, colors.slot);
        r.polyline([{ x: b.x - ux * .7 - uy * .45, y: b.y - uy * .7 + ux * .45 }, b, { x: b.x - ux * .7 + uy * .45, y: b.y - uy * .7 - ux * .45 }], .12, colors.slot);
      }
      if (blocked) {
        r.polyline([{ x: blocked.x - .7, y: blocked.y - .7 }, { x: blocked.x + .7, y: blocked.y + .7 }], .16, colors.blocked);
        r.polyline([{ x: blocked.x + .7, y: blocked.y - .7 }, { x: blocked.x - .7, y: blocked.y + .7 }], .16, colors.blocked);
      }
    }
    r.end(); t.end();
  }

  /** Screen-space labels: objective names, morale bars, routing/type marks, flank warnings, drag box. */
  drawLabels(ctx: CanvasRenderingContext2D, camera: THREE.Camera, frame: Frame, overlay: Overlay3D, tick: number, width: number, height: number,
    pixelsPerUnit: (x: number, y: number) => number) {
    ctx.clearRect(0, 0, width, height);
    if (overlay.clean) return;
    ctx.textAlign = "center";
    const owners = frame.objectives?.length === 3 ? frame.objectives : [frame.objective];
    if (frame.objectives?.length === 3 || frame.objectives === undefined) {
      this.objectiveCenters.forEach((c, i) => {
        const p = projectToScreen(camera, c.x, this.heightAt(c.x, c.y - this.objectiveRadius) + .2, c.y - this.objectiveRadius - .6, width, height);
        if (p.depth > 1) return;
        const owner = owners[i] ?? null;
        ctx.font = "600 13px 'Cormorant Garamond', serif";
        ctx.lineWidth = 3; ctx.strokeStyle = "#1b201bcc";
        ctx.fillStyle = owner === "blue" ? "#b8deef" : owner === "red" ? "#ffc0a7" : "#f4e3ae";
        const text = this.objectiveCenters.length === 3 ? `POINT ${i + 1}` : "CENTRAL OBJECTIVE";
        ctx.strokeText(text, p.x, p.y); ctx.fillText(text, p.x, p.y);
      });
    }
    for (const unit of frame.units) {
      if (!unit.alive) continue;
      const ground = this.heightAt(unit.x, unit.y);
      const p = projectToScreen(camera, unit.x, ground + 1.05, unit.y, width, height);
      if (p.depth > 1 || p.x < -40 || p.x > width + 40 || p.y < -40 || p.y > height + 40) continue;
      const scale = pixelsPerUnit(unit.x, unit.y);
      const color = unit.side === "blue" ? "#a1d1ec" : "#f1a08a";
      const barWidth = Math.max(18, Math.min(46, scale * 2.2)), barHeight = 3.5;
      const marker = unitMarker(frame.units.length, scale, !!unit.routing);
      ctx.globalAlpha = unit.routing ? .7 : 1;
      if (marker === "plate") {
        // A short staff from the formation up to a small banner plate above the morale bar.
        const foot = projectToScreen(camera, unit.x, ground + .45, unit.y, width, height);
        const plateW = 17, plateH = 12, plateY = p.y - 5 - plateH;
        ctx.strokeStyle = "#1b1d18c8"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(foot.x, Math.max(foot.y, p.y)); ctx.lineTo(p.x, plateY); ctx.stroke();
        ctx.fillStyle = "#171b17e0";
        ctx.fillRect(p.x - plateW / 2 - 1, plateY - 1, plateW + 2, plateH + 2);
        ctx.fillStyle = unit.side === "blue" ? "#7fb6d8" : "#d9806a";
        ctx.fillRect(p.x - plateW / 2, plateY, plateW, plateH);
        ctx.font = "600 10px 'Source Sans 3', sans-serif";
        ctx.fillStyle = "#14181a";
        ctx.fillText(unit.routing ? "↯" : catalog[unit.kind].art, p.x, plateY + plateH - 2.5);
      }
      ctx.fillStyle = "#171b17d0";
      ctx.fillRect(p.x - barWidth / 2 - 1, p.y - 1, barWidth + 2, barHeight + 2);
      const morale = unit.morale / (this.setup.map ? rulesV2 : catalog)[unit.kind].morale;
      ctx.fillStyle = unit.morale < 40 ? "#e9aa62" : color;
      ctx.fillRect(p.x - barWidth / 2, p.y, barWidth * Math.max(0, Math.min(1, morale)), barHeight);
      if (marker === "glyph") {
        ctx.font = "13px 'Source Sans 3', sans-serif";
        ctx.fillStyle = color;
        ctx.fillText(unit.routing ? "↯" : catalog[unit.kind].art, p.x, p.y - 4);
      }
      const tactical = unit as Partial<UnitV4>;
      if (tactical.lastEngagement && tactical.lastEngagement !== "front" && tick - (tactical.lastEngagementTick ?? -99) < 9) {
        ctx.font = "600 11px 'Source Sans 3', sans-serif";
        ctx.fillStyle = tactical.lastEngagement === "rear" ? "#ff9d80" : "#f5d28e";
        ctx.fillText(tactical.lastEngagement.toUpperCase(), p.x, p.y - (marker === "plate" ? 22 : 16));
      }
      ctx.globalAlpha = 1;
    }
    if (overlay.screenBox) {
      const [a, b] = overlay.screenBox;
      ctx.fillStyle = "#aad5f32e"; ctx.strokeStyle = "#f5e5b7"; ctx.lineWidth = 1.5;
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    }
  }

  dispose() {
    this.ribbons.dispose(); this.tints.dispose();
    for (const mesh of [this.deploy, ...this.objectiveDiscs]) {
      mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose();
    }
  }
}
