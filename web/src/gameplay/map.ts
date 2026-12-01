import { artillery, catalog, mounted, type Size } from "./catalog";
import { centerOf, dimensions, type Event, type Frame, type Point } from "./field";
import { maps as mapNames, patches, type MapId } from "./terrain";
import { rulesV2 } from "./rules-v2";

export type Camera = Point & { zoom: number };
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
function terrain(size: Size, map?: MapId) {
  const key = `${size}:${map ?? "legacy"}`;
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
  context.fillStyle = "#676b4d";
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
  if (map) for (const patch of [...patches(size, map)].reverse()) {
    context.save();
    context.beginPath();
    context.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    context.fillStyle = { road: "#a28d62", marsh: "#475e58", woods: "#3a5237" }[patch.kind];
    context.fill();
    context.clip();
    for (let i = 0; i < (patch.kind === "woods" ? 70 : 100); i++) {
      const x = patch.x + (random() * 2 - 1) * patch.rx;
      const y = patch.y + (random() * 2 - 1) * patch.ry;
      if (patch.kind === "woods") {
        context.beginPath();
        context.ellipse(x, y, 0.3 + random() * 0.65, 0.65, 0, 0, Math.PI * 2);
        context.fillStyle = random() > 0.5 ? "#526743" : "#263e2e";
        context.fill();
      } else {
        context.fillStyle = patch.kind === "road" ? "#dac29544" : "#9ab8a355";
        context.fillRect(x, y, 0.7, 0.08);
      }
    }
    context.restore();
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

export type Overlay = { selected: number[]; slots?: Point[]; box?: [Point, Point]; aim?: [Point, Point] };
export function paint(canvas: HTMLCanvasElement, size: Size, camera: Camera, frame: Frame, tick: number,
  events: readonly Event[], { selected, slots, box, aim }: Overlay, map?: MapId) {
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
  ctx.drawImage(terrain(size, map), 0, 0, width, height);
  if (frame.phase === "deploy") {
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
  ctx.beginPath();
  ctx.arc(center.x, center.y, 10, 0, Math.PI * 2);
  ctx.strokeStyle = shade;
  ctx.lineWidth = 0.14;
  ctx.setLineDash([0.35, 0.45]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = "1.1px Georgia";
  ctx.textAlign = "center";
  ctx.fillStyle = shade;
  ctx.fillText(map ? mapNames[map].toUpperCase() : "C R O S S R O A D S", center.x, center.y - 10.8);
  const line = (a: Point, b: Point) => {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  };
  for (const unit of frame.units) {
    if (!unit.alive) continue;
    const picked = selected.includes(unit.id);
    if (picked) {
      ctx.strokeStyle = "#f6dfad99";
      ctx.lineWidth = 0.13;
      ctx.setLineDash([0.45, 0.35]);
      let origin: Point = unit;
      for (const order of unit.orders) {
        const target = frame.units.find(other => other.id === order.target) ?? order.point;
        line(origin, target);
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
    ctx.fillStyle = "#20271fcc";
    ctx.fillRect(-1.1, -1.65, 2.2, 3.3);
    ctx.strokeStyle = picked ? "#fff0bb" : color;
    ctx.lineWidth = picked ? 0.23 : 0.12;
    ctx.strokeRect(-1.1, -1.65, 2.2, 3.3);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(1.15, -0.45); ctx.lineTo(1.75, 0); ctx.lineTo(1.15, 0.45); ctx.fill();
    const rows = artillery(unit.kind) ? 2 : 3;
    const columns = artillery(unit.kind) ? 2 : 5;
    const count = Math.ceil(rows * columns * unit.alive / catalog[unit.kind].people);
    for (let i = 0; i < count; i++) {
      const shift = unit.routing ? Math.sin(tick * 1.8 + i * 3) * 0.18 : 0;
      ctx.fillRect(-0.8 + Math.floor(i / columns) * 0.61 + shift, -1.28 + (i % columns) * 2.45 / (columns - 1),
        mounted(unit.kind) ? 0.43 : 0.24, artillery(unit.kind) ? 0.28 : 0.18);
    }
    ctx.restore();
    ctx.fillStyle = "#171b17";
    const bar = map ? 1.34 : 2.05;
    ctx.fillRect(-1.3, bar, 2.6, 0.23);
    ctx.fillStyle = unit.morale < 40 ? "#e9aa62" : color;
    ctx.fillRect(-1.3, bar, 2.6 * unit.morale / (map ? rulesV2 : catalog)[unit.kind].morale, 0.23);
    ctx.font = "0.96px system-ui";
    ctx.fillStyle = color;
    ctx.fillText(unit.routing ? "↯" : catalog[unit.kind].art, 0, -2.1);
    ctx.restore();
  }
  for (const event of events) {
    const age = tick - event.tick;
    if (age < 0 || age > 6 || !event.point || event.target === undefined || event.type === "clash") continue;
    const target = frame.units[event.target];
    ctx.globalAlpha = (1 - age / 6) * 0.8;
    ctx.strokeStyle = event.type === "arrows" ? "#fff4c1" : "#fed293";
    ctx.lineWidth = event.type === "cannon" ? 0.25 : 0.1;
    if (age < 1.2) line(event.point, target);
    if (event.type === "volley" || event.type === "cannon") {
      ctx.beginPath();
      ctx.arc(event.point.x + age * 0.22, event.point.y - age * 0.12, 0.45 + age * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = "#ded6bb";
      ctx.fill();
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
  if (box) {
    const [a, b] = box;
    ctx.fillStyle = "#aad5f32e";
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }
}
