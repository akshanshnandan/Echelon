// Presentation-only geometry for the parchment campaign map. It reads the scenario's abstract map
// positions (ProvinceDef.x/y, 0–100) and draws hand-inked province outlines. Nothing here affects
// rules: adjacency, movement and ownership all come from the campaign core.
import type { ProvinceDef, Scenario } from "../campaign";

export type Point = [number, number];

/** The Five Crowns lattice places province centres at 10 + 20·column. */
export const cellSize = 20;

/** Small deterministic string hash (FNV-1a) for ink wobble. Visual only. */
function wobble(key: string, amplitude: number) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return (((h >>> 0) % 2001) / 1000 - 1) * amplitude;
}

export const gridOf = (def: Pick<ProvinceDef, "x" | "y">) =>
  ({ col: Math.round((def.x - cellSize / 2) / cellSize), row: Math.round((def.y - cellSize / 2) / cellSize) });

function extent(scenario: Scenario) {
  const cells = scenario.provinces.map(gridOf);
  return { cols: Math.max(...cells.map(c => c.col)) + 1, rows: Math.max(...cells.map(c => c.row)) + 1 };
}

/** Lattice corners; interior corners are nudged so borders look hand drawn while staying shared. */
function corner(c: number, r: number, cols: number, rows: number): Point {
  const edgeX = c === 0 || c === cols, edgeY = r === 0 || r === rows;
  return [c * cellSize + (edgeX ? 0 : wobble(`x${c},${r}`, 2.6)), r * cellSize + (edgeY ? 0 : wobble(`y${c},${r}`, 2.6))];
}

/** Points along the edge between two lattice corners, inclusive. Shared edges are identical for both neighbours. */
function edge(a: [number, number], b: [number, number], cols: number, rows: number): Point[] {
  const forward = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const [p, q] = forward ? [a, b] : [b, a];
  const P = corner(p[0], p[1], cols, rows), Q = corner(q[0], q[1], cols, rows);
  const outer = (p[0] === q[0] && (p[0] === 0 || p[0] === cols)) || (p[1] === q[1] && (p[1] === 0 || p[1] === rows));
  const dx = Q[0] - P[0], dy = Q[1] - P[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const points: Point[] = [P];
  for (const t of [0.3, 0.55, 0.78]) {
    const off = outer ? 0 : wobble(`e${p}|${q}|${t}`, 1.5);
    points.push([P[0] + dx * t + nx * off, P[1] + dy * t + ny * off]);
  }
  points.push(Q);
  return forward ? points : points.reverse();
}

const fmt = (n: number) => Math.round(n * 100) / 100;
const pathOf = (points: Point[]) => `M${points.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join("L")}Z`;

export type ProvinceShape = { id: string; d: string; centre: Point };
export type BarrierShape = { between: [string, string]; d: string };

/** Outline for every province plus the impassable borders between lattice neighbours. */
export function mapGeometry(scenario: Scenario): { width: number; height: number; provinces: ProvinceShape[]; barriers: BarrierShape[] } {
  const { cols, rows } = extent(scenario);
  const provinces = scenario.provinces.map(def => {
    const { col: c, row: r } = gridOf(def);
    const ring = [
      ...edge([c, r], [c + 1, r], cols, rows).slice(0, -1),
      ...edge([c + 1, r], [c + 1, r + 1], cols, rows).slice(0, -1),
      ...edge([c + 1, r + 1], [c, r + 1], cols, rows).slice(0, -1),
      ...edge([c, r + 1], [c, r], cols, rows).slice(0, -1),
    ];
    return { id: def.id, d: pathOf(ring), centre: [def.x, def.y] as Point };
  });
  const at = new Map(scenario.provinces.map(def => { const g = gridOf(def); return [`${g.col},${g.row}`, def] as const; }));
  const barriers: BarrierShape[] = [];
  for (const def of scenario.provinces) {
    const { col: c, row: r } = gridOf(def);
    for (const [dc, dr] of [[1, 0], [0, 1]] as const) {
      const other = at.get(`${c + dc},${r + dr}`);
      if (!other || def.adjacent.includes(other.id)) continue;
      const line = dc ? edge([c + 1, r], [c + 1, r + 1], cols, rows) : edge([c, r + 1], [c + 1, r + 1], cols, rows);
      barriers.push({ between: [def.id, other.id], d: `M${line.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join("L")}` });
    }
  }
  return { width: cols * cellSize, height: rows * cellSize, provinces, barriers };
}

/** Heraldic colours for each nation, drawn from the shared palette roles (crimson, brass, military, accent). */
const heraldry = ["#701d18", "#4a6684", "#5d6b3a", "#a68143", "#5b3a5e", "#2f5d5a"];
const fiveCrownsHeraldry: Record<string, string> = {
  valdoria: "#701d18", brenn: "#4a6684", kesh: "#5d6b3a", thalor: "#a68143", corvane: "#5b3a5e",
};
export function nationColours(scenario: Scenario): Record<string, string> {
  return Object.fromEntries(scenario.nations.map((n, i) => [n.id, fiveCrownsHeraldry[n.id] ?? heraldry[i % heraldry.length]]));
}
