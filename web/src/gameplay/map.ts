import { artillery, catalog, mounted, type Size } from "./catalog";
import { centerOf, clamp, dimensions, type Event, type Frame, type Point, type Unit } from "./field";
import { patches, type MapId } from "./terrain";
import type { GeneratedBattlefield } from "./battlefield-generator";
import { factions } from "./factions";
import type { UnitV5 } from "./rules-v5";
import { rulesV2 } from "./rules-v2";
import type { UnitV4 } from "./rules-v4";
import { noise, type Fallen } from "./effects";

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
  ctx.drawImage(terrain(size, map, generated), 0, 0, width, height);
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
  for (const mark of fallen) {
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.rotate(mark.angle);
    ctx.fillStyle = "#171b17a9";
    ctx.fillRect(-.39, -.16, .81, .35);
    ctx.fillStyle = mark.side === "blue" ? "#769ba4" : "#ac7563";
    ctx.fillRect(-.23, -.14, .42, .27);
    ctx.beginPath();
    ctx.arc(.28, 0, .1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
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
  if (frame.objectives?.length === 3) {
    for (const [index, owner] of frame.objectives.entries()) {
      const y = center.y + height * (index - 1) * .22;
      ctx.fillStyle = owner === "blue" ? "#b8deef19" : owner === "red" ? "#ffc0a719" : "#f4e3ae13";
      ctx.beginPath(); ctx.arc(center.x, y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(center.x, y, 8, 0, Math.PI * 2);
      ctx.strokeStyle = owner === "blue" ? "#b8deef" : owner === "red" ? "#ffc0a7" : "#f4e3ae";
      ctx.lineWidth = .26; ctx.setLineDash([.65, .35]); ctx.stroke(); ctx.setLineDash([]);
      if (!clean) { ctx.font = "bold 1.5px Georgia"; ctx.textAlign = "center"; ctx.fillStyle = ctx.strokeStyle;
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
  ctx.font = "bold 1.5px Georgia";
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
    ctx.fillStyle = unit.side === "blue" ? "#153641b9" : "#542a26b9";
    const body = tactical?.formation === "column" ? { x: -1.55, y: -1.05, w: 3.1, h: 2.1 }
      : tactical?.formation === "square" ? { x: -1.15, y: -1.15, w: 2.3, h: 2.3 }
      : { x: -1.1, y: -1.65, w: 2.2, h: 3.3 };
    ctx.fillRect(body.x, body.y, body.w, body.h);
    ctx.strokeStyle = picked ? "#fff0bb" : faction?.color ?? color;
    ctx.lineWidth = picked ? 0.23 : 0.12;
    ctx.strokeRect(body.x, body.y, body.w, body.h);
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
    ctx.moveTo(1.15, -0.45); ctx.lineTo(1.75, 0); ctx.lineTo(1.15, 0.45); ctx.fill();
    const gun = artillery(unit.kind), horse = mounted(unit.kind);
    const rows = gun ? 2 : horse ? 3 : 4;
    const columns = gun ? 2 : horse ? 4 : 6;
    const count = Math.max(1, Math.round(rows * columns * unit.alive / catalog[unit.kind].people));
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const shift = unit.routing && !reduced ? Math.sin(tick * 1.8 + i * 3) * 0.18 : 0;
      const x = -0.8 + Math.floor(i / columns) * 1.6 / (rows - 1) + shift;
      const y = -1.22 + (i % columns) * 2.42 / (columns - 1);
      if (gun) {
        ctx.rect(x, y - .16, .21, .45);
        ctx.rect(x + .21, y, .43, .13);
      } else if (horse) {
        ctx.moveTo(x, y - .12); ctx.lineTo(x + .57, y); ctx.lineTo(x, y + .17); ctx.closePath();
      } else {
        ctx.rect(x, y, unit.kind === "pike" ? .43 : .24, unit.kind === "archer" ? .13 : .2);
      }
    }
    ctx.fill();
    if (!reduced && !unit.routing) {
      const flutter = .17 * Math.sin(tick * .7 + unit.id);
      ctx.fillStyle = unit.side === "blue" ? "#c8e7e5" : "#e5a78a";
      ctx.beginPath();
      ctx.moveTo(-.71, -1.29); ctx.lineTo(-.71, -1.88);
      ctx.quadraticCurveTo(-.25, -2.09 + flutter, .18, -1.81 + flutter);
      ctx.lineTo(.18, -1.43 + flutter); ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (clean) { ctx.restore(); continue; }
    ctx.fillStyle = "#171b17";
    const bar = map ? 1.34 : 2.05;
    ctx.fillRect(-1.3, bar, 2.6, 0.23);
    ctx.fillStyle = unit.morale < 40 ? "#e9aa62" : color;
    ctx.fillRect(-1.3, bar, 2.6 * unit.morale / (map ? rulesV2 : catalog)[unit.kind].morale, 0.23);
    ctx.font = `${Math.max(.98, 8 / scale)}px system-ui`;
    ctx.fillStyle = color;
    ctx.fillText(unit.routing ? "↯" : catalog[unit.kind].art, 0, -1.7);
    if (tactical) {
      ctx.font = `${Math.max(0.9, 7 / scale)}px system-ui`;
      ctx.fillText(tactical.pendingFormation ? "↻" : tactical.formation === "square" ? "□" : tactical.formation === "column" ? "Ⅱ" : "═", 0, -2.55);
      if (tactical.lastEngagement && tactical.lastEngagement !== "front" && tick - tactical.lastEngagementTick < 9) {
        ctx.fillStyle = tactical.lastEngagement === "rear" ? "#ff9d80" : "#f5d28e";
        ctx.fillText(tactical.lastEngagement.toUpperCase(), 0, -3.5);
      }
    }
    ctx.restore();
  }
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
