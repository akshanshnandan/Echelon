// @vitest-environment node
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fiveCrowns, type ProvinceDef } from "../campaign";
import committed from "./five-crowns-art.json";
import { gridOf, type Point } from "./geometry";
import { generateMapArt, insidePolygon, layoutAnchors, mapArtFor, polygonArea, tokenBox } from "./mapArt";

// Generating the art searches a layout centre per province, which takes a few seconds on a quiet machine
// and far longer on a loaded one, so the art is built once and the determinism test gets a long timeout.
const art = generateMapArt(fiveCrowns);
const parse = (d: string): Point[] => d.replace(/^M/, "").replace(/Z$/, "").split("L").map(p => p.split(" ").map(Number) as Point);
const rings = (d: string) => d.split("Z").filter(Boolean).map(parse);
const polygon = (id: string) => parse(art.provinces.find(p => p.id === id)!.d);
const keys = (points: Point[]) => new Set(points.map(p => p.join(" ")));
const def = (id: string) => fiveCrowns.provinces.find(p => p.id === id)!;
const mainland = rings(art.land)[0];

function distanceToRing([x, y]: Point, ring: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

describe("campaign map art", () => {
  it("is deterministic and the committed five-crowns-art.json is exactly the generator's output", () => {
    expect(generateMapArt(fiveCrowns)).toEqual(art);
    if (process.env.CAMPAIGN_ART_WRITE === "1") {
      writeFileSync(new URL("./five-crowns-art.json", import.meta.url), `${JSON.stringify(art)}\n`);
      return;
    }
    expect(committed).toEqual(JSON.parse(JSON.stringify(art)));
    expect(mapArtFor(fiveCrowns)).toEqual(committed);
  }, 600_000);

  it("draws a border exactly between the pairs the core links, a ridge on every other contact, and nothing between diagonals", () => {
    const sets = new Map(fiveCrowns.provinces.map(p => [p.id, keys(polygon(p.id))]));
    const barrierPairs = new Set(art.barriers.map(b => [...b.between].sort().join("|")));
    for (const a of fiveCrowns.provinces) {
      for (const b of fiveCrowns.provinces) {
        if (a.id >= b.id) continue;
        const shared = [...sets.get(a.id)!].filter(p => sets.get(b.id)!.has(p)).length;
        const pair = `${a.id}|${b.id}`;
        if (a.adjacent.includes(b.id)) expect(shared, pair).toBeGreaterThanOrEqual(5);
        else if (barrierPairs.has(pair)) expect(shared, pair).toBeGreaterThanOrEqual(5);
        else expect(shared, `${pair} touches without a link`).toBe(0);
      }
    }
    expect([...barrierPairs].sort()).toEqual(["duskwater|gullcrest", "highcairn|kesharn", "morrow|thalardent"]);
    for (const barrier of art.barriers) expect(barrier.ridge.length).toBeGreaterThan(100);
  });

  it("has no four-way \"+\" junction: a lake, peaks or marsh sits on every inner corner and no point joins three provinces", () => {
    const owners = new Map<string, Set<string>>();
    for (const p of art.provinces) for (const point of parse(p.d)) {
      const k = point.join(" ");
      if (!owners.has(k)) owners.set(k, new Set());
      owners.get(k)!.add(p.id);
    }
    expect(Math.max(...[...owners.values()].map(s => s.size))).toBe(2);
    // 5 x 5 provinces have 4 x 4 inner corners.
    expect(art.features).toHaveLength(16);
    const count = (kind: string) => art.features.filter(f => f.kind === kind).length;
    expect([count("lake"), count("peaks"), count("marsh")]).toEqual([7, 5, 4]);
    for (const feature of art.features) {
      const touching = new Set(parse(feature.d).flatMap(p => [...(owners.get(p.join(" ")) ?? [])]));
      expect(touching.size, feature.d.slice(0, 20)).toBe(4);
    }
  });

  it("tiles the mainland: provinces and corner features cover it without overlaps or gaps", () => {
    const provinces = art.provinces.reduce((sum, p) => sum + polygonArea(parse(p.d)), 0);
    const features = art.features.reduce((sum, f) => sum + Math.abs(polygonArea(parse(f.d))), 0);
    for (const p of art.provinces) expect(polygonArea(parse(p.d)), p.id).toBeGreaterThan(150);
    expect(Math.abs(provinces + features - Math.abs(polygonArea(mainland))) / Math.abs(polygonArea(mainland))).toBeLessThan(0.002);
  });

  it("has organic outlines rather than lattice squares", () => {
    for (const province of fiveCrowns.provinces) {
      const points = polygon(province.id);
      expect(points.length).toBeGreaterThanOrEqual(48);
      const straight = points.filter((p, i) => { const q = points[(i + 1) % points.length]; return p[0] === q[0] || p[1] === q[1]; }).length;
      expect(straight / points.length).toBeLessThan(0.1);
    }
  });

  it("never runs a border straight across three provinces", () => {
    // For every three consecutive borders along one lattice line, the junction ends must stray from the
    // chord through the outermost two by a clearly visible amount.
    const cell = new Map(fiveCrowns.provinces.map(p => [p.id, gridOf(p)]));
    let worst = Infinity;
    for (const horizontal of [true, false]) {
      for (let line = 1; line < 5; line++) {
        const run = [0, 1, 2, 3, 4].map(s => art.edges.find(e => {
          const a = cell.get(e.between[0])!, b = cell.get(e.between[1])!;
          return horizontal ? a.col === s && b.col === s && Math.max(a.row, b.row) === line : a.row === s && b.row === s && Math.max(a.col, b.col) === line;
        }));
        for (let s = 0; s + 3 <= 5; s++) {
          const ends = run.slice(s, s + 3).filter(e => e).flatMap(e => { const p = parse(e!.d); return [p[0], p[p.length - 1]]; });
          ends.sort((p, q) => (horizontal ? p[0] - q[0] : p[1] - q[1]));
          const [a, b] = [ends[0], ends[ends.length - 1]];
          const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
          worst = Math.min(worst, Math.max(...ends.map(p => Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len)));
        }
      }
    }
    expect(worst).toBeGreaterThan(2.5);
  });

  it("gives the landmass an irregular silhouette with peninsulas, not a rounded rectangle", () => {
    const xs = mainland.map(p => p[0]), ys = mainland.map(p => p[1]);
    const box = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    expect(Math.abs(polygonArea(mainland)) / box).toBeLessThan(0.78);
    // The Greywold cape reaches well past the western coast, and the Saltreach peninsula past the eastern.
    expect(Math.min(...xs)).toBeLessThan(-15);
    expect(Math.max(...xs)).toBeGreaterThan(108);
    expect(rings(art.land).length).toBe(7); // mainland plus six islands
  });

  it("runs rivers only along borders between linked provinces and out to the sea through an estuary", () => {
    expect(art.rivers.map(r => r.name)).toEqual(["Tallow", "Seravel"]);
    for (const river of art.rivers) {
      river.segments.forEach((segment, i) => {
        const points = parse(segment);
        const edge = art.edges.find(e => { const k = keys(parse(e.d)); return points.every(p => k.has(p.join(" "))); });
        expect(edge, `${river.name} segment ${i}`).toBeTruthy();
        expect(def(edge!.between[0]).adjacent).toContain(edge!.between[1]);
      });
      expect(river.mouth, river.name).not.toBeNull();
      const mouth = parse(river.mouth!.fill);
      expect(mouth.some(p => !insidePolygon(p, mainland)), river.name).toBe(true);
      // The mouth flares to the coast and only just passes it (the map clips it to the land there), rather
      // than a broad funnel reaching out to sea.
      for (const p of mouth) if (!insidePolygon(p, mainland)) expect(distanceToRing(p, mainland), `${river.name} ${p}`).toBeLessThan(2.5);
    }
  });

  it("keeps the settlement, standards and two-line names inside each province with room to spare", () => {
    for (const province of art.provinces) {
      const d: ProvinceDef = def(province.id);
      const poly = polygon(province.id);
      for (const anchor of layoutAnchors(d, province.centre)) {
        expect(insidePolygon(anchor, poly), `${province.id} ${anchor}`).toBe(true);
        expect(distanceToRing(anchor, poly), `${province.id} ${anchor}`).toBeGreaterThan(0.95);
      }
      // A lone standard stands beside the middle of the province, so the middle stays clickable.
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      const [mx, my] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      const [x0, y0, x1, y1] = tokenBox(province.centre);
      expect(mx > x0 && mx < x1 && my > y0 && my < y1, province.id).toBe(false);
    }
  });

  it("dresses the land and keeps the cartouche, compass, islands and sea names at sea inside a tight frame", () => {
    for (const province of art.provinces) {
      const terrain = def(province.id).terrain;
      if (terrain === "forest" || terrain === "mountains") expect(province.fill.split("Z").length - 1, province.id).toBeGreaterThanOrEqual(4);
      expect(province.ink.length, province.id).toBeGreaterThan(0);
    }
    const coast = rings(art.land).flat();
    const { x, y, w, h } = art.cartouche;
    expect(coast.filter(([px, py]) => px > x - 1 && px < x + w + 1 && py > y - 1 && py < y + h + 1)).toEqual([]);
    const [cx, cy] = art.compass.at;
    expect(coast.filter(([px, py]) => Math.hypot(px - cx, py - cy) < art.compass.r + 1)).toEqual([]);
    for (const label of art.seaLabels) {
      // Approximate text box (about half an em per character), turned with the label.
      const half = (label.text.length * label.size * 0.5) / 2, rise = label.size;
      const [hw, hh] = label.rotate ? [rise, half] : [half, rise];
      const [lx, ly] = label.at;
      expect(coast.filter(([px, py]) => Math.abs(px - lx) < hw && Math.abs(py - ly) < hh), label.text).toEqual([]);
    }
    const [vx, vy, vw, vh] = art.viewBox;
    for (const [px, py] of coast) {
      expect(px).toBeGreaterThan(vx + 1); expect(px).toBeLessThan(vx + vw - 1);
      expect(py).toBeGreaterThan(vy + 1); expect(py).toBeLessThan(vy + vh - 1);
    }
    // A frame no larger than about 160 x 125 keeps 2.9-unit names at 14px or more in a 1280 x 720 window.
    expect(vw).toBeLessThanOrEqual(160);
    expect(vh).toBeLessThanOrEqual(125);
  });
});
