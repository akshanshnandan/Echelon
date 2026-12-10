// Deterministic art generator for the parchment campaign map (M-D3). It turns the scenario's abstract
// lattice (ProvinceDef.x/y plus the adjacency graph) into organic, hand-inked geography: warped province
// outlines, a ragged coastline, rivers along borders, hatched ridges on impassable borders and terrain
// stipple. Presentation only: adjacency, movement and ownership still come from the campaign core.
//
// Why not a Voronoi diagram: Voronoi neighbours follow a Delaunay triangulation, so a perturbed lattice
// gains a diagonal contact in every square, 16 borders here that the core does not have. The map would
// then show neighbours that cannot march to each other. The lattice topology is kept exactly and its
// borders are bent instead: jittered corners, midpoint-displaced edges and a smooth noise warp. A test
// checks that every drawn border joins exactly a pair the core calls adjacent, or is drawn as a ridge.
//
// The output for The Five Crowns is committed as five-crowns-art.json. The generator uses only + − × ÷
// and Math.floor/hypot (no trigonometry), so it produces the same numbers on every engine.
// Regenerate the file with: CAMPAIGN_ART_WRITE=1 npx vitest run src/campaign-ui/mapArt.test.ts
import type { ProvinceDef, Scenario, Terrain } from "../campaign";
import fiveCrownsArt from "./five-crowns-art.json";
import { cellSize as cell, gridOf, type Point } from "./geometry";

export const mapArtVersion = 1;

export type ProvinceArt = { id: string; d: string; centre: Point; ink: string; fill: string };
export type EdgeArt = { between: [string, string]; d: string };
export type BarrierArt = EdgeArt & { ridge: string; shade: string };
export type RiverArt = { name: string; segments: string[] };
export type MapArt = {
  version: number;
  scenario: string;
  viewBox: [number, number, number, number];
  /** Coastline: the outline of all land, one closed ring per landmass. */
  land: string;
  provinces: ProvinceArt[];
  /** Every border shared by two provinces, as an open polyline (identical points for both sides). */
  edges: EdgeArt[];
  /** Borders the core marks impassable, with ridge glyphs drawn along them. */
  barriers: BarrierArt[];
  /** Rivers run along borders; segments widen downstream. */
  rivers: RiverArt[];
  seaLabels: { text: string; at: Point; rotate: number }[];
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

/** Smooth value noise in [-1, 1] with feature size `size`. Its slope is at most 3/size. */
function valueNoise(seed: string, size: number) {
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const gx = Math.floor(x / size), gy = Math.floor(y / size);
    const u = smooth(x / size - gx), w = smooth(y / size - gy);
    const v = (i: number, j: number) => signed(`${seed}:${i},${j}`);
    const top = v(gx, gy) + (v(gx + 1, gy) - v(gx, gy)) * u;
    const bottom = v(gx, gy + 1) + (v(gx + 1, gy + 1) - v(gx, gy + 1)) * u;
    return top + (bottom - top) * w;
  };
}

const fmt = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
};
const line = (points: Point[]) => `M${points.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join("L")}`;
const ring = (points: Point[]) => `${line(points)}Z`;
const round = ([x, y]: Point): Point => [Number(fmt(x)), Number(fmt(y))];

export function insidePolygon([x, y]: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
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

/** Map-specific dressing: rivers (as lattice-corner chains along borders) and sea names. */
const dressing: Record<string, { rivers: { name: string; corners: Corner[] }[]; seas: [string, string, string] }> = {
  "five-crowns-v1": {
    rivers: [
      { name: "Tallow", corners: [[1, 2], [1, 3], [1, 4], [1, 5]] },
      { name: "Seravel", corners: [[3, 1], [3, 2], [3, 3], [4, 3], [4, 4], [5, 4]] },
    ],
    seas: ["The Grey Reach", "Sea of Lanterns", "Saltwind Gulf"],
  },
};

/** Layout of the marks drawn around a province centre (shared with CampaignMap). */
export const layout = {
  /** Army standards stand on this line, right of centre so the centre stays clickable. */
  tokenY: 0.8,
  /** x offsets of n standards in one province. */
  tokenX: (n: number) => (n === 1 ? [3.4] : Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 4.8 + 0.8)),
  settlement: [-5, -4.5] as Point,
  labelY: 6.5,
  /** Label size in map units: 2.6, shrunk for long names so the label stays inside its province. */
  labelFont: (name: string) => Math.min(2.6, 14.5 / (name.length * 0.44)),
  /** Approximate width of a label in map units (italic display face, about 0.44 em per character). */
  labelWidth: (name: string) => name.length * Math.min(2.6, 14.5 / (name.length * 0.44)) * 0.44 + 0.4,
};

/** Points that must lie inside a province for its marks to fit: centre, standards, label and settlement. */
export function layoutAnchors(def: ProvinceDef, [x, y]: Point): Point[] {
  const half = layout.labelWidth(def.name) / 2;
  const t = y + layout.tokenY, l = y + layout.labelY;
  // Corners of the standards' footprint (one or two stacks), then the label's baseline ends and cap height.
  const anchors: Point[] = [[x, y], [x - 4, t + 2.6], [x - 3.3, t - 4], [x + 6.4, t - 4], [x + 6.4, t + 2.6],
    [x - half, l], [x + half, l], [x, l - 1.9]];
  const [sx, sy] = [x + layout.settlement[0], y + layout.settlement[1]];
  if (def.city || def.fortress > 0) anchors.push([sx - 2, sy], [sx + 2, sy], [sx, sy - 5.6], [sx, sy + 2.8]);
  return anchors;
}

/** Areas kept clear of stipple around a province centre: settlement, army standards and the name label. */
export function reservedBoxes(def: ProvinceDef, [cx, cy]: Point): [number, number, number, number][] {
  // Clear paper under a lone standard; extra stacks simply stand over the stipple.
  const boxes: [number, number, number, number][] = [[cx + 0.8, cy - 3.6, cx + 7, cy + 4]];
  if (def.city || def.fortress > 0) boxes.push([cx - 8.5, cy - 10.4, cx - 1.5, cy - 1.5]);
  const w = layout.labelWidth(def.name) + 1;
  boxes.push([cx - w / 2, cy + layout.labelY - 2.5, cx + w / 2, cy + layout.labelY + 0.9]);
  return boxes;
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

export function generateMapArt(scenario: Scenario): MapArt {
  const cells = new Map(scenario.provinces.map(def => { const g = gridOf(def); return [`${g.col},${g.row}`, def] as const; }));
  const cols = Math.max(...scenario.provinces.map(d => gridOf(d).col)) + 1;
  const rows = Math.max(...scenario.provinces.map(d => gridOf(d).row)) + 1;
  const W = cols * cell, H = rows * cell;
  const seed = scenario.id;
  const key = (c: Corner) => `${c[0]},${c[1]}`;

  // A smooth, invertible warp (total slope ≤ 1.6·3/30 + 0.8·3/14 ≈ 0.33) bends every line on the map alike.
  const n1x = valueNoise(`${seed}/w1x`, 30), n1y = valueNoise(`${seed}/w1y`, 30);
  const n2x = valueNoise(`${seed}/w2x`, 14), n2y = valueNoise(`${seed}/w2y`, 14);
  const warp = ([x, y]: Point): Point => [x + 1.6 * n1x(x, y) + 0.8 * n2x(x, y), y + 1.6 * n1y(x, y) + 0.8 * n2y(x, y)];

  const cornerPoint = (c: Corner): Point => {
    const [i, j] = c;
    const outX = i === 0 ? -1 : i === cols ? 1 : 0, outY = j === 0 ? -1 : j === rows ? 1 : 0;
    let x = i * cell, y = j * cell;
    if (!outX && !outY) {
      x += signed(`${seed}/c${key(c)}x`) * 2.5;
      y += signed(`${seed}/c${key(c)}y`) * 2.2;
    } else if (outX && outY) {
      const pull = 1.2 + unit(`${seed}/c${key(c)}p`) * 2.4; // round off the corners of the landmass
      x -= outX * pull; y -= outY * pull;
    } else {
      const push = 0.8 + unit(`${seed}/c${key(c)}o`) * 4; // headlands and bays along the coast
      const slide = signed(`${seed}/c${key(c)}s`) * 3;
      x += outX ? outX * push : slide;
      y += outY ? outY * push : slide;
    }
    return [x, y];
  };

  const displace = (P: Point, Q: Point, k: string, amp: number, depth: number, outward: number): Point[] => {
    if (depth === 0) return [P, Q];
    const dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const r = outward ? (signed(k) * 0.6 + 0.45) * outward : signed(k);
    const M: Point = [P[0] + dx / 2 + nx * r * amp * len, P[1] + dy / 2 + ny * r * amp * len];
    return [...displace(P, M, `${k}a`, amp, depth - 1, 0), ...displace(M, Q, `${k}b`, amp, depth - 1, 0).slice(1)];
  };

  const edgeCache = new Map<string, Point[]>();
  /** Points from corner a to corner b. The same border always yields the same points, whichever side asks. */
  const edgePoints = (a: Corner, b: Corner, coast: boolean): Point[] => {
    const forward = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    const [p, q] = forward ? [a, b] : [b, a];
    const k = `${seed}/e${key(p)}>${key(q)}`;
    let points = edgeCache.get(k);
    if (!points) {
      const P = cornerPoint(p), Q = cornerPoint(q);
      let outward = 0;
      if (coast) {
        const nx = -(Q[1] - P[1]), ny = Q[0] - P[0];
        outward = nx * ((P[0] + Q[0]) / 2 - W / 2) + ny * ((P[1] + Q[1]) / 2 - H / 2) > 0 ? 1 : -1;
      }
      points = displace(P, Q, k, coast ? 0.14 : 0.095, coast ? 5 : 4, outward).map(warp);
      edgeCache.set(k, points);
    }
    return forward ? points : [...points].reverse();
  };

  const polygons = new Map<string, Point[]>();
  const coastSegments: { from: string; to: string; points: Point[] }[] = [];
  for (const def of scenario.provinces) {
    const { col: c, row: r } = gridOf(def);
    const sides: [Corner, Corner, [number, number]][] = [
      [[c, r], [c + 1, r], [c, r - 1]],
      [[c + 1, r], [c + 1, r + 1], [c + 1, r]],
      [[c + 1, r + 1], [c, r + 1], [c, r + 1]],
      [[c, r + 1], [c, r], [c - 1, r]],
    ];
    const points: Point[] = [];
    for (const [a, b, [nc, nr]] of sides) {
      const coast = !cells.has(`${nc},${nr}`);
      const pts = edgePoints(a, b, coast);
      points.push(...pts.slice(0, -1));
      if (coast) coastSegments.push({ from: key(a), to: key(b), points: pts });
    }
    polygons.set(def.id, points);
  }

  // Chain the coast edges (each oriented clockwise around its own province) into closed rings.
  const byStart = new Map(coastSegments.map(s => [s.from, s]));
  const used = new Set<string>();
  const landRings: string[] = [];
  for (const start of coastSegments) {
    if (used.has(start.from)) continue;
    const points: Point[] = [];
    let segment: typeof start | undefined = start;
    while (segment && !used.has(segment.from)) {
      used.add(segment.from);
      points.push(...segment.points.slice(0, -1));
      segment = byStart.get(segment.to);
    }
    landRings.push(ring(points));
  }

  const warped = new Map(scenario.provinces.map(def => [def.id, warp([def.x, def.y])] as const));
  // The layout centre is the warped lattice centre nudged (up to 3 units, in half-unit steps) to where the
  // settlement, standards and label sit deepest inside the province's organic outline.
  const centres = new Map(scenario.provinces.map(def => {
    const polygon = polygons.get(def.id)!;
    const [wx, wy] = warped.get(def.id)!;
    let best: Point = round([wx, wy]), bestScore = -Infinity, bestShift = Infinity;
    for (let dy = -3; dy <= 3; dy += 0.5) {
      for (let dx = -3; dx <= 3; dx += 0.5) {
        const at = round([wx + dx, wy + dy]);
        const score = Math.min(...layoutAnchors(def, at).map(a => (insidePolygon(a, polygon) ? 1 : -1) * distanceToPolyline(a, polygon, true)));
        const shift = dx * dx + dy * dy;
        // Prefer the smallest nudge that leaves at least 1.2 units of margin; otherwise the roomiest spot.
        const better = Math.min(score, 1.2) > Math.min(bestScore, 1.2) || (Math.min(score, 1.2) === Math.min(bestScore, 1.2) && shift < bestShift);
        if (better) { best = at; bestScore = score; bestShift = shift; }
      }
    }
    return [def.id, best] as const;
  }));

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
    const marks = chosen.map(g => glyph(def.terrain, g.at[0], g.at[1], g.k));
    return { id: def.id, d: ring(polygon), centre: round(centre), ink: marks.map(m => m.ink).join(""), fill: marks.map(m => m.fill).join("") };
  });

  const edges: EdgeArt[] = [];
  const barriers: BarrierArt[] = [];
  for (const def of scenario.provinces) {
    const { col: c, row: r } = gridOf(def);
    for (const [dc, dr] of [[1, 0], [0, 1]] as const) {
      const other = cells.get(`${c + dc},${r + dr}`);
      if (!other) continue;
      const points = dc ? edgePoints([c + 1, r], [c + 1, r + 1], false) : edgePoints([c, r + 1], [c + 1, r + 1], false);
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

  const plan = dressing[scenario.id];
  const rivers: RiverArt[] = (plan?.rivers ?? []).map(river => {
    const segments = river.corners.slice(1).map((corner, i) => edgePoints(river.corners[i], corner, false));
    const last = segments[segments.length - 1];
    const [px, py] = last[last.length - 2], [qx, qy] = last[last.length - 1];
    const len = Math.hypot(qx - px, qy - py) || 1;
    last.push([qx + ((qx - px) / len) * 3, qy + ((qy - py) / len) * 3]); // estuary into the sea
    return { name: river.name, segments: segments.map(line) };
  });

  const seas = plan?.seas ?? ["The Western Sea", "The Southern Sea", "The Eastern Sea"];
  return {
    version: mapArtVersion,
    scenario: scenario.id,
    viewBox: [-12, -11, W + 24, H + 27.5],
    land: landRings.join(""),
    provinces,
    edges,
    barriers,
    rivers,
    seaLabels: [
      { text: seas[0], at: [-9, H * 0.5], rotate: -90 },
      { text: seas[1], at: [W * 0.36, -7.4], rotate: 0 },
      { text: seas[2], at: [W + 9, H * 0.55], rotate: 90 },
    ],
    cartouche: { x: W / 2 - 22, y: H + 6.6, w: 44, h: 8.6 },
    compass: { at: [W + 7, -5.6], r: 4.2 },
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
