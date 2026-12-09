import { artillery, catalog, mounted, type Size } from "./catalog";
import { centerOf, clamp, dimensions, type Event, type Frame, type Point, type Unit } from "./field";
import { patches, type MapId, type Patch } from "./terrain";
import { roadBand } from "./terrain-art";
import type { GeneratedBattlefield } from "./battlefield-generator";
import { factions } from "./factions";
import type { UnitV5 } from "./rules-v5";
import { rulesV2 } from "./rules-v2";
import type { UnitV4 } from "./rules-v4";
import { noise, type Fallen } from "./effects";
import type { SoldierPose } from "./soldier-model";
import { direction, figureCap, figureCount, formationSlots, paletteFor, soldierTile, type FigureLayout } from "./soldiers";

export type Camera = Point & { zoom: number };
export function zoomCamera(camera: Camera, multiplier: number, anchor: Point, center: Point): Camera {
  const zoom = clamp(camera.zoom * multiplier, 0.8, 3.6);
  const ratio = camera.zoom / zoom;
  return { x: (anchor.x + camera.x - center.x) * ratio - anchor.x + center.x,
    y: (anchor.y + camera.y - center.y) * ratio - anchor.y + center.y, zoom };
}

export function closest<T extends Point>(units: readonly T[], point: Point, radius: number): T | undefined {
  let best: T | undefined;
  let limit = radius * radius;
  for (const unit of units) {
    const squared = (unit.x - point.x) ** 2 + (unit.y - point.y) ** 2;
    if (squared < limit) { best = unit; limit = squared; }
  }
  return best;
}
export function mapView(canvas: HTMLCanvasElement, size: Size, camera: Camera) {
  const { width, height } = dimensions(size);
  const bounds = canvas.getBoundingClientRect();
  const scale = Math.min(bounds.width / width, bounds.height / height) * camera.zoom;
  const left = (bounds.width - width * scale) / 2 + camera.x * scale;
  const top = (bounds.height - height * scale) / 2 + camera.y * scale;
  return { scale, left, top, bounds,
    point: (x: number, y: number) => ({ x: (x - bounds.left - left) / scale, y: (y - bounds.top - top) / scale }) };
}

const maps = new Map<string, HTMLCanvasElement>();
let surroundTile: HTMLCanvasElement | undefined;
/** A seamless tile of muted open country, drawn (darkened) beyond the edges of the battlefield. */
function surround() {
  if (surroundTile) return surroundTile;
  const tile = document.createElement("canvas");
  const pixels = 384, world = 48, unit = pixels / world;
  tile.width = tile.height = pixels;
  const context = tile.getContext("2d")!;
  let seed = 9127;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  context.fillStyle = "#4e5541";
  context.fillRect(0, 0, pixels, pixels);
  for (let i = 0; i < 46; i++) {
    const x = random() * pixels, y = random() * pixels, radius = (4 + random() * 14) * unit;
    const colour = random() > .5 ? "#c5a97526" : "#1a26203d";
    // Draw each wash at the wrapped offsets too, so the tile repeats without seams.
    for (const dx of [-pixels, 0, pixels]) for (const dy of [-pixels, 0, pixels]) {
      const wash = context.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, radius);
      wash.addColorStop(0, colour);
      wash.addColorStop(1, "#22222200");
      context.fillStyle = wash;
      context.fillRect(x + dx - radius, y + dy - radius, radius * 2, radius * 2);
    }
  }
  for (let i = 0; i < 2600; i++) {
    context.fillStyle = random() > .5 ? "#e6d5a51c" : "#20281c2e";
    context.fillRect(random() * pixels, random() * pixels, (.06 + random() * .45) * unit, .09 * unit);
  }
  surroundTile = tile;
  return tile;
}
function paintRoad(context: CanvasRenderingContext2D, patch: Patch, random: () => number) {
  const wobble = Array.from({ length: 1 }, () => random() * Math.PI * 2);
  const { left, right, centre, vertical } = roadBand(patch, wobble);
  const breadth = vertical ? patch.rx : patch.ry;
  const trace = (points: Point[]) => points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
  context.beginPath();
  trace(left);
  trace([...right].reverse());
  context.closePath();
  context.fillStyle = "#b09a72";
  context.shadowColor = "#3a35255e";
  context.shadowBlur = .9;
  context.fill();
  context.shadowBlur = 0;
  // Packed earth, then two wheel ruts along the centre line.
  for (let i = 0; i < 160; i++) {
    const point = centre[Math.floor(random() * centre.length)];
    const across = (random() * 2 - 1) * breadth * .38;
    context.fillStyle = i % 3 ? "#d0bb8d40" : "#6e5f4338";
    context.fillRect(point.x + (vertical ? across : 0), point.y + (vertical ? 0 : across), vertical ? .08 : .3 + random() * .7, vertical ? .3 + random() * .7 : .08);
  }
  context.lineCap = "round";
  context.lineWidth = Math.max(.08, breadth * .05);
  context.strokeStyle = "#7a684a70";
  for (const side of [-1, 1]) {
    context.beginPath();
    trace(centre.slice(4, -4).map(point => vertical ? { x: point.x + side * breadth * .17, y: point.y } : { x: point.x, y: point.y + side * breadth * .17 }));
    context.stroke();
  }
}
function terrain(size: Size, map?: MapId, generated?: GeneratedBattlefield) {
  const key = `${size}:${map ?? "legacy"}:${generated?.archetype ?? ""}:${generated?.seed ?? ""}`;
  const cached = maps.get(key);
  if (cached) return cached;
  const { width, height } = dimensions(size);
  const canvas = document.createElement("canvas");
  const density = 13;
  canvas.width = width * density;
  canvas.height = height * density;
  const context = canvas.getContext("2d")!;
  context.scale(density, density);
  let seed = 342;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  context.fillStyle = "#5c634d";
  context.fillRect(0, 0, width, height);
  for (let i = 0; i < 260; i++) {
    const x = random() * width, y = random() * height, radius = 3 + random() * 18;
    const wash = context.createRadialGradient(x, y, 0, x, y, radius);
    wash.addColorStop(0, random() > 0.5 ? "#c5a97530" : "#202f2647");
    wash.addColorStop(1, "#22222200");
    context.fillStyle = wash;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  const road = (vertical: boolean) => {
    context.beginPath();
    if (vertical) {
      context.moveTo(width * 0.41, 0);
      context.bezierCurveTo(width * 0.57, height * 0.27, width * 0.46, height * 0.62, width * 0.61, height);
    } else {
      context.moveTo(0, height * 0.66);
      context.bezierCurveTo(width * 0.29, height * 0.76, width * 0.6, height * 0.28, width, height * 0.34);
    }
    context.lineWidth = 3;
    context.strokeStyle = "#837652";
    context.stroke();
    context.lineWidth = 1.8;
    context.strokeStyle = "#ad946666";
    context.stroke();
  };
  if (!map) { road(true); road(false); }
  for (let i = 0; i < 11000; i++) {
    context.fillStyle = random() > 0.5 ? "#e6d5a521" : "#20281c33";
    context.fillRect(random() * width, random() * height, 0.06 + random() * 0.45, 0.09);
  }
  if (map) for (const patch of [...patches(size, map, generated)].reverse()) {
    context.save();
    context.beginPath();
    context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    context.clip();
    // Everything is clipped to the authoritative ellipse, so no woodland, marsh or road effect
    // is ever implied outside the gameplay patch. The ground tint fades out towards the edge so
    // the patch reads as natural ground rather than a painted oval.
    const tint = { road: "#a49370", marsh: "#5a6861", woods: "#4d5c46" }[patch.kind];
    context.save();
    context.translate(patch.x, patch.y);
    context.scale(patch.rx, patch.ry);
    const fade = context.createRadialGradient(0, 0, .2, 0, 0, 1);
    fade.addColorStop(0, tint + (patch.kind === "road" ? "55" : "f0"));
    fade.addColorStop(.78, tint + (patch.kind === "road" ? "30" : "b0"));
    fade.addColorStop(1, tint + "00");
    context.fillStyle = fade;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
    if (patch.kind === "road") {
      paintRoad(context, patch, random);
      context.restore();
      context.beginPath();
      context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
      context.lineWidth = .1;
      context.setLineDash([.5, .9]);
      context.strokeStyle = "#d1b98530";
      context.stroke();
      context.setLineDash([]);
      continue;
    }
    const points = Array.from({ length: 48 }, (_, index) => {
      const theta = index * Math.PI * 2 / 48;
      const radius = .72 + random() * .25;
      return { x: patch.x + Math.cos(theta) * patch.rx * radius,
        y: patch.y + Math.sin(theta) * patch.ry * radius };
    });
    context.beginPath();
    context.moveTo((points[47].x + points[0].x) / 2, (points[47].y + points[0].y) / 2);
    for (let index = 0; index < points.length; index++) {
      const next = points[(index + 1) % points.length];
      context.quadraticCurveTo(points[index].x, points[index].y, (points[index].x + next.x) / 2, (points[index].y + next.y) / 2);
    }
    context.closePath();
    context.fillStyle = { marsh: "#405a55", woods: "#304936" }[patch.kind];
    context.shadowColor = "#1b281e77";
    context.shadowBlur = patch.kind === "woods" ? 1.2 : .5;
    context.fill();
    context.shadowBlur = 0;
    if (patch.kind === "woods") {
      for (let i = 0; i < 110; i++) {
        const theta = random() * Math.PI * 2, radius = Math.sqrt(random()) * .93;
        const x = patch.x + Math.cos(theta) * patch.rx * radius;
        const y = patch.y + Math.sin(theta) * patch.ry * radius;
        const crown = .32 + random() * .68;
        context.fillStyle = "#182e2699";
        context.beginPath(); context.ellipse(x + .2, y + .25, crown * 1.2, crown * .72, 0, 0, Math.PI * 2); context.fill();
        context.fillStyle = ["#3f5d3d", "#526c44", "#66764a", "#283f31"][i % 4];
        context.beginPath(); context.ellipse(x, y, crown, crown * (.7 + random() * .35), random() * .6, 0, Math.PI * 2); context.fill();
        context.fillStyle = "#9aab6870";
        context.fillRect(x - crown * .28, y - crown * .4, crown * .35, .09);
      }
    } else {
      for (let i = 0; i < 90; i++) {
        const x = patch.x + (random() * 2 - 1) * patch.rx;
        const y = patch.y + (random() * 2 - 1) * patch.ry;
        context.fillStyle = i % 3 ? "#a8b79b66" : "#243e3d99";
        context.fillRect(x, y, .25 + random() * .8, .06 + random() * .09);
      }
    }
    context.restore();
    context.beginPath();
    context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    context.lineWidth = .1;
    context.setLineDash([.5, .7]);
    context.strokeStyle = "#c3c79c55";
    context.stroke();
    context.setLineDash([]);
  }
  if (!map) for (const [x, y] of [[0.14, 0.14], [0.84, 0.81], [0.15, 0.9], [0.83, 0.12]]) {
    for (let i = 0; i < 44; i++) {
      const dx = (random() - 0.5) * 14, dy = (random() - 0.5) * 9;
      const r = random() * 0.75 + 0.3;
      context.beginPath();
      context.ellipse(x * width + dx, y * height + dy, r, r * 0.75, 0, 0, Math.PI * 2);
      context.fillStyle = ["#424f36", "#4c5a3a", "#3d4934"][i % 3];
      context.shadowColor = "#232a24";
      context.shadowBlur = 5;
      context.fill();
    }
  }
  context.shadowBlur = 0;
  maps.set(key, canvas);
  return canvas;
}
/** The same cached terrain painting the battle uses, for read-only previews. */
export const terrainImage = (size: Size, map?: MapId, generated?: GeneratedBattlefield) => terrain(size, map, generated);

export type Overlay = {
  selected: number[];
  liveOrders?: readonly Unit[];
  slots?: Point[];
  blocked?: Point;
  box?: [Point, Point];
  aim?: [Point, Point];
  fallen?: readonly Fallen[];
  reduced?: boolean;
  clean?: boolean;
  range?: { id: number; minimum: number; maximum: number; blocked: boolean };
  chargeTargets?: { id: number; ready: boolean }[];
};
export function paint(canvas: HTMLCanvasElement, size: Size, camera: Camera, frame: Frame, tick: number,
  events: readonly Event[], { selected, liveOrders, slots, blocked, box, aim, fallen = [], reduced, clean, range, chargeTargets }: Overlay, map?: MapId,
  generated?: GeneratedBattlefield) {
  const view = mapView(canvas, size, camera);
  const { scale, left, top, bounds } = view;
  if (!scale) return;
  const ratio = Math.min(2, devicePixelRatio);
  const pixelWidth = Math.round(bounds.width * ratio), pixelHeight = Math.round(bounds.height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = "#1c211c";
  ctx.fillRect(0, 0, bounds.width, bounds.height);
  ctx.translate(left, top);
  ctx.scale(scale, scale);
  const { width, height } = dimensions(size);
  // Beyond the battlefield: the same country continues, darkened, so wide screens and tall
  // phones show land instead of empty bands. The framed edge marks where units can go.
  const pattern = ctx.createPattern(surround(), "repeat");
  if (pattern) {
    pattern.setTransform(new DOMMatrix().scale(48 / 384));
    const x0 = -left / scale, y0 = -top / scale, w = bounds.width / scale, h = bounds.height / scale;
    ctx.fillStyle = pattern;
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = "#0d100c94";
    ctx.fillRect(x0, y0, w, h);
    ctx.save();
    ctx.shadowColor = "#000000c0";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#1c211c";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  ctx.drawImage(terrain(size, map, generated), 0, 0, width, height);
  ctx.strokeStyle = "#1a160f";
  ctx.lineWidth = Math.max(.25, 3 / scale);
  ctx.strokeRect(0, 0, width, height);
  ctx.strokeStyle = "#9b8153b0";
  ctx.lineWidth = Math.max(.08, 1 / scale);
  ctx.strokeRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  const inspected = !clean && range && frame.units.find(unit => unit.id === range.id);
  if (inspected && range) {
    ctx.save();
    ctx.lineWidth = Math.max(.08, 1.4 / scale);
    ctx.strokeStyle = inspected.side === "red" ? "#ffb1a0" : "#fae2a7";
    if (range.blocked) ctx.setLineDash([.65, .5]);
    ctx.beginPath();
    ctx.arc(inspected.x, inspected.y, range.maximum, 0, 2 * Math.PI);
    ctx.stroke();
    if (range.minimum) {
      ctx.setLineDash([.4, .4]);
      ctx.beginPath();
      ctx.arc(inspected.x, inspected.y, range.minimum, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Figures are sized in world units: k converts slot spacing to world units, f sizes the figure.
  // Figures are a little smaller than their spacing so ranks and files stay distinct.
  const k = map ? .62 : .92, f = k * .82;
  const tilePixels = 4 * f * scale * ratio;
  for (const [index, mark] of fallen.entries()) {
    const tile = soldierTile({ kind: "line", palette: paletteFor(mark.side), gait: 0, fallen: true, fallProgress: 1, pose: index % 2 },
      direction(mark.angle), tilePixels);
    ctx.globalAlpha = .82;
    ctx.drawImage(tile, mark.x - 2 * f, mark.y - 2.8 * f, 4 * f, 4 * f);
  }
  ctx.globalAlpha = 1;
  for (const event of events) {
    if (!event.point) continue;
    const age = tick - event.tick;
    const smoke = event.type === "cannon" || event.type === "volley";
    const dust = event.type === "hoof" || event.type === "charge" || event.type === "route";
    if (!smoke && !dust) continue;
    const life = reduced ? 4 : event.type === "cannon" ? 36 : smoke ? 22 : 14;
    if (age < 0 || age >= life) continue;
    ctx.fillStyle = smoke ? "#e5dbc3" : "#b49c73";
    ctx.globalAlpha = (1 - age / life) ** 2 * (smoke ? .4 : .3);
    ctx.beginPath();
    for (let puff = 0; puff < (reduced ? 1 : smoke ? 5 : 3); puff++) {
      const x = event.point.x + age * (.09 + puff * .018) + (noise(event.id * 6 + puff) - .5) * 2.4;
      const y = event.point.y - age * .036 + (noise(event.id * 6 + puff + 53) - .5) * 1.8;
      const radius = (event.type === "cannon" ? .9 : .43) + age * (smoke ? .076 : .045);
      ctx.moveTo(x + radius, y);
      ctx.ellipse(x, y, radius, radius * .67, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.restore();
  if (frame.phase === "deploy" && !clean) {
    ctx.fillStyle = "#8acce42c";
    ctx.fillRect(2, 2, width / 4 - 2, height - 4);
    ctx.strokeStyle = "#b7e9ff";
    ctx.lineWidth = 0.18;
    ctx.setLineDash([1, 0.6]);
    ctx.strokeRect(2, 2, width / 4 - 2, height - 4);
    ctx.setLineDash([]);
  }
  const shade = frame.objective === "blue" ? "#b8deef" : frame.objective === "red" ? "#ffc0a7" : "#f4e3ae";
  const center = centerOf(size);
  // Objective names stay a readable on-screen size instead of growing huge when zoomed in.
  const objectiveSize = Math.min(1.5, 15 / scale);
  if (frame.objectives?.length === 3) {
    for (const [index, owner] of frame.objectives.entries()) {
      const y = center.y + height * (index - 1) * .22;
      ctx.fillStyle = owner === "blue" ? "#b8deef19" : owner === "red" ? "#ffc0a719" : "#f4e3ae13";
      ctx.beginPath(); ctx.arc(center.x, y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(center.x, y, 8, 0, Math.PI * 2);
      ctx.strokeStyle = owner === "blue" ? "#b8deef" : owner === "red" ? "#ffc0a7" : "#f4e3ae";
      ctx.lineWidth = .26; ctx.setLineDash([.65, .35]); ctx.stroke(); ctx.setLineDash([]);
      if (!clean) { ctx.font = `bold ${objectiveSize}px 'Cormorant Garamond', serif`; ctx.textAlign = "center"; ctx.fillStyle = ctx.strokeStyle;
        ctx.fillText(`POINT ${index + 1}`, center.x, y - 8.8); }
    }
  } else if (frame.objectives === undefined) {
  ctx.fillStyle = frame.objective === "blue" ? "#b8deef18" : frame.objective === "red" ? "#ffc0a718" : "#f4e3ae11";
  ctx.beginPath(); ctx.arc(center.x, center.y, 10, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.arc(center.x, center.y, 10, 0, Math.PI * 2);
  ctx.strokeStyle = shade;
  ctx.lineWidth = 0.25;
  ctx.setLineDash([0.35, 0.45]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `bold ${objectiveSize}px 'Cormorant Garamond', serif`;
  ctx.textAlign = "center";
  ctx.fillStyle = shade;
  if (!clean) {
    ctx.strokeStyle = "#1b201b";
    ctx.lineWidth = .26;
    ctx.strokeText("CENTRAL OBJECTIVE", center.x, center.y - 10.8);
    ctx.fillText("CENTRAL OBJECTIVE", center.x, center.y - 10.8);
  }
  }
  const line = (a: Point, b: Point) => {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  };
  // Event-driven poses: only what the simulation reported in the recent event window.
  const fired = new Map<number, number>(), melee = new Set<number>(), struck = new Map<number, number>();
  for (const event of events) {
    const age = tick - event.tick;
    if (age < 0 || event.unit === undefined && event.target === undefined) continue;
    if (age < 1.2 && event.unit !== undefined && (event.type === "volley" || event.type === "arrows" || event.type === "cannon"))
      fired.set(event.unit, Math.min(age, fired.get(event.unit) ?? age));
    if (age < 2 && (event.type === "clash" || event.type === "charge_hit" || event.type === "bayonet_hit")) {
      if (event.unit !== undefined) melee.add(event.unit);
      if (event.target !== undefined) melee.add(event.target);
    }
    if (age < 1 && event.target !== undefined && (event.killed ?? 0) + (event.wounded ?? 0) > 0) struck.set(event.target, event.id);
  }
  type Figure = { x: number; y: number; tile: HTMLCanvasElement; alpha: number; wide: boolean };
  const figures: Figure[] = [], flashes: Point[] = [], standards: { x: number; y: number; unit: Unit }[] = [];
  const labels: (() => void)[] = [];
  const cap = figureCap(size, camera.zoom, !!reduced);
  const collectFigures = (unit: Unit, layout: FigureLayout) => {
    const slots = formationSlots(unit.kind, layout, figureCount(unit.alive, catalog[unit.kind].people, cap));
    const c = Math.cos(unit.facing), s = Math.sin(unit.facing);
    const palette = paletteFor(unit.side);
    const moving = !reduced && !unit.routing && tick - unit.lastMove <= 1.5;
    const fireAge = fired.get(unit.id), fighting = !reduced && melee.has(unit.id), hitBy = struck.get(unit.id);
    const front = slots.reduce((most, slot) => Math.max(most, slot.x), -Infinity);
    const gun = artillery(unit.kind);
    let rear = slots[0];
    for (const [i, slot] of slots.entries()) {
      if (slot.x < rear.x || (slot.x === rear.x && Math.abs(slot.y) < Math.abs(rear.y))) rear = slot;
      let { x, y } = slot;
      if (unit.routing && !reduced) { x += Math.sin(i * 2.7 + tick * 1.8) * .45; y += Math.cos(i * 3.1 + tick * 1.5) * .45; }
      const wx = unit.x + (x * c - y * s) * k, wy = unit.y + (x * s + y * c) * k;
      const leading = slot.x >= front - .01;
      const pose: SoldierPose = { kind: gun && i ? "crew" : unit.kind, palette,
        gait: moving ? ((Math.floor(tick * 3) + i) % 2 ? 1 : -1) : 0,
        fire: fireAge !== undefined && leading && !gun,
        attack: fighting && leading && (Math.floor(tick * 4) + i) % 2 ? 1 : 0,
        hit: hitBy !== undefined && noise(hitBy * 31 + i) < .35 ? 1 : 0,
        recoil: gun && !i && fireAge !== undefined && fireAge < .8 ? .25 : 0 };
      figures.push({ x: wx, y: wy, alpha: unit.routing ? .65 : 1, wide: mounted(unit.kind) || (gun && !i),
        tile: soldierTile(pose, direction(unit.facing + slot.angle), tilePixels) });
      if (!reduced && fireAge !== undefined && fireAge < .45 && (pose.fire || pose.recoil))
        flashes.push({ x: wx + c * (gun ? 1.2 : .62) * f, y: wy + s * (gun ? 1.2 : .62) * f - (gun ? .35 : .55) * f });
    }
    if (!unit.routing && rear && !gun) standards.push({ x: unit.x + (rear.x * c - rear.y * s) * k, y: unit.y + (rear.x * s + rear.y * c) * k, unit });
  };
  const drawFigures = () => {
    figures.sort((a, b) => a.y - b.y);
    ctx.fillStyle = "#1c261d55";
    ctx.beginPath();
    for (const figure of figures) {
      const rx = (figure.wide ? .6 : .3) * f;
      ctx.moveTo(figure.x + .05 * f + rx, figure.y);
      ctx.ellipse(figure.x + .05 * f, figure.y, rx, .13 * f, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    for (const figure of figures) {
      ctx.globalAlpha = figure.alpha;
      ctx.drawImage(figure.tile, figure.x - 2 * f, figure.y - 2.8 * f, 4 * f, 4 * f);
    }
    ctx.globalAlpha = 1;
    if (flashes.length) {
      ctx.fillStyle = "#ffe9a8";
      ctx.beginPath();
      for (const flash of flashes) { ctx.moveTo(flash.x + .16 * f, flash.y); ctx.arc(flash.x, flash.y, .16 * f, 0, Math.PI * 2); }
      ctx.fill();
    }
    // Regimental standards in the army colour: the clearest ownership mark on the field.
    for (const { x, y, unit } of standards) {
      const top = y - 2.15 * f, flutter = reduced ? 0 : .12 * f * Math.sin(tick * .7 + unit.id);
      ctx.strokeStyle = "#4a3523";
      ctx.lineWidth = .07 * f;
      line({ x, y: y - .2 * f }, { x, y: top });
      ctx.fillStyle = unit.side === "blue" ? "#9fcbe6" : "#e98d74";
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.quadraticCurveTo(x + .4 * f, top - .08 * f + flutter, x + .8 * f, top + flutter);
      ctx.lineTo(x + .8 * f, top + .48 * f + flutter);
      ctx.quadraticCurveTo(x + .4 * f, top + .4 * f + flutter, x, top + .5 * f);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1b1712aa";
      ctx.lineWidth = .05 * f;
      ctx.stroke();
    }
  };
  for (const unit of frame.units) {
    if (!unit.alive) continue;
    const chargeMark = chargeTargets?.find(target => target.id === unit.id);
    if (chargeMark) {
      ctx.save();
      ctx.strokeStyle = chargeMark.ready ? "#f4d58d" : "#b8d8c7";
      ctx.lineWidth = .25;
      if (!chargeMark.ready) ctx.setLineDash([.55, .4]);
      ctx.beginPath(); ctx.arc(unit.x, unit.y, 3.4, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    const picked = selected.includes(unit.id);
    if (picked) {
      ctx.save();
      ctx.fillStyle = "#f7dfa329";
      ctx.strokeStyle = "#fff0bc";
      ctx.lineWidth = .19;
      ctx.beginPath(); ctx.ellipse(unit.x, unit.y, 2.7, 3.35, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = "#ffedb9de";
      ctx.lineWidth = 0.19;
      ctx.setLineDash([0.45, 0.35]);
      let origin: Point = unit;
      for (const [index, order] of (liveOrders?.[unit.id]?.orders ?? unit.orders).entries()) {
        const target = order.target === undefined ? order.point : frame.units[order.target] ?? order.point;
        line(origin, target);
        ctx.beginPath();
        ctx.arc(target.x, target.y, index ? 0.32 : 0.62, 0, Math.PI * 2);
        ctx.stroke();
        if (!index) { ctx.beginPath(); ctx.arc(target.x, target.y, .16, 0, Math.PI * 2); ctx.fillStyle = "#fff0bc"; ctx.fill(); }
        origin = target;
      }
      ctx.setLineDash([]);
    }
    ctx.save();
    ctx.translate(unit.x, unit.y);
    const color = unit.side === "blue" ? "#a1d1ec" : "#f1a08a";
    ctx.globalAlpha = unit.routing ? 0.65 : 1;
    ctx.save();
    ctx.rotate(unit.facing);
    if (map) ctx.scale(0.62, 0.62);
    const tactical = "formation" in unit ? unit as UnitV4 : null;
    const faction = "faction" in unit ? factions[(unit as UnitV5).faction] : null;
    const earthwork = faction && ((unit as UnitV5).entrenched || (unit as UnitV5).entrenchUntil > tick);
    const body = tactical?.formation === "column" ? { x: -1.55, y: -1.05, w: 3.1, h: 2.1 }
      : tactical?.formation === "square" ? { x: -1.15, y: -1.15, w: 2.3, h: 2.3 }
      : { x: -1.1, y: -1.65, w: 2.2, h: 3.3 };
    // A faint ground tint in the army colour keeps ownership readable when figures are tiny.
    ctx.fillStyle = unit.side === "blue" ? "#15364140" : "#542a2640";
    ctx.fillRect(body.x, body.y, body.w, body.h);
    ctx.strokeStyle = picked ? "#fff0bb" : faction?.color ?? color;
    ctx.globalAlpha *= picked ? 1 : .4;
    ctx.lineWidth = picked ? 0.23 : 0.1;
    ctx.strokeRect(body.x, body.y, body.w, body.h);
    ctx.globalAlpha = unit.routing ? 0.65 : 1;
    if (earthwork) {
      ctx.strokeStyle = (unit as UnitV5).entrenched ? "#d8b787" : "#a99c7b";
      ctx.lineWidth = .2;
      if (!(unit as UnitV5).entrenched) ctx.setLineDash([.3, .24]);
      ctx.strokeRect(body.x - .42, body.y - .42, body.w + .84, body.h + .84);
      ctx.setLineDash([]);
    }
    if (tactical?.pendingFormation) {
      ctx.setLineDash([0.32, 0.2]);
      ctx.strokeRect(body.x - 0.25, body.y - 0.25, body.w + 0.5, body.h + 0.5);
      ctx.setLineDash([]);
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(1.25, -0.4); ctx.lineTo(1.8, 0); ctx.lineTo(1.25, 0.4); ctx.fill();
    ctx.restore();
    ctx.restore();
    collectFigures(unit, tactical?.pendingFormation ?? tactical?.formation ?? "line");
    labels.push(() => {
    ctx.save();
    ctx.translate(unit.x, unit.y);
    ctx.globalAlpha = unit.routing ? 0.65 : 1;
    ctx.fillStyle = "#171b17";
    const bar = map ? 1.34 : 2.05;
    ctx.fillRect(-1.3, bar, 2.6, 0.18);
    ctx.fillStyle = unit.morale < 40 ? "#e9aa62" : color;
    ctx.fillRect(-1.3, bar, 2.6 * unit.morale / (map ? rulesV2 : catalog)[unit.kind].morale, 0.18);
    ctx.fillStyle = color;
    // Once figures are large enough to recognise, the type icon is only noise; routing always shows.
    if (unit.routing || tilePixels < 26) {
      ctx.font = `${Math.max(.98, 8 / scale)}px 'Source Sans 3', sans-serif`;
      ctx.fillText(unit.routing ? "↯" : catalog[unit.kind].art, 0, -1.7);
    }
    if (tactical) {
      ctx.font = `${Math.max(0.9, 7 / scale)}px 'Source Sans 3', sans-serif`;
      if (tactical.pendingFormation || tactical.formation !== "line")
        ctx.fillText(tactical.pendingFormation ? "↻" : tactical.formation === "square" ? "□" : "Ⅱ", 0, -2.55);
      if (tactical.lastEngagement && tactical.lastEngagement !== "front" && tick - tactical.lastEngagementTick < 9) {
        ctx.fillStyle = tactical.lastEngagement === "rear" ? "#ff9d80" : "#f5d28e";
        ctx.fillText(tactical.lastEngagement.toUpperCase(), 0, -3.5);
      }
    }
    ctx.restore();
    });
  }
  drawFigures();
  if (!clean) for (const label of labels) label();
  for (const event of events) {
    const age = tick - event.tick;
    if (age < 0 || age > 6 || !event.point || event.target === undefined || event.type === "clash") continue;
    const target = frame.units[event.target];
    ctx.globalAlpha = (1 - age / 6) * 0.8;
    ctx.strokeStyle = event.type === "arrows" ? "#fff4c1" : "#fed293";
    ctx.lineWidth = event.type === "cannon" ? 0.25 : 0.1;
    if (age < 1.25) {
      line(event.point, target);
      const travel = Math.min(1, age * 1.8);
      ctx.fillStyle = "#ffe4a4";
      ctx.beginPath();
      ctx.arc(event.point.x + (target.x - event.point.x) * travel,
        event.point.y + (target.y - event.point.y) * travel, event.type === "cannon" ? .38 : .15, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!reduced && age < 2 && event.type === "charge") {
      ctx.beginPath();
      ctx.arc(target.x, target.y, 0.55 + age * .5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = "#f5e5b7";
  ctx.lineWidth = 0.16;
  for (const slot of slots ?? []) {
    const scale = map ? 0.62 : 1;
    ctx.strokeRect(slot.x - scale, slot.y - 1.55 * scale, 2 * scale, 3.1 * scale);
  }
  if (aim) line(...aim);
  if (blocked) {
    ctx.strokeStyle = "#ff9985";
    line({ x: blocked.x - .7, y: blocked.y - .7 }, { x: blocked.x + .7, y: blocked.y + .7 });
    line({ x: blocked.x + .7, y: blocked.y - .7 }, { x: blocked.x - .7, y: blocked.y + .7 });
  }
  if (box) {
    const [a, b] = box;
    ctx.fillStyle = "#aad5f32e";
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }
}
