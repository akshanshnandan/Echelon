// Field-interior dressing for the baked 3D ground texture (M-A3): mown/grazed swathes, bare
// soil patches and broad tonal drifts that break up the open meadow. Pure planning in field
// units, painted by ground.ts. Visual only: nothing here changes the authoritative terrain,
// movement, height or picking; it is texture colour, and the same plan seed always gives the
// same field.
import { ground, type TerrainPlan } from "./plan";

/** A block of parallel mown or grazed bands; `bands` alternate light/dark across the block. */
export type Swathe = { x: number; y: number; w: number; h: number; vertical: boolean; band: number };
/** A bare soil patch: overlapping blobs around a centre, with a darker trodden core. */
export type SoilPatch = { x: number; y: number; r: number; blobs: { x: number; y: number; r: number }[] };
/** A broad soft tonal drift (dry or lush) across part of the field. */
export type Drift = { x: number; y: number; r: number; squash: number; dry: boolean };

/** A large meadow hue zone: sun-dried yellow-green, cool deep green or warm russet sward. */
export type Meadow = { x: number; y: number; r: number; squash: number; tone: MeadowTone };
export type MeadowTone = "dry" | "cool" | "russet";
/** Wash colour per meadow tone. Alphas stay low (<= .22) so units and orders remain readable. */
export const meadowZoneColour: Record<MeadowTone, string> = {
  dry: "rgba(184,170,88,.2)", cool: "rgba(38,72,46,.18)", russet: "rgba(150,118,70,.14)" };
const meadowTones: MeadowTone[] = ["dry", "cool", "dry", "cool", "russet"];

/** Distance kept from the field boundary so the edge stays the plain shared grass colour. */
export const dressingMargin = 3;

/**
 * A cultivated parcel: a large, slightly skewed rectangle of stubble, ploughland, fallow or clover
 * with row striping. Cosmetic like the rest of the dressing: the rules see open ground here, so a
 * parcel never slows, shelters or blocks anyone; it only gives the open interior visible structure
 * (colour blocks and row direction) at angled range, echoing the patchwork in the landscape ring.
 */
export type Parcel = { x: number; y: number; w: number; h: number; angle: number; crop: ParcelCrop; vertical: boolean; row: number };
export type ParcelCrop = "stubble" | "plough" | "fallow" | "clover";
/** Fill and row colours per crop. Fills stay <= .4 alpha so units and order markers stay readable. */
export const parcelColour: Record<ParcelCrop, { fill: string; row: string }> = {
  stubble: { fill: "rgba(204,176,100,.4)", row: "rgba(146,118,62,.22)" },
  plough: { fill: "rgba(126,96,62,.4)", row: "rgba(72,54,34,.3)" },
  fallow: { fill: "rgba(150,140,78,.34)", row: "rgba(98,100,56,.18)" },
  clover: { fill: "rgba(52,96,48,.32)", row: "rgba(30,62,30,.16)" } };
const parcelCrops: ParcelCrop[] = ["stubble", "plough", "clover", "fallow"];

/** Corners of a parcel in field units (rotated about its centre). */
export function parcelCorners(p: Pick<Parcel, "x" | "y" | "w" | "h" | "angle">) {
  const c = Math.cos(p.angle), s = Math.sin(p.angle), hw = p.w / 2, hh = p.h / 2;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([u, v]) => ({ x: p.x + u * c - v * s, y: p.y + u * s + v * c }));
}
/** A point in a parcel's own frame (u across w, v across h, both in 0..1) mapped to field units. */
export function parcelPoint(p: Pick<Parcel, "x" | "y" | "w" | "h" | "angle">, u: number, v: number) {
  const c = Math.cos(p.angle), s = Math.sin(p.angle), du = (u - .5) * p.w, dv = (v - .5) * p.h;
  return { x: p.x + du * c - dv * s, y: p.y + du * s + dv * c };
}
/** The 3x3 probe grid used to keep parcels on open ground. */
export const parcelProbes = [.12, .5, .88].flatMap(u => [.12, .5, .88].map(v => [u, v] as const));
/** Coarse cells for parcels: at most one parcel per cell, so they never crowd together. */
/** Slides (in cell fractions) tried at each size before shrinking further, e.g. off a road. */
const parcelNudges = [[0, 0], [.28, 0], [-.28, 0], [0, .28], [0, -.28]] as const;
export const parcelGrid = (width: number, height: number) =>
  ({ cols: Math.max(3, Math.round(width / 36)), rows: Math.max(2, Math.round(height / 30)) });

export type FieldDressing = { meadows: Meadow[]; swathes: Swathe[]; soil: SoilPatch[]; drifts: Drift[]; parcels: Parcel[] };

const isOpen = (plan: TerrainPlan, x: number, y: number) => ground(plan, { x, y }) === "open";

/** Plans the dressing for a field from a seeded random source (call once per texture bake). */
export function planFieldDressing(plan: TerrainPlan, random: () => number): FieldDressing {
  const { width, height } = plan;
  const m = dressingMargin, area = width * height;
  const swathes: Swathe[] = [];
  const count = Math.max(2, Math.round(area / 2600));
  for (let i = 0; i < count * 4 && swathes.length < count; i++) {
    const w = Math.min(width - 2 * m, 20 + random() * 30), h = Math.min(height - 2 * m, 14 + random() * 24);
    if (w < 8 || h < 8) break;
    const x = m + random() * (width - 2 * m - w), y = m + random() * (height - 2 * m - h);
    const vertical = random() < .5, band = 2.2 + random() * 1.6;
    // Mown ground is open meadow: keep blocks whose centre and corners are mostly open.
    const probes = [[x + w / 2, y + h / 2], [x + w * .2, y + h * .2], [x + w * .8, y + h * .2], [x + w * .2, y + h * .8], [x + w * .8, y + h * .8]];
    if (probes.filter(([px, py]) => isOpen(plan, px, py)).length < 4) continue;
    swathes.push({ x, y, w, h, vertical, band });
  }
  const soil: SoilPatch[] = [];
  const soilCount = Math.round(area / 650);
  for (let i = 0; i < soilCount * 3 && soil.length < soilCount; i++) {
    const r = 1.1 + random() * 2.6;
    const x = m + r + random() * (width - 2 * (m + r)), y = m + r + random() * (height - 2 * (m + r));
    if (!isOpen(plan, x, y)) continue;
    const blobs = Array.from({ length: 4 + Math.floor(random() * 5) }, () => ({
      x: x + (random() - .5) * r * 1.5, y: y + (random() - .5) * r, r: r * (.3 + random() * .4) }));
    soil.push({ x, y, r, blobs });
  }
  const drifts: Drift[] = [];
  const driftCount = Math.max(6, Math.round(area / 1400));
  for (let i = 0; i < driftCount; i++) {
    const x = random() * width, y = random() * height;
    drifts.push({ x, y, r: 14 + random() * 22, squash: .5 + random() * .7, dry: i % 2 === 0 });
  }
  // Meadow zones are drawn last from the random stream so the earlier dressing of a seed is
  // unchanged; they are spread over a coarse grid so hues alternate across the field.
  const meadows: Meadow[] = [];
  const cols = Math.max(2, Math.round(width / 45)), rows = Math.max(2, Math.round(height / 45));
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = (c + .2 + random() * .6) * width / cols, y = (r + .2 + random() * .6) * height / rows;
    meadows.push({ x, y, r: 22 + random() * 18, squash: .55 + random() * .5, tone: meadowTones[(c * 3 + r * 2 + Math.floor(random() * 2)) % meadowTones.length] });
  }
  // Cultivated parcels come after the meadow zones in the random stream (so every earlier layer of
  // a seed is unchanged): at most one per coarse cell, on open ground, not overlapping each other.
  // ground.ts paints them over the mown swathes.
  const parcels: Parcel[] = [];
  const { cols: pc, rows: pr } = parcelGrid(width, height);
  const overlaps = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }) =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const boxOf = (pts: { x: number; y: number }[]) => ({ x0: Math.min(...pts.map(p => p.x)), y0: Math.min(...pts.map(p => p.y)),
    x1: Math.max(...pts.map(p => p.x)), y1: Math.max(...pts.map(p => p.y)) });
  for (let c = 0; c < pc; c++) for (let r = 0; r < pr; r++) {
    const cw = width / pc, ch = height / pr;
    const w = cw * (.6 + random() * .28), h = ch * (.55 + random() * .3), angle = (random() - .5) * .5;
    const x = (c + .5) * cw + (random() - .5) * cw * .25, y = (r + .5) * ch + (random() - .5) * ch * .25;
    const crop = parcelCrops[(c + r * 3 + Math.floor(random() * 4)) % parcelCrops.length];
    const vertical = random() < .5, row = .8 + random() * .5;
    if (random() < .1) continue;
    // Shrink a parcel, or slide it within its cell, when it strays onto woods, marsh, road or the
    // margin (no extra random draws, so each cell always uses nine values and the stream stays aligned).
    placing: for (const k of [1, .8, .64, .5, .4]) for (const [ox, oy] of parcelNudges) {
      const parcel = { x: x + ox * cw, y: y + oy * ch, w: w * k, h: h * k, angle, crop, vertical, row };
      const corners = parcelCorners(parcel);
      if (parcel.w < 9 || parcel.h < 7) break;
      if (corners.some(p => p.x < m || p.y < m || p.x > width - m || p.y > height - m)) continue;
      if (parcelProbes.some(([u, v]) => { const q = parcelPoint(parcel, u, v); return !isOpen(plan, q.x, q.y); })) continue;
      const box = boxOf(corners);
      if (parcels.some(o => overlaps(boxOf(parcelCorners(o)), box))) continue;
      parcels.push(parcel);
      break placing;
    }
  }
  return { meadows, swathes, soil, drifts, parcels };
}

/** Alpha of one band of a swathe: light bands brighten, dark bands shade, both fade at the block sides. */
export function bandAlpha(index: number, count: number) {
  const across = (index + .5) / Math.max(1, count);
  const side = Math.sqrt(Math.sin(Math.PI * across));
  return (index % 2 === 0 ? .13 : .11) * side;
}
