// Procedural soldier model shared by the battle canvas (map.ts) and the experimental Arena
// renderer (web/experimental/battlefield/render.js). Each figure is a handful of coloured boxes
// in model units (an infantryman is about 1.3 units tall, +x is the facing direction), projected
// with a simple oblique camera. Presentation only: nothing here reads or changes simulation state.

export type SoldierPalette = { name: string; coat: string; cuff: string; trim: string; flag: string; device: string; hat: number };

export const soldierPalettes = {
  french: { name: "French", coat: "#31567b", cuff: "#b94e42", trim: "#e1d9bd", flag: "#326195", device: "diamond", hat: 1 },
  british: { name: "British", coat: "#a34539", cuff: "#d4b358", trim: "#eee2c3", flag: "#9f382e", device: "cross", hat: .78 },
  prussian: { name: "Prussian", coat: "#243956", cuff: "#ae4343", trim: "#cbcad0", flag: "#d6d4bd", device: "bars", hat: .94 },
} satisfies Record<string, SoldierPalette>;

export type SoldierPose = {
  kind: string;
  palette: SoldierPalette;
  /** Leg swing, -1..1. */
  gait: number;
  standard?: boolean;
  fire?: boolean;
  /** Melee thrust, 0..1. */
  attack?: number;
  /** Flinch from incoming fire, 0..1. */
  hit?: number;
  /** Gun recoil in model units. */
  recoil?: number;
  fallen?: boolean;
  fallProgress?: number;
  /** Which side a fallen figure lies on (1 flips it). */
  pose?: number;
};

export type SoldierPart = { x: number; y: number; z: number; w: number; d: number; h: number; color: string };
export type Face = { points: [number, number][]; shade: number; color: string };

export function soldierParts(actor: SoldierPose): SoldierPart[] {
  const { palette: p, kind, gait } = actor;
  const metal = "#383b38", skin = "#ce9a75", wood = "#745236";
  const shapes: SoldierPart[] = [];
  const add = (x: number, y: number, z: number, w: number, d: number, h: number, color: string) => shapes.push({ x, y, z, w, d, h, color });
  if (actor.fallen) {
    const fall = actor.fallProgress ?? 1, side = actor.pose === 1 ? -1 : 1;
    add(-.3 * fall, 0, .28 - .14 * fall, .32 + .44 * fall, .3, .52 - .34 * fall, p.coat);
    add(.13 + .5 * fall, side * .07, .97 - .78 * fall, .22, .23, .2, skin);
    add(.14 + .53 * fall, side * .07, 1.12 - .95 * fall, .24, .24, .16, metal);
    for (const y of [-.14, .14]) add(-.22 - .38 * fall, y, .25 - .12 * fall, .13 + .32 * fall, .12, .38 - .26 * fall, p.trim);
    add(.12, side * .31, .3 - .12 * fall, .7, .045, .045, wood);
    return shapes;
  }
  if (kind === "field" || kind === "siege") {
    const s = kind === "siege" ? 1.35 : 1;
    add(-.18 - (actor.recoil ?? 0), 0, .59, s * 1.55, .23, .22, metal);
    add(-.38, 0, .38, 1.22, .54, .2, wood);
    for (const y of [-.43, .43]) {
      add(0, y, .37, .7, .12, .7, wood);
      add(0, y, .37, .3, .15, .3, metal);
    }
    return shapes;
  }
  const mounted = kind === "light" || kind === "heavy";
  const lift = mounted ? .64 : 0;
  if (mounted) {
    const hide = kind === "heavy" ? "#39302c" : "#8d634b";
    add(0, 0, .58, 1.08, .42, .48, hide);
    add(.45, 0, .86, .37, .28, .45, hide);
    for (const x of [-.35, .37]) for (const y of [-.14, .14]) add(x + gait * .1 * Math.sign(x * y), y, .27, .11, .12, .54, hide);
  }
  const coat = kind === "rifle" ? "#455742" : p.coat;
  for (const y of [-.095, .095]) add(gait * y, y, .27 + lift, .14, .13, .54, p.trim);
  const attack = actor.attack ?? 0, hit = actor.hit ?? 0;
  const lean = attack * .12 - hit * .13;
  add(lean, 0, .66 + lift - hit * .06, .31, .35, .43, coat);
  add(.16, 0, .69 + lift, .035, .33, .08, p.trim);
  add(.05 + lean, 0, .98 + lift - hit * .1, .22, .23, .19, skin);
  add(.05 + lean, 0, 1.13 + lift - hit * .1, .25, .24, .16 * p.hat, metal);
  if (kind === "elite" || kind === "heavy") add(.04, 0, 1.26 + lift, .15, .09, .18, p.cuff);
  add(.1, .21, .72 + lift, .32, .12, .13, p.cuff);
  if (kind === "archer") add(.25, .22, .84, .12, .12, .7, wood);
  else if (kind !== "crew") add(actor.fire ? .42 : .27 + attack * .24, .22, (kind === "pike" ? 1.06 : .78) + lift,
    kind === "pike" ? 1.24 : .64 + attack * .26, .055, .055, kind === "pike" ? wood : metal);
  if (actor.standard) {
    add(0, -.31, 1.1 + lift, .045, .045, 2.2, wood);
    add(0, -.53, 1.91 + lift, .045, .43, .33, p.flag);
    add(.026, -.53, 1.91 + lift, .045, p.device === "bars" ? .33 : .18, .095, p.trim);
    if (p.device === "cross") add(.026, -.53, 1.91 + lift, .045, .085, .27, p.trim);
  }
  return shapes;
}

export function project(x: number, y: number, z: number, angle: number, pitch: number): [number, number] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [x * c - y * s, (x * s + y * c) * pitch - z * (1 - pitch * .4)];
}

export function boxFaces(part: SoldierPart, angle: number, pitch: number, scale: number, x: number, y: number): Face[] {
  const { w, d, h, color } = part;
  const points: [number, number][] = [];
  for (const z of [-h / 2, h / 2]) for (const b of [-d / 2, d / 2]) for (const a of [-w / 2, w / 2]) {
    const [u, v] = project(part.x + a, part.y + b, part.z + z, angle, pitch);
    points.push([x + u * scale, y + v * scale]);
  }
  const faces: [number[], number][] = [[[0, 1, 5, 4], .20], [[0, 2, 6, 4], .29], [[1, 3, 7, 5], .27], [[2, 3, 7, 6], .13], [[4, 5, 7, 6], 0]];
  return faces.map(([indices, shade]) => ({ points: indices.map(i => points[i]), shade, color }));
}

export function polygon(ctx: CanvasRenderingContext2D, points: [number, number][], color: string, shade = 0) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (shade) { ctx.fillStyle = `rgba(12,20,27,${shade})`; ctx.fill(); }
}

/** Paints one figure into a square tile. The figure's feet sit at (size/2, size*0.7). */
export function paintSoldier(ctx: CanvasRenderingContext2D, actor: SoldierPose, angle: number, pitch: number, size: number) {
  const unit = size / 4;
  const parts = soldierParts(actor).sort((a, b) => project(a.x, a.y, 0, angle, 1)[1] - project(b.x, b.y, 0, angle, 1)[1]);
  for (const part of parts) for (const face of boxFaces(part, angle, pitch, unit, size / 2, size * .7)) polygon(ctx, face.points, face.color, face.shade);
}
