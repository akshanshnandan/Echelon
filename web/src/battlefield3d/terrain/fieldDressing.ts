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

export type FieldDressing = { meadows: Meadow[]; swathes: Swathe[]; soil: SoilPatch[]; drifts: Drift[] };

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
  return { meadows, swathes, soil, drifts };
}

/** Alpha of one band of a swathe: light bands brighten, dark bands shade, both fade at the block sides. */
export function bandAlpha(index: number, count: number) {
  const across = (index + .5) / Math.max(1, count);
  const side = Math.sqrt(Math.sin(Math.PI * across));
  return (index % 2 === 0 ? .13 : .11) * side;
}
