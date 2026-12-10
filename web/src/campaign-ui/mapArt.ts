// Deterministic art generator for the parchment campaign map (M-D3). It turns the scenario's abstract
// lattice (ProvinceDef.x/y plus the adjacency graph) into hand-inked geography: irregular provinces, a
// coast with bays, capes and islands, lakes, peaks and marshes, rivers that reach the sea through an
// estuary, hatched ridges on impassable borders, and terrain stipple. Presentation only: adjacency,
// movement and ownership still come from the campaign core.
//
// How the grid disappears without changing a rule. The core links each province to its four lattice
// neighbours, so the drawing must keep exactly that topology (a Voronoi diagram would add a diagonal
// contact in every square, borders the core does not have). Within that topology:
//   - every lattice corner moves well off the grid, so no border runs straight across the map;
//   - every inner corner, where four provinces would meet in a "+", holds a lake, a peak cluster or a
//     marsh. Its four borders join the feature at different points, so diagonal provinces never touch
//     and the borders above and below a corner do not line up;
//   - every shared border is a multi-octave midpoint-displacement line whose first bend is about a fifth
//     of the border's length;
//   - the coast carries hand-placed capes and bays per scenario, and decorative islands sit offshore.
// A test checks that every drawn border joins exactly a pair the core calls adjacent (or is a ridge) and
// that no point is shared by more than two provinces.
//
// Provinces must still hold their marks (settlement, standards, name). Where a strong bend leaves too
// little room, the generator relaxes only the borders and corners of that province and tries again.
//
// The output for The Five Crowns is committed as five-crowns-art.json. The generator uses only + − × ÷,
// Math.floor/hypot and literal direction tables (no trigonometry), so it gives the same numbers on every
// engine. Regenerate the file with: CAMPAIGN_ART_WRITE=1 npx vitest run src/campaign-ui/mapArt.test.ts
import type { ProvinceDef, Scenario, Terrain } from "../campaign";
import fiveCrownsArt from "./five-crowns-art.json";
import { cellSize as cell, gridOf, type Point } from "./geometry";

export const mapArtVersion = 3;

export type ProvinceArt = { id: string; d: string; centre: Point; ink: string; fill: string };
export type EdgeArt = { between: [string, string]; d: string };
export type BarrierArt = EdgeArt & { ridge: string; shade: string };
export type RiverArt = { name: string; segments: string[]; mouth: { fill: string; banks: string } | null };
export type FeatureKind = "lake" | "peaks" | "marsh";
export type FeatureArt = { kind: FeatureKind; d: string; ink: string; fill: string };
export type MapArt = {
  version: number;
  scenario: string;
  viewBox: [number, number, number, number];
  /** Coastline: the mainland ring first, then one ring per island. */
  land: string;
  provinces: ProvinceArt[];
  /** Lakes, peak clusters and marshes at the inner lattice corners. They belong to no province. */
  features: FeatureArt[];
  /** Every border shared by two provinces, as an open polyline (identical points for both sides). */
  edges: EdgeArt[];
  /** Borders the core marks impassable, with ridge glyphs drawn along them. */
  barriers: BarrierArt[];
  /** Rivers run along borders and through lakes; segments widen downstream. */
  rivers: RiverArt[];
  seaLabels: { text: string; at: Point; rotate: number; size: number }[];
  cartouche: { x: number; y: number; w: number; h: number };
  compass: { at: Point; r: number };
};

type Corner = [number, number];

/** FNV-1a plus a murmur finaliser: a well-mixed value in [0, 1) for any string key. */
function unit(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const signed = (key: string) => unit(key) * 2 - 1;

const fmt = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
};
const line = (points: Point[]) => `M${points.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join("L")}`;
const ring = (points: Point[]) => `${line(points)}Z`;
const round = ([x, y]: Point): Point => [Number(fmt(x)), Number(fmt(y))];

/** cos of k·15° for k = 0…23, written out so no trigonometry runs. sin(k·15°) = COS[(k + 18) % 24]. */
const COS = [1, 0.96593, 0.86603, 0.70711, 0.5, 0.25882, 0, -0.25882, -0.5, -0.70711, -0.86603, -0.96593,
  -1, -0.96593, -0.86603, -0.70711, -0.5, -0.25882, 0, 0.25882, 0.5, 0.70711, 0.86603, 0.96593];
const DIRS = COS.length;
const dir = (k: number): Point => { const i = ((k % DIRS) + DIRS) % DIRS; return [COS[i], COS[(i + 18) % DIRS]]; };
/** Directions in screen space (y grows downward): east 0, south 6, west 12, north 18. */
const EAST = 0, SOUTH = 6, WEST = 12, NORTH = 18;

export function insidePolygon([x, y]: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Signed distance from a point to a closed polygon (positive inside), in one pass over its sides. */
function signedDistance([x, y]: Point, polygon: Point[]): number {
  let inside = false, best2 = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j], [bx, by] = polygon[i];
    if ((by > y) !== (ay > y) && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    const ex = x - ax - t * dx, ey = y - ay - t * dy, d2 = ex * ex + ey * ey;
    if (d2 < best2) best2 = d2;
  }
  const d = Math.sqrt(best2);
  return inside ? d : -d;
}

function distanceToPolyline([x, y]: Point, points: Point[], closed: boolean): number {
  let best = Infinity;
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

export function polygonArea(points: Point[]): number {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) a += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  return a / 2;
}

function centroid(points: Point[]): Point {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const f = points[j][0] * points[i][1] - points[i][0] * points[j][1];
    a += f; cx += (points[j][0] + points[i][0]) * f; cy += (points[j][1] + points[i][1]) * f;
  }
  return a ? [cx / (3 * a), cy / (3 * a)] : points[0];
}

type Dressing = {
  rivers: { name: string; corners: Corner[] }[];
  /** Feature at each inner corner, keyed "col,row" of the corner. Unlisted corners get a seeded choice. */
  features: Record<string, FeatureKind>;
  /** Capes (n > 0) and bays (n < 0) on coast edges: [t along the edge, n outward] in map units. */
  coast: Record<string, [number, number][]>;
  islands: { at: Point; r: number }[];
  seas: { text: string; at: Point; rotate: number; size: number }[];
  /**
   * Large-scale warp of the lattice, in map units: `y[i]` lifts or lowers every corner in lattice column i
   * and `x[j]` shifts every corner in lattice row j, so each row and column of borders swings in a long
   * wave instead of running straight. Neighbouring columns share most of their wave, which keeps the
   * provinces between them wide enough for their marks.
   */
  waves: { x: number[]; y: number[] };
  /** Offsets of the landmass's outer corners (cuts and capes), replacing the seeded rounding. */
  corners: Record<string, Point>;
};

/** Map-specific dressing. Every name is fictional. */
const dressing: Record<string, Dressing> = {
  "five-crowns-v1": {
    rivers: [
      { name: "Tallow", corners: [[1, 2], [1, 3], [1, 4], [1, 5]] },
      { name: "Seravel", corners: [[3, 1], [3, 2], [3, 3], [4, 3], [4, 4], [5, 4]] },
    ],
    features: {
      "1,1": "lake", "2,1": "marsh", "3,1": "peaks", "4,1": "peaks",
      "1,2": "marsh", "2,2": "peaks", "3,2": "lake", "4,2": "marsh",
      "1,3": "lake", "2,3": "peaks", "3,3": "lake", "4,3": "lake",
      "1,4": "lake", "2,4": "peaks", "3,4": "marsh", "4,4": "lake",
    },
    coast: {
      // West: the Greywold cape reaches far into the Grey Reach; a bay bites Morrow Fen.
      "0,0>0,1": [[0.45, 2.5]],
      "0,1>0,2": [[0.12, 1], [0.24, 5], [0.3, 11], [0.4, 17], [0.55, 19], [0.68, 15], [0.76, 8], [0.86, 2]],
      "0,2>0,3": [[0.3, -1], [0.52, -2.6], [0.72, -1]],
      "0,3>0,4": [[0.5, 4], [0.7, 2]],
      "0,4>0,5": [[0.4, 4], [0.65, 2]],
      // North: a bay under Valdheim and the Kesharn headland.
      "1,0>2,0": [[0.5, -2.5]],
      "2,0>3,0": [[0.45, 2]],
      "3,0>4,0": [[0.3, 3], [0.55, 6], [0.78, 3]],
      "4,0>5,0": [[0.4, 1.5]],
      // East: the Saltreach peninsula and the Stormwatch cape.
      "5,1>5,2": [[0.25, 4], [0.5, 10], [0.75, 5]],
      "5,2>5,3": [[0.5, -2.2]],
      "5,3>5,4": [[0.4, 2]],
      "5,4>5,5": [[0.3, 3], [0.52, 6], [0.7, 3]],
      // South: lobes under Lowmarch, Briar and Stormwatch.
      "0,5>1,5": [[0.25, 2], [0.45, 5], [0.65, 2]],
      "1,5>2,5": [[0.5, 2]],
      "2,5>3,5": [[0.4, 3], [0.62, 4.5]],
      "3,5>4,5": [[0.5, -2]],
      "4,5>5,5": [[0.3, 3], [0.55, 6], [0.8, 3]],
    },
    islands: [
      { at: [-22, 6], r: 2.4 }, { at: [-29, 66], r: 3.4 }, { at: [-16, 76], r: 1.7 }, { at: [-33, 84], r: 1.4 },
      { at: [-12, 55], r: 1.3 }, { at: [101, 6], r: 1.6 },
    ],
    seas: [
      { text: "The Grey Reach", at: [-24, 50], rotate: 0, size: 3.2 },
      { text: "Sea of Lanterns", at: [-25, 18], rotate: 0, size: 2.9 },
      { text: "Saltwind Gulf", at: [111.5, 60], rotate: 90, size: 2.9 },
    ],
    waves: { x: [-3, 5.4, 0.6, -6, 3.6, -0.6], y: [4.8, -1.2, -4, 0.6, 5.4, -2.4] },
    // A deep cut under Windrake, softer ones at the other corners, and a cape off Stormwatch.
    corners: { "0,0": [5, 4], "5,0": [-8, 7], "0,5": [5, -4], "5,5": [5, 2] },
  },
};

/** Layout of the marks drawn around a province centre (shared with CampaignMap). */
export const layout = {
  /** Settlements and standards are drawn at this scale around their own anchor, so a province keeps room to bend. */
  markScale: 0.78,
  /** Army standards stand on this line; a lone standard stands right of centre so the centre stays clickable. */
  tokenY: -0.6,
  /** x offsets of n standards in one province. */
  tokenX: (n: number) => (n === 1 ? [2.5] : Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 3.9 + 0.6)),
  /** The settlement (fort, houses, capital crown) stands left of centre. */
  settlement: [-3.3, -1.4] as Point,
  /** Baseline of the first label line, and the step to the second. */
  labelY: 4.6,
  lineStep: (font: number) => font * 1.02,
  /** Label size in map units. Names longer than one short line break at a space instead of shrinking. */
  baseFont: 2.9,
  maxLine: 13.4,
  /** Approximate width of a line in map units (italic display face, about 0.44 em per character). */
  lineWidth: (text: string, font: number) => text.length * font * 0.44 + 0.4,
  labelLines(name: string): string[] {
    if (layout.lineWidth(name, layout.baseFont) <= 11 || !name.includes(" ")) return [name];
    // Break at the space that best balances the two lines.
    let best = [name], worst = Infinity;
    name.split("").forEach((ch, i) => {
      if (ch !== " ") return;
      const a = name.slice(0, i), b = name.slice(i + 1);
      const longest = Math.max(a.length, b.length);
      if (longest < worst) { worst = longest; best = [a, b]; }
    });
    return best;
  },
  labelFont(name: string): number {
    const longest = Math.max(...layout.labelLines(name).map(l => layout.lineWidth(l, layout.baseFont)));
    return longest <= layout.maxLine ? layout.baseFont : Math.round(layout.baseFont * (layout.maxLine / longest) * 100) / 100;
  },
};

/** Boxes [x0, y0, x1, y1] around a province centre: settlement (if any), a lone standard, and each label line. */
function markBoxes(def: ProvinceDef, [x, y]: Point): { settlement: number[] | null; token: number[]; labels: number[][] } {
  const [sx, sy] = [x + layout.settlement[0], y + layout.settlement[1]];
  const tx = x + layout.tokenX(1)[0], ty = y + layout.tokenY;
  const font = layout.labelFont(def.name);
  const labels = layout.labelLines(def.name).map((text, i) => {
    const base = y + layout.labelY + i * layout.lineStep(font), half = layout.lineWidth(text, font) / 2;
    return [x - half, base - font * 0.72, x + half, base + font * 0.24];
  });
  const k = layout.markScale;
  return {
    // Fortress star ±3.6 wide, from 3.4 above to 3.6 below its anchor; a capital's crown reaches 5.6 above.
    settlement: def.city || def.fortress > 0 ? [sx - 3.6 * k, sy - 5.6 * k, sx + 3.6 * k, sy + 3.6 * k] : null,
    // Visible standard: pole and flag from 1.7 left of the anchor to 3 right, flag top 4.3 above, shadow 3.65 below.
    token: [tx - 2.4 * k, ty - 4.3 * k, tx + 3 * k, ty + 3.65 * k],
    labels,
  };
}

/** Points that must lie inside a province for its marks to fit: centre, settlement, standard and label. */
export function layoutAnchors(def: ProvinceDef, at: Point): Point[] {
  const boxes = markBoxes(def, at);
  const corners = (b: number[]): Point[] => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [(b[0] + b[2]) / 2, b[1]], [(b[0] + b[2]) / 2, b[3]]];
  return [at, ...corners(boxes.token), ...boxes.labels.flatMap(corners), ...(boxes.settlement ? corners(boxes.settlement) : [])];
}

/** The standard's footprint, which must not cover the province's middle (the centre of its bounding box). */
export function tokenBox(at: Point): number[] {
  return markBoxes({ name: "", city: null, fortress: 0 } as unknown as ProvinceDef, at).token;
}

/** Areas kept clear of stipple around a province centre: settlement, army standard and the name label. */
export function reservedBoxes(def: ProvinceDef, at: Point): [number, number, number, number][] {
  const { settlement, token, labels } = markBoxes(def, at);
  const pad = (b: number[], p: number): [number, number, number, number] => [b[0] - p, b[1] - p, b[2] + p, b[3] + p];
  return [pad(token, 0.4), ...labels.map(b => pad(b, 0.4)), ...(settlement ? [pad(settlement, 0.3)] : [])];
}

type Glyph = { spacing: number; max: number; r: number };
const glyphs: Record<Terrain, Glyph> = {
  forest: { spacing: 2.1, max: 34, r: 0.9 },
  mountains: { spacing: 2.5, max: 20, r: 1.3 },
  hills: { spacing: 3.6, max: 9, r: 1.6 },
  marsh: { spacing: 3.0, max: 11, r: 1.4 },
  plains: { spacing: 3.4, max: 6, r: 1.3 },
};

function peak(x: number, y: number, k: number): { ink: string; fill: string } {
  const apex: Point = [x, y - 1.7 * k], left: Point = [x - 1.9 * k, y + 1.1 * k], right: Point = [x + 1.7 * k, y + 1.1 * k];
  const hatch = [0.3, 0.55, 0.8].map(t => {
    const f: Point = [apex[0] + (right[0] - apex[0]) * t, apex[1] + (right[1] - apex[1]) * t];
    return line([f, [f[0] - 0.25 * k, right[1]]]);
  });
  return { ink: line([left, apex, right]) + hatch.join(""), fill: ring([left, apex, right]) };
}

function glyph(terrain: Terrain, x: number, y: number, k: number): { ink: string; fill: string } {
  switch (terrain) {
    case "forest": {
      const r = 0.85 * k;
      const canopy = `M${fmt(x - r)} ${fmt(y)}a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(2 * r)} 0a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-2 * r)} 0Z`;
      return { ink: canopy + line([[x, y + r], [x, y + r * 1.8]]), fill: canopy };
    }
    case "mountains": return peak(x, y, k);
    case "hills":
      return { ink: `M${fmt(x - 1.7 * k)} ${fmt(y + 0.5 * k)}q${fmt(1.7 * k)} ${fmt(-2.2 * k)} ${fmt(3.4 * k)} 0` + line([[x + 0.4 * k, y - 0.4 * k], [x + 0.9 * k, y + 0.4 * k]]), fill: "" };
    case "marsh":
      return {
        ink: line([[x - 1.5 * k, y + 0.6 * k], [x + 1.5 * k, y + 0.6 * k]]) + line([[x - 0.7 * k, y + 0.6 * k], [x - 0.7 * k, y - 0.6 * k]]) +
          line([[x, y + 0.6 * k], [x, y - 1.1 * k]]) + line([[x + 0.7 * k, y + 0.6 * k], [x + 0.7 * k, y - 0.5 * k]]) +
          line([[x - 1.1 * k, y + 1.3 * k], [x + 0.6 * k, y + 1.3 * k]]),
        fill: "",
      };
    default:
      return { ink: line([[x - 1.4, y], [x + 1.4, y]]) + line([[x - 1, y + 0.8], [x + 1.2, y + 0.8]]), fill: "" };
  }
}

/** A closed, wobbly blob of DIRS points around `at` (lakes, peak clusters, marshes, islands). */
function blob(at: Point, r: number, key: string, wobble: number, stretch: number): Point[] {
  const raw = Array.from({ length: DIRS }, (_, k) => signed(`${key}:${k}`));
  const phase = Math.floor(unit(`${key}:phase`) * DIRS);
  return raw.map((_, k) => {
    const smooth = 0.25 * raw[(k + DIRS - 1) % DIRS] + 0.5 * raw[k] + 0.25 * raw[(k + 1) % DIRS];
    const rk = r * (1 + wobble * 1.6 * smooth) * (1 + stretch * COS[(2 * k + phase) % DIRS]);
    const [dx, dy] = dir(k);
    return round([at[0] + dx * rk, at[1] + dy * rk]);
  });
}

type Junction = { at: Point; ring: Point[] | null; attach: Record<"n" | "e" | "s" | "w", number>; kind: FeatureKind | null };

/** Everything the relaxation loop varies: how strongly each border bends and each corner moves. */
type Scales = { edge: Map<string, number>; corner: Map<string, number> };

function build(scenario: Scenario, scales: Scales, centreCache: Map<string, { at: Point; fit: number; clear: boolean }>) {
  const cells = new Map(scenario.provinces.map(def => { const g = gridOf(def); return [`${g.col},${g.row}`, def] as const; }));
  const cols = Math.max(...scenario.provinces.map(d => gridOf(d).col)) + 1;
  const rows = Math.max(...scenario.provinces.map(d => gridOf(d).row)) + 1;
  const seed = scenario.id;
  const plan = dressing[scenario.id];
  const key = (c: Corner) => `${c[0]},${c[1]}`;
  const has = (c: number, r: number) => cells.has(`${c},${r}`);
  const riverCorners = new Set((plan?.rivers ?? []).flatMap(r => r.corners.map(key)));
  const waves = plan?.waves ?? {
    x: Array.from({ length: rows + 1 }, (_, j) => signed(`${seed}/wx${j}`) * 5),
    y: Array.from({ length: cols + 1 }, (_, i) => signed(`${seed}/wy${i}`) * 5),
  };

  const junctions = new Map<string, Junction>();
  const junction = (c: Corner): Junction => {
    const k = key(c);
    const hit = junctions.get(k);
    if (hit) return hit;
    const [i, j] = c;
    const s = scales.corner.get(k) ?? 1;
    const outX = i === 0 ? -1 : i === cols ? 1 : 0, outY = j === 0 ? -1 : j === rows ? 1 : 0;
    let x = i * cell, y = j * cell;
    if (outX && outY) {
      // The landmass's own corners: a hand-placed cut or cape, or a seeded rounding.
      const pull = (2 + unit(`${seed}/c${k}p`) * 4);
      const [dx, dy] = plan?.corners[k] ?? [-outX * pull, -outY * pull];
      x += dx * (0.4 + 0.6 * s); y += dy * (0.4 + 0.6 * s);
    } else {
      // Every other corner follows the row and column waves, plus a little seeded jitter. Relaxing a
      // cramped province damps the jitter fully but the waves only by half, so no border turns straight.
      const wave = 0.5 + 0.5 * s;
      const wx = (waves.x[j % waves.x.length] + 0.35 * waves.x[(j + 2 * i + 1) % waves.x.length]) * wave + signed(`${seed}/c${k}x`) * 2 * s;
      const wy = (waves.y[i % waves.y.length] + 0.35 * waves.y[(i + 2 * j + 1) % waves.y.length]) * wave + signed(`${seed}/c${k}y`) * 2 * s;
      // Coast corners move out to sea or in toward land (headlands and bays) instead of across.
      const push = (0.6 + unit(`${seed}/c${k}o`) * 4.5) * s;
      x += outX ? outX * push : wx;
      y += outY ? outY * push : wy;
    }
    const at = round([x, y]);
    const four = has(i - 1, j - 1) && has(i, j - 1) && has(i - 1, j) && has(i, j);
    let result: Junction;
    if (!four) {
      result = { at, ring: null, attach: { n: NORTH, e: EAST, s: SOUTH, w: WEST }, kind: null };
    } else {
      const choice: FeatureKind[] = ["lake", "peaks", "marsh"];
      const kind: FeatureKind = plan?.features[k] ?? (riverCorners.has(k) ? "lake" : choice[Math.floor(unit(`${seed}/f${k}`) * 3)]);
      const base = kind === "lake" ? (riverCorners.has(k) ? 2.3 : 3) : kind === "peaks" ? 3.6 : 3.2;
      const r = (base + unit(`${seed}/f${k}r`) * 1.1) * (0.6 + 0.4 * s);
      const shape = blob(at, r, `${seed}/f${k}`, kind === "lake" ? 0.22 : 0.3, 0.12 + unit(`${seed}/f${k}e`) * 0.2);
      // Each border joins the feature up to 30° away from its compass point.
      const turn = (name: string) => Math.floor(unit(`${seed}/f${k}${name}`) * 5) - 2;
      result = {
        at, ring: shape, kind,
        attach: { n: NORTH + turn("n"), e: DIRS + EAST + turn("e"), s: SOUTH + turn("s"), w: WEST + turn("w") },
      };
    }
    junctions.set(k, result);
    return result;
  };
  const attachPoint = (c: Corner, side: "n" | "e" | "s" | "w") => { const jn = junction(c); return jn.ring ? jn.ring[jn.attach[side] % DIRS] : jn.at; };
  /** Feature outline from one border's join to the next, walking around the feature backwards. */
  const arc = (c: Corner, from: "n" | "e" | "s" | "w", to: "n" | "e" | "s" | "w"): Point[] => {
    const jn = junction(c);
    if (!jn.ring) return [jn.at];
    const a = jn.attach[from], b = jn.attach[to];
    const steps = (((a - b) % DIRS) + DIRS) % DIRS;
    return Array.from({ length: steps + 1 }, (_, t) => jn.ring![(((a - t) % DIRS) + DIRS) % DIRS]);
  };

  const displace = (P: Point, Q: Point, k: string, amp: number, depth: number, bias: number): Point[] => {
    if (depth === 0) return [P, Q];
    const dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const r = bias ? (signed(k) * 0.6 + 0.4) * bias : signed(k);
    const M = round([P[0] + dx / 2 + nx * r * amp * len, P[1] + dy / 2 + ny * r * amp * len]);
    const next = amp * 0.8; // finer octaves bend less, relative to their length
    return [...displace(P, M, `${k}a`, next, depth - 1, 0), ...displace(M, Q, `${k}b`, next, depth - 1, 0).slice(1)];
  };

  const edgeCache = new Map<string, Point[]>();
  /**
   * Points of the border from corner a to corner b (which must be lattice neighbours), from a's join to
   * b's join. The same border always yields the same points, whichever side asks.
   */
  const edgePoints = (a: Corner, b: Corner): Point[] => {
    const forward = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    const [p, q] = forward ? [a, b] : [b, a];
    const k = `${key(p)}>${key(q)}`;
    let points = edgeCache.get(k);
    if (!points) {
      const horizontal = p[1] === q[1];
      const P = attachPoint(p, horizontal ? "e" : "s"), Q = attachPoint(q, horizontal ? "w" : "n");
      // Which sides hold provinces: above/below a horizontal border, left/right of a vertical one.
      const sideA = horizontal ? has(p[0], p[1] - 1) : has(p[0] - 1, p[1]);
      const sideB = horizontal ? has(p[0], p[1]) : has(p[0], p[1]);
      const coast = sideA !== sideB;
      const s = scales.edge.get(k) ?? 1;
      const ek = `${seed}/e${k}`;
      if (!coast) {
        points = displace(P, Q, ek, 0.23 * s, 5, 0);
      } else {
        // The edge normal (left of P→Q) points up for a horizontal border and right for a vertical one
        // in screen space; outward is toward the side without a province.
        const dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const seaDir: Point = horizontal ? [0, sideA ? 1 : -1] : [sideA ? 1 : -1, 0];
        const out = nx * seaDir[0] + ny * seaDir[1] > 0 ? 1 : -1;
        const profile = plan?.coast[k] ?? [];
        const base: Point[] = [P, ...profile.map(([t, n]) => round([P[0] + dx * t + nx * out * n * s, P[1] + dy * t + ny * out * n * s])), Q];
        points = [base[0]];
        base.slice(1).forEach((to, i) => {
          const from = base[i];
          const depth = profile.length ? 3 : 5;
          points!.push(...displace(from, to, `${ek}:${i}`, (profile.length ? 0.18 : 0.15) * (0.5 + 0.5 * s), depth, profile.length ? 0 : out).slice(1));
        });
      }
      edgeCache.set(k, points);
    }
    return forward ? points : [...points].reverse();
  };

  const polygons = new Map<string, Point[]>();
  const coastSegments: { from: string; to: string; points: Point[] }[] = [];
  for (const def of scenario.provinces) {
    const { col: c, row: r } = gridOf(def);
    const tl: Corner = [c, r], tr: Corner = [c + 1, r], br: Corner = [c + 1, r + 1], bl: Corner = [c, r + 1];
    const sides: [Corner, Corner, boolean][] = [
      [tl, tr, !has(c, r - 1)], [tr, br, !has(c + 1, r)], [br, bl, !has(c, r + 1)], [bl, tl, !has(c - 1, r)],
    ];
    const top = edgePoints(tl, tr), right = edgePoints(tr, br), bottom = edgePoints(br, bl), left = edgePoints(bl, tl);
    const points = [
      ...arc(tl, "s", "e").slice(0, -1), ...top.slice(0, -1),
      ...arc(tr, "w", "s").slice(0, -1), ...right.slice(0, -1),
      ...arc(br, "n", "w").slice(0, -1), ...bottom.slice(0, -1),
      ...arc(bl, "e", "n").slice(0, -1), ...left.slice(0, -1),
    ];
    // Arcs end where the next border starts, so each join appears exactly once.
    polygons.set(def.id, points);
    for (const [a, b, coast] of sides) if (coast) coastSegments.push({ from: key(a), to: key(b), points: edgePoints(a, b) });
  }

  // Chain the coast edges (each oriented clockwise around its own province) into closed rings.
  const byStart = new Map(coastSegments.map(s => [s.from, s]));
  const used = new Set<string>();
  const landRings: Point[][] = [];
  for (const start of coastSegments) {
    if (used.has(start.from)) continue;
    const points: Point[] = [];
    let segment: typeof start | undefined = start;
    while (segment && !used.has(segment.from)) {
      used.add(segment.from);
      points.push(...segment.points.slice(0, -1));
      segment = byStart.get(segment.to);
    }
    landRings.push(points);
  }
  landRings.sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));

  // Layout centre: the spot near the province's centroid where every mark keeps the widest margin from
  // the border, preferring spots where the lone standard leaves the middle of the province uncovered.
  const fits = new Map<string, number>();
  const clears = new Map<string, boolean>();
  const centres = new Map(scenario.provinces.map(def => {
    const polygon = polygons.get(def.id)!;
    const cacheKey = `${def.id}|${ring(polygon)}`;
    const cached = centreCache.get(cacheKey);
    if (cached) { fits.set(def.id, cached.fit); clears.set(def.id, cached.clear); return [def.id, cached.at] as const; }
    const [gx, gy] = centroid(polygon);
    const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
    const middle: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    // The marks reach further above and left of their anchor than below and right; aim the anchor so the
    // whole group sits on the centroid.
    const ox = round([gx + 0.6, gy - 1.1]);
    // Anchor offsets do not depend on where the centre is, so compute them once.
    const offsets = layoutAnchors(def, [0, 0]);
    /** The smallest signed margin over all anchors, giving up as soon as it drops below `floor`. */
    const score = (at: Point, floor: number) => {
      let low = Infinity;
      for (const [ax, ay] of offsets) {
        const d = signedDistance([at[0] + ax, at[1] + ay], polygon);
        if (d < low) { low = d; if (low < floor) return low; }
      }
      return low;
    };
    // Keep a margin so later smoothing, which nudges the middle slightly, cannot bring it back under the standard.
    const clear = (at: Point) => { const b = tokenBox(at), m = 0.5; return !(middle[0] > b[0] - m && middle[0] < b[2] + m && middle[1] > b[1] - m && middle[1] < b[3] + m); };
    let best: Point = ox, bestKey = [-Infinity, 0, -Infinity], bestOffset: Point = [0, 0];
    const consider = (dx: number, dy: number) => {
      const at = round([ox[0] + dx, ox[1] + dy]);
      // A candidate whose margin falls below the best so far can never win.
      const s = score(at, bestKey[0]);
      if (s < bestKey[0]) return;
      const candidate = [Math.min(s, 1.0), clear(at) ? 1 : 0, -(dx * dx + dy * dy)];
      const better = candidate[0] > bestKey[0] || (candidate[0] === bestKey[0] && (candidate[1] > bestKey[1] || (candidate[1] === bestKey[1] && candidate[2] > bestKey[2])));
      if (better) { best = at; bestKey = candidate; bestOffset = [dx, dy]; }
    };
    // Coarse pass over ±8 units in whole steps, then half steps around the winner.
    for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) consider(dx, dy);
    const [cx, cy] = bestOffset;
    for (const dy of [-0.5, 0, 0.5]) for (const dx of [-0.5, 0, 0.5]) if (dx || dy) consider(cx + dx, cy + dy);
    fits.set(def.id, bestKey[0]);
    clears.set(def.id, bestKey[1] === 1);
    centreCache.set(cacheKey, { at: best, fit: bestKey[0], clear: bestKey[1] === 1 });
    return [def.id, best] as const;
  }));

  return { cells, cols, rows, plan, junctions, edgePoints, polygons, landRings, centres, fits, clears };
}

export function generateMapArt(scenario: Scenario): MapArt {
  const seed = scenario.id;
  const scales: Scales = { edge: new Map(), corner: new Map() };
  const key = (c: Corner) => `${c[0]},${c[1]}`;
  const edgeKey = (a: Corner, b: Corner) => { const forward = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); const [p, q] = forward ? [a, b] : [b, a]; return `${key(p)}>${key(q)}`; };
  // Relax only the provinces whose marks do not fit, or whose standard cannot leave the middle uncovered,
  // a step at a time.
  const centreCache = new Map<string, { at: Point; fit: number; clear: boolean }>();
  let g = build(scenario, scales, centreCache);
  for (let pass = 0; pass < 12; pass++) {
    const cramped = scenario.provinces.filter(def => g.fits.get(def.id)! < 1 || !g.clears.get(def.id));
    if (!cramped.length) break;
    for (const def of cramped) {
      const { col: c, row: r } = gridOf(def);
      const corners: Corner[] = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]];
      corners.forEach((corner, i) => {
        scales.corner.set(key(corner), (scales.corner.get(key(corner)) ?? 1) * 0.88);
        const k = edgeKey(corner, corners[(i + 1) % 4]);
        // Borders keep at least 40% of their bend, so a relaxed province never gets ruler-straight sides.
        scales.edge.set(k, Math.max(0.4, (scales.edge.get(k) ?? 1) * 0.8));
      });
    }
    g = build(scenario, scales, centreCache);
  }
  const { cells, plan, junctions, edgePoints, polygons, landRings, centres } = g;

  const provinces: ProvinceArt[] = scenario.provinces.map(def => {
    const polygon = polygons.get(def.id)!;
    const centre = centres.get(def.id)!;
    const spec = glyphs[def.terrain];
    const boxes = reservedBoxes(def, centre);
    const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
    const candidates: { at: Point; order: number; k: number }[] = [];
    for (let gy = Math.min(...ys), row = 0; gy <= Math.max(...ys); gy += spec.spacing, row++) {
      for (let gx = Math.min(...xs) + (row % 2) * spec.spacing / 2, col = 0; gx <= Math.max(...xs); gx += spec.spacing, col++) {
        const k = `${seed}/g${def.id}:${row},${col}`;
        const at: Point = [gx + signed(`${k}x`) * 0.32 * spec.spacing, gy + signed(`${k}y`) * 0.32 * spec.spacing];
        const size = 0.85 + unit(`${k}s`) * 0.35;
        const r = spec.r * size;
        if (!insidePolygon(at, polygon) || distanceToPolyline(at, polygon, true) < r + 0.5) continue;
        if (boxes.some(([x0, y0, x1, y1]) => at[0] > x0 - r && at[0] < x1 + r && at[1] > y0 - r && at[1] < y1 + r)) continue;
        candidates.push({ at, order: unit(`${k}o`), k: size });
      }
    }
    const chosen = candidates.sort((a, b) => a.order - b.order).slice(0, spec.max).sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
    const marks = chosen.map(m => glyph(def.terrain, m.at[0], m.at[1], m.k));
    return { id: def.id, d: ring(polygon), centre: round(centre), ink: marks.map(m => m.ink).join(""), fill: marks.map(m => m.fill).join("") };
  });

  // Corner features, in a stable order (by row, then column).
  const features: FeatureArt[] = [...junctions.entries()]
    .filter(([, jn]) => jn.ring && jn.kind)
    .sort(([a], [b]) => { const [ac, ar] = a.split(",").map(Number), [bc, br] = b.split(",").map(Number); return ar - br || ac - bc; })
    .map(([k, jn]) => {
      const shape = jn.ring!, kind = jn.kind!;
      const [cx, cy] = jn.at;
      const xs = shape.map(p => p[0]);
      const r = (Math.max(...xs) - Math.min(...xs)) / 2;
      if (kind === "lake") {
        const shore = shape.map(([x, y]) => round([cx + (x - cx) * 0.62, cy + (y - cy) * 0.62]));
        return { kind, d: ring(shape), ink: ring(shore), fill: "" };
      }
      const spots: [number, number, number][] = kind === "peaks"
        ? [[-0.38, 0.12, 0.95], [0.34, 0.08, 1], [0, -0.32, 1.1], [-0.05, 0.5, 0.7]]
        : [[-0.4, -0.2, 0.8], [0.35, -0.3, 0.75], [0, 0.3, 0.85]];
      const marks = spots.map(([dx, dy, size]) => {
        const k2 = size * r / 3.4 * (0.9 + unit(`${seed}/f${k}g${dx}`) * 0.2);
        return kind === "peaks" ? peak(cx + dx * r, cy + dy * r + 0.6, k2 * 1.15) : glyph("marsh", cx + dx * r, cy + dy * r, k2 * 1.2);
      });
      return { kind, d: ring(shape), ink: marks.map(m => m.ink).join(""), fill: marks.map(m => m.fill).join("") };
    });

  const edges: EdgeArt[] = [];
  const barriers: BarrierArt[] = [];
  for (const def of scenario.provinces) {
    const { col: c, row: r } = gridOf(def);
    for (const [dc, dr] of [[1, 0], [0, 1]] as const) {
      const other = cells.get(`${c + dc},${r + dr}`);
      if (!other) continue;
      const points = dc ? edgePoints([c + 1, r], [c + 1, r + 1]) : edgePoints([c, r + 1], [c + 1, r + 1]);
      const between: [string, string] = [def.id, other.id];
      edges.push({ between, d: line(points) });
      if (def.adjacent.includes(other.id)) continue;
      // Ridge: small upright peaks every 1.9 units of border length.
      const ridge: string[] = [], shade: string[] = [];
      let carry = 0.9;
      for (let i = 0; i < points.length - 1; i++) {
        const [ax, ay] = points[i], [bx, by] = points[i + 1];
        const len = Math.hypot(bx - ax, by - ay);
        for (let t = carry; t < len; t += 1.9) {
          const n = ridge.length;
          const mark = peak(ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len, n % 2 ? 0.72 : 0.92);
          ridge.push(mark.ink); shade.push(mark.fill);
        }
        carry = (carry - len) % 1.9;
        if (carry < 0) carry += 1.9;
      }
      barriers.push({ between, d: line(points), ridge: ridge.join(""), shade: shade.join("") });
    }
  }

  const mainland = landRings[0];
  const rivers: RiverArt[] = (plan?.rivers ?? []).map(river => {
    const segments = river.corners.slice(1).map((corner, i) => edgePoints(river.corners[i], corner));
    // Estuary: the river keeps its own width to its last corner, then flares in a curve (a trumpet, not a
    // straight-sided funnel) and is widest where it meets the coast. The tip ends a short way past the
    // shore; the map clips the estuary to the land, so the coast's ink line closes the mouth.
    const last = segments[segments.length - 1];
    const tail = last.slice(-6);
    // Head out along the river's last few bends, far enough to clear any cape beside the corner.
    const [px, py] = tail[0], [qx, qy] = tail[tail.length - 1];
    const len = Math.hypot(qx - px, qy - py) || 1;
    const ux = (qx - px) / len, uy = (qy - py) / len;
    const at = (e: number): Point => [qx + ux * e, qy + uy * e];
    const reach = [2.6, 4, 5.5, 7].find(e => !insidePolygon(at(e), mainland)) ?? 7;
    // Find where the ray crosses the coast.
    let lo = 0, hi = reach;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (insidePolygon(at(mid), mainland)) lo = mid; else hi = mid; }
    const shore = hi, flare = 6;
    const path: Point[] = [...tail, ...Array.from({ length: flare }, (_, i) => round(at((shore * (i + 1)) / flare))), round(at(shore + 0.9))];
    const leftBank: Point[] = [], rightBank: Point[] = [];
    path.forEach((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      // Half-width: the river's own (its last stroke is 1.05 wide) along the tail, then a quadratic flare.
      const t = Math.max(0, i - (tail.length - 1)) / flare;
      const w = 0.5 + 1.1 * Math.min(1, t) ** 2 + (t > 1 ? 0.25 : 0);
      leftBank.push(round([p[0] - (dy / l) * w, p[1] + (dx / l) * w]));
      rightBank.push(round([p[0] + (dy / l) * w, p[1] - (dx / l) * w]));
    });
    const mouth = insidePolygon(path[path.length - 1], mainland)
      ? null
      : { fill: ring([...leftBank, ...[...rightBank].reverse()]), banks: line(leftBank.slice(0, -1)) + line(rightBank.slice(0, -1)) };
    return { name: river.name, segments: segments.map(line), mouth };
  });

  const islands = (plan?.islands ?? []).map((isle, i) => blob(isle.at, isle.r, `${seed}/isle${i}`, 0.3, 0.25));
  const all = [...landRings, ...islands].flat();
  const minX = Math.min(...all.map(p => p[0])), maxX = Math.max(...all.map(p => p[0]));
  const minY = Math.min(...all.map(p => p[1])), maxY = Math.max(...all.map(p => p[1]));
  // A tight frame, wide enough on the west for the Grey Reach, keeps the names large on a laptop screen.
  const vx = Math.floor(Math.min(minX - 5, -42)), vy = Math.floor(minY - 3.5);
  const vw = Math.ceil(maxX + 4 - vx), vh = Math.ceil(maxY + 3.5 - vy);
  const seas = plan?.seas ?? [
    { text: "The Western Sea", at: [vx + 22, vy + vh / 2] as Point, rotate: 0, size: 3.2 },
    { text: "The Eastern Sea", at: [maxX + 2.5, vy + vh / 2] as Point, rotate: 90, size: 2.9 },
  ];
  return {
    version: mapArtVersion,
    scenario: scenario.id,
    viewBox: [vx, vy, vw, vh],
    land: [...landRings, ...islands].map(ring).join(""),
    provinces,
    features,
    edges,
    barriers,
    rivers,
    seaLabels: seas,
    cartouche: { x: vx + 2, y: vy + vh - 14, w: 40, h: 11.5 },
    compass: { at: [vx + 9.5, vy + 9.5], r: 5 },
  };
}

const cache = new Map<string, MapArt>();
/** Committed art for The Five Crowns; any other scenario is generated (and cached) on first use. */
export function mapArtFor(scenario: Scenario): MapArt {
  const hit = cache.get(scenario.id);
  if (hit) return hit;
  const committed = fiveCrownsArt as unknown as Partial<MapArt>;
  const art = committed.scenario === scenario.id && committed.version === mapArtVersion ? committed as MapArt : generateMapArt(scenario);
  cache.set(scenario.id, art);
  return art;
}
