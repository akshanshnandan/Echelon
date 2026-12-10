// Pure placement of small ground scenery (original code, no three.js): grass tussocks, wildflower
// clusters and field stones on open ground, and undergrowth (shrubs and brambles) in the woods.
//
// All of it is visual only. It never changes movement, cover or line of sight, which come from
// the authoritative patches (gameplay/terrain.ts). So the placement rules are strict and tested:
// - open-ground scenery stays on "open" ground inside the boundary, off the drawn cart track,
//   and low enough (< ~1/3 of a soldier's height) never to hide a figure;
// - undergrowth stays inside the woods ellipse with its whole footprint, so a wood never looks
//   bigger than the area that gives cover.
import { fbm, mulberry, valueNoise } from "./noise";
import { ground, insideShrunk, type TerrainPlan } from "./plan";
import { trackHalf, trackSamples } from "./meadow";

export type ScatterKind = "tussock" | "flowers" | "stone" | "shrub";
export type ScatterItem = { kind: ScatterKind; x: number; y: number; scale: number; rotation: number; tint: number; hue: number };

/** Tallest a piece of open-ground scenery may stand (a soldier figure is ~.42). */
export const openScatterMaxHeight = .14;
/** Base (unscaled) heights of each kind's geometry, used by the mesh builder and the tests. */
export const scatterHeight: Record<ScatterKind, number> = { tussock: .12, flowers: .1, stone: .1, shrub: .34 };
/** Scale ranges per kind. Open-ground kinds stay within openScatterMaxHeight. */
const scaleRange: Record<ScatterKind, [number, number]> = { tussock: [.7, 1.15], flowers: [.8, 1.3], stone: [.6, 1.35], shrub: [.7, 1.35] };
export const maxScale = (kind: ScatterKind) => scaleRange[kind][1];
/** Flower colours (index stored in `hue`): ox-eye white, buttercup yellow, cornflower blue, poppy red. */
export const flowerColours = ["#f1ede0", "#e8c843", "#6d7fc4", "#c8462f"];

type Line = { x: number; y: number }[];
const trackLines = (plan: TerrainPlan): Line[] => plan.roads.map(track => trackSamples(track).map(sample => sample.centre));

/** Distance from (x, y) to the nearest drawn cart-track centre line (approximate, sampled). */
export function trackDistance(plan: TerrainPlan, x: number, y: number, lines: Line[] = trackLines(plan)) {
  let best = Infinity;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length));
      best = Math.min(best, Math.hypot(x - a.x - dx * t, y - a.y - dy * t));
    }
  }
  return best;
}

/** Does a disc of radius r around (x, y) lie entirely on ground of the given kinds? */
function discOn(plan: TerrainPlan, x: number, y: number, r: number, ...kinds: string[]) {
  if (!kinds.includes(ground(plan, { x, y }))) return false;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    if (!kinds.includes(ground(plan, { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }))) return false;
  }
  return true;
}

/**
 * Tussocks, wildflowers and stones on open ground. Density follows broad noise so they gather
 * in patches (flower meadows, rough tussocky ground, a stony rise) instead of an even sprinkle.
 * `foliage` is the quality preset's foliage factor (0 = none).
 */
export function placeOpenScatter(plan: TerrainPlan, foliage: number): ScatterItem[] {
  const items: ScatterItem[] = [];
  if (plan.legacy || foliage <= 0) return items;
  const random = mulberry(plan.seed ^ 0x5ca77e);
  const { width: W, height: H } = plan;
  // About one candidate per 2.4 square units at full foliage.
  const spacing = 1.55 / Math.sqrt(foliage);
  const lines = trackLines(plan);
  for (let gy = .8; gy < H - .8; gy += spacing)
    for (let gx = .8; gx < W - .8; gx += spacing) {
      const x = gx + (random() - .5) * spacing, y = gy + (random() - .5) * spacing;
      if (x < .6 || y < .6 || x > W - .6 || y > H - .6) continue;
      const rough = fbm(x / 23, y / 23, plan.seed + 301, 2), meadow = fbm(x / 31, y / 31, plan.seed + 302, 2);
      const stony = valueNoise(x / 17, y / 17, plan.seed + 303);
      const pick = random();
      let kind: ScatterKind | undefined;
      if (stony > .45 && pick < .22) kind = "stone";
      else if (meadow > .18 && pick < .2 + meadow * .9) kind = "flowers";
      else if (pick < .18 + Math.max(0, rough) * 1.1) kind = "tussock";
      else if (pick > .985) kind = "stone";
      if (!kind) continue;
      const [lo, hi] = scaleRange[kind];
      const scale = lo + random() * (hi - lo);
      const reach = kind === "stone" ? .12 * scale : .1;
      // Open ground, or the trampled verges of a road patch (thinner, and clear of the cart track).
      if (!discOn(plan, x, y, reach + .1, "open", "road")) continue;
      // The drawn track can run a little past its road patch, so keep every item clear of it.
      const onRoad = ground(plan, { x, y }) === "road";
      if (onRoad && random() < .5) continue;
      if (lines.length && trackDistance(plan, x, y, lines) < trackHalf + .35 + reach + (onRoad && kind === "flowers" ? 1.5 : 0)) continue;
      items.push({ kind, x, y, scale, rotation: random() * Math.PI * 2, tint: .82 + random() * .36,
        hue: kind === "flowers" ? flowerPick(random(), meadow) : 0 });
    }
  return items;
}

/** Mostly white and yellow, with cornflower and poppy where the meadow noise is strongest. */
function flowerPick(r: number, meadow: number) {
  if (meadow > .4 && r < .3) return r < .15 ? 2 : 3;
  return r < .55 ? 0 : 1;
}

/**
 * Undergrowth in the woods: a dense ring of shrubs and brambles along the wood's edge (where a
 * real wood's margin is thickest) and scattered bushes under the canopy, so a wood reads as a
 * wood rather than separate trees standing on a dark patch.
 */
export function placeUndergrowth(plan: TerrainPlan, foliage: number): ScatterItem[] {
  const items: ScatterItem[] = [];
  if (plan.legacy || plan.orchard || foliage <= 0) return items;
  const random = mulberry(plan.seed ^ 0xb5a6b1);
  const spacing = .8 / Math.sqrt(foliage);
  plan.patches.forEach((patch, index) => {
    if (patch.kind !== "woods") return;
    for (let gy = patch.y - patch.ry; gy <= patch.y + patch.ry; gy += spacing)
      for (let gx = patch.x - patch.rx; gx <= patch.x + patch.rx; gx += spacing) {
        const x = gx + (random() - .5) * spacing, y = gy + (random() - .5) * spacing;
        const q = Math.sqrt(((x - patch.x) / patch.rx) ** 2 + ((y - patch.y) / patch.ry) ** 2);
        if (q > 1) continue;
        // Thick in the outer band, thin inside, and never in the wood's clearings' centres.
        const edge = q > .72 ? .78 : .2 + (valueNoise(x / 2.6, y / 2.6, plan.seed + index * 7) + 1) * .12;
        if (random() > edge) continue;
        const [lo, hi] = scaleRange.shrub;
        const scale = (lo + random() * (hi - lo)) * (q > .72 ? 1 : .85);
        const reach = .3 * scale;
        if (!insideShrunk(patch, x, y, reach) || !discOn(plan, x, y, reach, "woods")) continue;
        items.push({ kind: "shrub", x, y, scale, rotation: random() * Math.PI * 2, tint: .8 + random() * .4, hue: random() < .18 ? 1 : 0 });
      }
  });
  return items;
}
