// Pure placement of terrain scenery: trees, reeds, puddles, river water, boundary stakes and the
// landscape ring. No three.js here so the rules "trees only in woods, water only in marsh" can be
// tested directly. Every in-field feature is checked against the authoritative patch ellipses
// (gameplay/terrain.ts groundAt), including its full footprint, not just its centre.
import type { Point } from "../../gameplay/field";
import type { Patch } from "../../gameplay/terrain";
import type { Relief } from "./heightfield";
import { fieldDistance, inMeadow, meadowWidth } from "./meadow";
import { mulberry, valueNoise } from "./noise";
import { ground, insideShrunk, type TerrainPlan } from "./plan";

export type Species = "deciduous" | "conifer" | "poplar" | "fruit";
export type TreeInstance = {
  x: number; y: number;
  /** Total height and crown width multiplier. */
  height: number; widthScale: number;
  rotation: number; species: Species;
  tint: [number, number, number];
  inField: boolean;
};

const crownFactor: Record<Species, number> = { deciduous: .38, conifer: .27, poplar: .15, fruit: .42 };
export const crownRadius = (tree: Pick<TreeInstance, "species" | "height" | "widthScale">) =>
  crownFactor[tree.species] * tree.height * tree.widthScale;

function tint(random: () => number, autumn = .05): [number, number, number] {
  if (random() < autumn) return [1.25 + random() * .15, 1.02 + random() * .1, .55 + random() * .15];
  const shade = .82 + random() * .3;
  return [shade * (.9 + random() * .2), shade * (.95 + random() * .1), shade * (.85 + random() * .15)];
}

/** Does a disc of radius r around (x, y) lie entirely on `kind` ground? */
function footprintOn(plan: TerrainPlan, x: number, y: number, r: number, kind: Patch["kind"]) {
  if (ground(plan, { x, y }) !== kind) return false;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    if (ground(plan, { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }) !== kind) return false;
  }
  return true;
}

/** Trees inside woods patches (orchard rows on the Orchard Vale map). */
export function placeFieldTrees(plan: TerrainPlan, foliage: number): TreeInstance[] {
  const trees: TreeInstance[] = [];
  if (plan.legacy || foliage <= 0) return trees;
  const random = mulberry(plan.seed ^ 0x7ee5);
  plan.patches.forEach((patch, index) => {
    if (patch.kind !== "woods") return;
    if (plan.orchard) {
      // Regular orchard rows, slightly irregular in age.
      const dx = 2.3 / Math.sqrt(Math.min(1, foliage) * .5 + .5), dy = 2.0 / Math.sqrt(Math.min(1, foliage) * .5 + .5);
      for (let y = patch.y - patch.ry; y <= patch.y + patch.ry; y += dy)
        for (let x = patch.x - patch.rx; x <= patch.x + patch.rx; x += dx) {
          const tree: TreeInstance = { x: x + (random() - .5) * .25, y: y + (random() - .5) * .25, height: 1.05 + random() * .4,
            widthScale: .9 + random() * .25, rotation: random() * Math.PI * 2, species: "fruit", tint: tint(random, .02), inField: true };
          if (random() < .06) continue;
          const r = crownRadius(tree);
          if (insideShrunk(patch, tree.x, tree.y, r) && footprintOn(plan, tree.x, tree.y, r, "woods")) trees.push(tree);
        }
      return;
    }
    // Playable woods stay readable: trees are capped at ~2 units (a soldier is ~.42 tall). The
    // canopy is close enough to read as a wood (with a few clearings); the camera cut-away and
    // the regiment markers keep units inside and behind woods visible.
    const local = mulberry(plan.seed ^ (index + 1) * 0x9e3779b9);
    const dominant = local();
    const spacing = 1.38 / Math.sqrt(Math.max(.05, foliage));
    const before = trees.length;
    for (let gy = patch.y - patch.ry; gy <= patch.y + patch.ry; gy += spacing)
      for (let gx = patch.x - patch.rx; gx <= patch.x + patch.rx; gx += spacing) {
        const x = gx + (random() - .5) * spacing * .9, y = gy + (random() - .5) * spacing * .9;
        const q = ((x - patch.x) / patch.rx) ** 2 + ((y - patch.y) / patch.ry) ** 2;
        if (q > 1 || random() > 1 - .22 * q * q) continue;
        if (valueNoise(x / 3.2, y / 3.2, plan.seed + index) < -.55) continue; // clearings
        const pick = random();
        const species: Species = dominant < .45
          ? (pick < .72 ? "deciduous" : pick < .88 ? "poplar" : "conifer")
          : dominant < .75 ? (pick < .55 ? "conifer" : pick < .85 ? "deciduous" : "poplar")
          : (pick < .5 ? "deciduous" : pick < .8 ? "poplar" : "conifer");
        const height = species === "conifer" ? 1.5 + random() * .5 : species === "poplar" ? 1.6 + random() * .4 : 1.2 + random() * .6;
        const tree: TreeInstance = { x, y, height, widthScale: .85 + random() * .35, rotation: random() * Math.PI * 2, species,
          tint: tint(random), inField: true };
        // Edge trees are smaller so the crown never spills out of the authoritative ellipse.
        let r = crownRadius(tree);
        while (r > .2 && !insideShrunk(patch, x, y, r)) { tree.height *= .85; r = crownRadius(tree); }
        if (insideShrunk(patch, x, y, r) && footprintOn(plan, x, y, r, "woods")) trees.push(tree);
      }
    // Every wood shows at least a small stand, even when tiny or mostly overlapped.
    if (trees.length === before) for (let i = 0; i < 40 && trees.length - before < 3; i++) {
      const a = random() * Math.PI * 2, d = Math.sqrt(random()) * .7;
      const x = patch.x + Math.cos(a) * patch.rx * d, y = patch.y + Math.sin(a) * patch.ry * d;
      const tree: TreeInstance = { x, y, height: 1.1 + random() * .3, widthScale: .8, rotation: random() * Math.PI * 2,
        species: random() < .5 ? "deciduous" : "conifer", tint: tint(random), inField: true };
      const r = crownRadius(tree);
      if (insideShrunk(patch, x, y, r) && footprintOn(plan, x, y, r, "woods")) trees.push(tree);
    }
  });
  return trees;
}

export type Puddle = { x: number; y: number; rx: number; ry: number; rotation: number; shape: number[] };

const riverDistance = (plan: TerrainPlan, x: number, y: number) => {
  if (!plan.river) return Infinity;
  const { centre, half } = plan.river.strip(y);
  return half > 0 ? Math.abs(x - centre) / half : Infinity;
};

/** Standing water pools inside marsh patches (beside the channel on the river map). */
export function placePuddles(plan: TerrainPlan): Puddle[] {
  const puddles: Puddle[] = [];
  if (plan.legacy) return puddles;
  const random = mulberry(plan.seed ^ 0x9dd1e);
  for (const patch of plan.patches) {
    if (patch.kind !== "marsh") continue;
    const area = Math.PI * patch.rx * patch.ry;
    const count = Math.max(2, Math.round(area / (patch === plan.river?.patch ? 60 : 38)));
    let placed = 0;
    for (let attempt = 0; attempt < count * 6 && placed < count; attempt++) {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * .8;
      const x = patch.x + Math.cos(a) * patch.rx * r, y = patch.y + Math.sin(a) * patch.ry * r;
      const rx = .45 + random() * 1.3, ry = rx * (.45 + random() * .4), rotation = random() * Math.PI;
      const reach = Math.max(rx, ry);
      if (!insideShrunk(patch, x, y, reach + .2) || !footprintOn(plan, x, y, reach + .1, "marsh")) continue;
      if (riverDistance(plan, x, y) < 1.5 + reach / Math.max(.3, plan.river?.strip(y).half ?? 1)) continue;
      if (puddles.some(p => Math.hypot(p.x - x, p.y - y) < Math.max(p.rx, p.ry) + reach + .3)) continue;
      puddles.push({ x, y, rx, ry, rotation, shape: Array.from({ length: 12 }, () => .72 + random() * .28) });
      placed++;
    }
  }
  return puddles;
}

/** Outline of a puddle in field coordinates (all points lie within its bounding ellipse). */
export function puddleOutline(puddle: Puddle): Point[] {
  const cos = Math.cos(puddle.rotation), sin = Math.sin(puddle.rotation);
  return puddle.shape.map((k, i) => {
    const a = i / puddle.shape.length * Math.PI * 2;
    const lx = Math.cos(a) * puddle.rx * k, ly = Math.sin(a) * puddle.ry * k;
    return { x: puddle.x + lx * cos - ly * sin, y: puddle.y + lx * sin + ly * cos };
  });
}

/** River water strip: pairs of (left, right) points down the channel, with the level at each row. */
export type RiverRow = { left: Point; right: Point; level: number; run: number };
/** Fractions across a river row at which the water strip has vertices. */
export const riverAcross = [0, .22, .5, .78, 1];

/** Open water may lie on marsh ground or under a bridge deck, nowhere else. */
function waterAllowed(plan: TerrainPlan, relief: Relief, p: Point) {
  if (ground(plan, p) === "marsh") return true;
  return relief.bridges.some(b => Math.abs(p.x - b.x) <= b.halfLength && Math.abs(p.y - b.y) <= b.halfWidth);
}

/**
 * River water strip: (left, right) pairs down the channel with the level at each row. Rows are
 * grouped into runs; a run breaks wherever the channel passes under road embankment (outside a
 * bridge deck), so water is drawn only on marsh ground or beneath a deck.
 */
export function riverRows(plan: TerrainPlan, relief: Relief) {
  const rows: RiverRow[] = [];
  const river = plan.river;
  if (!river) return rows;
  const { patch } = river;
  const ys: number[] = [];
  for (let y = patch.y - patch.ry; y <= patch.y + patch.ry; y += .8) ys.push(y);
  for (const b of relief.bridges) ys.push(b.y - b.halfWidth * .98, b.y, b.y + b.halfWidth * .98);
  ys.sort((a, b) => a - b);
  const rowAt = (y: number) => {
    const { centre, half } = river.strip(y);
    if (half < .12 || relief.ground(centre, y) > relief.waterLevel(y) - .02) return undefined;
    const w = half * 1.1;
    const left = { x: centre - w, y }, right = { x: centre + w, y };
    const ok = riverAcross.every(t => waterAllowed(plan, relief, { x: left.x + (right.x - left.x) * t, y }));
    return ok ? { left, right } : undefined;
  };
  let run = 0, previous: number | undefined;
  for (const y of ys) {
    if (previous !== undefined && y - previous < .05) continue;
    const row = rowAt(y);
    if (!row) { if (previous !== undefined) { run++; previous = undefined; } continue; }
    // Also break where the gap between two good rows crosses forbidden ground.
    if (previous !== undefined && !rowAt((previous + y) / 2)) run++;
    rows.push({ ...row, level: relief.waterLevel(y), run });
    previous = y;
  }
  return rows;
}

export type Reed = { x: number; y: number; scale: number; rotation: number; tint: number };

/** Reed clumps in marsh, thickest along the river banks and around pools. */
export function placeReeds(plan: TerrainPlan, puddles: readonly Puddle[], foliage: number): Reed[] {
  const reeds: Reed[] = [];
  if (plan.legacy || foliage <= 0) return reeds;
  const random = mulberry(plan.seed ^ 0x2eed5);
  const spacing = .72 / Math.sqrt(Math.max(.05, foliage));
  for (const patch of plan.patches) {
    if (patch.kind !== "marsh") continue;
    for (let gy = patch.y - patch.ry; gy <= patch.y + patch.ry; gy += spacing)
      for (let gx = patch.x - patch.rx; gx <= patch.x + patch.rx; gx += spacing) {
        const x = gx + (random() - .5) * spacing, y = gy + (random() - .5) * spacing;
        const scale = .7 + random() * .6;
        if (!insideShrunk(patch, x, y, .35 * scale) || !footprintOn(plan, x, y, .3 * scale, "marsh")) continue;
        const river = riverDistance(plan, x, y);
        if (river < 1.12) continue;
        if (puddles.some(p => Math.hypot((x - p.x) / (p.rx + .1), (y - p.y) / (p.ry + .1)) < 1)) continue;
        const nearPool = puddles.some(p => Math.hypot((x - p.x) / (p.rx + 1.2), (y - p.y) / (p.ry + 1.2)) < 1);
        const chance = river < 2.4 ? .85 : nearPool ? .7 : .32;
        if (random() > chance) continue;
        reeds.push({ x, y, scale, rotation: random() * Math.PI * 2, tint: .8 + random() * .4 });
      }
  }
  return reeds;
}

/** Low marker stakes along the field boundary (corners taller). */
export function boundaryStakes(plan: TerrainPlan) {
  const { width: W, height: H } = plan;
  const stakes: { x: number; y: number; height: number; corner: boolean }[] = [];
  const spacing = 3.2;
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const length = Math.hypot(x1 - x0, y1 - y0), n = Math.round(length / spacing);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      stakes.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, height: i === 0 ? .62 : .34, corner: i === 0 });
    }
  };
  edge(0, 0, W, 0); edge(W, 0, W, H); edge(W, H, 0, H); edge(0, H, 0, 0);
  return stakes;
}

// ---------------------------------------------------------------------------------------------
// Landscape ring beyond the boundary. Pure scenery: kept clear of the field edge by a margin so
// nothing outside reads as playable terrain.

export type FieldCell = { x0: number; y0: number; x1: number; y1: number; crop: number; furrow: 0 | 1 };
export type Hedge = { x: number; y: number; length: number; vertical: boolean; height: number };
export type Building = { kind: "farmhouse" | "barn" | "church" | "windmill"; x: number; y: number; rotation: number; scale: number };
export type SurroundPlan = { cells: FieldCell[]; hedges: Hedge[]; trees: TreeInstance[]; buildings: Building[] };

export const surroundMargin = 5;

export function planSurround(plan: TerrainPlan, relief: Relief, foliage: number): SurroundPlan {
  const { width: W, height: H, ext } = plan;
  const random = mulberry(plan.seed ^ 0x5022);
  const outside = (x: number, y: number, margin: number) => x < -margin || y < -margin || x > W + margin || y > H + margin;
  const cuts = (from: number, to: number) => {
    const list = [from];
    while (list[list.length - 1] < to) list.push(list[list.length - 1] + 16 + random() * 24);
    return list;
  };
  const xs = cuts(-ext, W + ext), ys = cuts(-ext, H + ext);
  const cells: FieldCell[] = [];
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++)
    cells.push({ x0: xs[i], y0: ys[j], x1: xs[i + 1], y1: ys[j + 1], crop: Math.floor(random() * 6), furrow: random() < .5 ? 0 : 1 });

  const hedges: Hedge[] = [];
  const trees: TreeInstance[] = [];
  const tree = (x: number, y: number, species?: Species, pasture = false): void => {
    if (!outside(x, y, surroundMargin) || trees.length > 2600) return;
    // The pasture margin stays open grass apart from the odd lone tree.
    if (!pasture && inMeadow(plan, x, y)) return;
    const s: Species = species ?? (random() < .6 ? "deciduous" : random() < .5 ? "conifer" : "poplar");
    trees.push({ x, y, height: (s === "conifer" ? 2.4 : s === "poplar" ? 2.6 : 2.0) + random() * 1.3, widthScale: .9 + random() * .35,
      rotation: random() * Math.PI * 2, species: s, tint: tint(random, .07), inField: false });
  };
  const density = Math.max(.3, foliage);
  // Hedgerows along field borders, broken by gates; some carry a line of trees.
  const addHedge = (x0: number, y0: number, x1: number, y1: number) => {
    const vertical = x0 === x1;
    const length = vertical ? y1 - y0 : x1 - x0;
    let at = 0;
    while (at < length) {
      const piece = Math.min(length - at, 6 + random() * 10);
      const mid = at + piece / 2;
      const x = vertical ? x0 : x0 + mid, y = vertical ? y0 + mid : y0;
      const clear = vertical ? !(x > -surroundMargin + 1 && x < W + surroundMargin - 1 && y + piece / 2 > -surroundMargin + 1 && y - piece / 2 < H + surroundMargin - 1)
        : !(y > -surroundMargin + 1 && y < H + surroundMargin - 1 && x + piece / 2 > -surroundMargin + 1 && x - piece / 2 < W + surroundMargin - 1);
      const half = piece / 2;
      const pasture = [-half, 0, half].some(d => inMeadow(plan, vertical ? x : x + d, vertical ? y + d : y));
      if (clear && !pasture && random() < .82) hedges.push({ x, y, length: piece - 1.2, vertical, height: .5 + random() * .35 });
      at += piece;
    }
  };
  for (const x of xs.slice(1, -1)) for (let j = 0; j < ys.length - 1; j++) if (random() < .7) {
    addHedge(x, ys[j], x, ys[j + 1]);
    if (random() < .3 * density) for (let y = ys[j] + 2; y < ys[j + 1] - 2; y += 3.5 + random() * 3) tree(x + (random() - .5) * .6, y);
  }
  for (const y of ys.slice(1, -1)) for (let i = 0; i < xs.length - 1; i++) if (random() < .7) {
    addHedge(xs[i], y, xs[i + 1], y);
    if (random() < .3 * density) for (let x = xs[i] + 2; x < xs[i + 1] - 2; x += 3.5 + random() * 3) tree(x, y + (random() - .5) * .6);
  }
  // A few lone trees standing in the pasture margin (never near the boundary itself).
  const perimeter = 2 * (W + H);
  for (let i = 0, lone = Math.round(perimeter / 45 * density); i < lone; i++) {
    const along = random() * perimeter;
    const qx = along < W ? along : along < W + H ? W : along < 2 * W + H ? 2 * W + H - along : 0;
    const qy = along < W ? 0 : along < W + H ? along - W : along < 2 * W + H ? H : perimeter - along;
    const nx = qx === 0 ? -1 : qx === W ? 1 : 0, ny = nx ? 0 : qy === 0 ? -1 : 1;
    const room = meadowWidth(plan, qx, qy) - 1.5;
    if (room <= surroundMargin + 1) continue;
    const d = surroundMargin + 1 + random() * (room - surroundMargin - 1);
    const x = qx + nx * d, y = qy + ny * d;
    if (fieldDistance(plan, x, y) > surroundMargin) tree(x, y, random() < .8 ? "deciduous" : "poplar", true);
  }
  // Copses and small woods.
  const copses = Math.round(10 + random() * 6);
  for (let c = 0; c < copses; c++) {
    const a = random() * Math.PI * 2, d = surroundMargin + 6 + random() * ext * .75;
    const cx = W / 2 + Math.cos(a) * (W / 2 + d), cy = H / 2 + Math.sin(a) * (H / 2 + d);
    const radius = 5 + random() * 10, n = Math.round(radius * radius * .55 * density);
    const conifers = random() < .35;
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(random()) * radius, t = random() * Math.PI * 2;
      tree(cx + Math.cos(t) * r * 1.3, cy + Math.sin(t) * r, conifers && random() < .8 ? "conifer" : undefined);
    }
  }
  // A few farms, a church by the main road and a windmill on a hill.
  const buildings: Building[] = [];
  const free = (x: number, y: number, r: number) => outside(x, y, surroundMargin + 3 + r) && buildings.every(b => Math.hypot(b.x - x, b.y - y) > r + 6);
  for (let attempt = 0, farms = 0; attempt < 60 && farms < 7; attempt++) {
    const a = random() * Math.PI * 2, d = surroundMargin + 8 + random() * ext * .55;
    const x = W / 2 + Math.cos(a) * (W / 2 + d), y = H / 2 + Math.sin(a) * (H / 2 + d);
    if (!free(x, y, 6) || Math.abs(x) > W + ext * .9 || x < -ext * .9 || y < -ext * .9 || y > H + ext * .9) continue;
    const rotation = Math.floor(random() * 4) * Math.PI / 2 + (random() - .5) * .3;
    buildings.push({ kind: "farmhouse", x, y, rotation, scale: .9 + random() * .3 });
    buildings.push({ kind: "barn", x: x + Math.cos(rotation + 1.4) * 4.6, y: y + Math.sin(rotation + 1.4) * 4.6, rotation: rotation + Math.PI / 2, scale: .9 + random() * .3 });
    farms++;
  }
  const churchSide = random() < .5 ? -1 : 1;
  const churchX = churchSide < 0 ? -surroundMargin - 18 - random() * 10 : W + surroundMargin + 18 + random() * 10;
  const churchY = H / 2 + (random() < .5 ? -1 : 1) * (9 + random() * 8);
  if (buildings.every(b => Math.hypot(b.x - churchX, b.y - churchY) > 10)) buildings.push({ kind: "church", x: churchX, y: churchY, rotation: Math.PI / 2 * (random() < .5 ? 0 : 1), scale: 1 });
  let best: Point | undefined, bestHeight = -Infinity;
  for (let i = 0; i < 40; i++) {
    const a = random() * Math.PI * 2, d = surroundMargin + 14 + random() * ext * .45;
    const x = W / 2 + Math.cos(a) * (W / 2 + d), y = H / 2 + Math.sin(a) * (H / 2 + d);
    const h = relief.ground(x, y);
    if (h > bestHeight && free(x, y, 4)) { best = { x, y }; bestHeight = h; }
  }
  if (best) buildings.push({ kind: "windmill", x: best.x, y: best.y, rotation: random() * Math.PI * 2, scale: 1 });
  // Keep trees and hedges off building plots.
  const plot = (x: number, y: number) => buildings.some(b => Math.hypot(b.x - x, b.y - y) < (b.kind === "church" ? 9 : 6.5));
  return { cells, buildings, hedges: hedges.filter(h => !plot(h.x, h.y)), trees: trees.filter(t => !plot(t.x, t.y)) };
}
