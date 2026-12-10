// @vitest-environment node
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fiveCrowns, type ProvinceDef } from "../campaign";
import committed from "./five-crowns-art.json";
import type { Point } from "./geometry";
import { generateMapArt, insidePolygon, layoutAnchors, mapArtFor } from "./mapArt";

const art = generateMapArt(fiveCrowns);
const parse = (d: string): Point[] => d.replace(/^M/, "").replace(/Z$/, "").split("L").map(p => p.split(" ").map(Number) as Point);
const polygon = (id: string) => parse(art.provinces.find(p => p.id === id)!.d);
const keys = (points: Point[]) => new Set(points.map(p => p.join(" ")));
const def = (id: string) => fiveCrowns.provinces.find(p => p.id === id)!;

describe("campaign map art", () => {
  it("is deterministic and the committed five-crowns-art.json is exactly the generator's output", () => {
    expect(generateMapArt(fiveCrowns)).toEqual(art);
    if (process.env.CAMPAIGN_ART_WRITE === "1") {
      writeFileSync(new URL("./five-crowns-art.json", import.meta.url), `${JSON.stringify(art)}\n`);
      return;
    }
    expect(committed).toEqual(JSON.parse(JSON.stringify(art)));
    expect(mapArtFor(fiveCrowns)).toEqual(committed);
  });

  it("draws a border exactly between the pairs the core links, and a ridge on every other contact", () => {
    const sets = new Map(fiveCrowns.provinces.map(p => [p.id, keys(polygon(p.id))]));
    const barrierPairs = new Set(art.barriers.map(b => [...b.between].sort().join("|")));
    for (const a of fiveCrowns.provinces) {
      for (const b of fiveCrowns.provinces) {
        if (a.id >= b.id) continue;
        const shared = [...sets.get(a.id)!].filter(p => sets.get(b.id)!.has(p)).length;
        const pair = `${a.id}|${b.id}`;
        if (a.adjacent.includes(b.id)) expect(shared, pair).toBeGreaterThanOrEqual(5);
        else if (shared >= 2) expect(barrierPairs.has(pair), `${pair} touches without a link`).toBe(true);
        else expect(shared, pair).toBeLessThanOrEqual(1); // diagonal neighbours meet at a single point at most
      }
    }
    expect([...barrierPairs].sort()).toEqual(["duskwater|gullcrest", "highcairn|kesharn", "morrow|thalardent"]);
    for (const barrier of art.barriers) expect(barrier.ridge.length).toBeGreaterThan(100);
  });

  it("has organic outlines rather than lattice squares", () => {
    for (const province of fiveCrowns.provinces) {
      const points = polygon(province.id);
      expect(points.length).toBeGreaterThanOrEqual(48);
      const straight = points.filter((p, i) => { const q = points[(i + 1) % points.length]; return p[0] === q[0] || p[1] === q[1]; }).length;
      expect(straight / points.length).toBeLessThan(0.1);
    }
  });

  it("runs rivers only along borders between linked provinces and out to the sea", () => {
    expect(art.rivers.map(r => r.name)).toEqual(["Tallow", "Seravel"]);
    const land = parse(art.land.split("Z")[0]);
    for (const river of art.rivers) {
      river.segments.forEach((segment, i) => {
        const points = parse(segment);
        const onBorder = i === river.segments.length - 1 ? points.slice(0, -1) : points;
        const edge = art.edges.find(e => { const k = keys(parse(e.d)); return onBorder.every(p => k.has(p.join(" "))); });
        expect(edge, `${river.name} segment ${i}`).toBeTruthy();
        expect(def(edge!.between[0]).adjacent).toContain(edge!.between[1]);
        if (i === river.segments.length - 1) expect(insidePolygon(points[points.length - 1], land)).toBe(false);
      });
    }
  });

  it("keeps the centre, settlement, army standards and name label inside each province", () => {
    for (const province of art.provinces) {
      const d: ProvinceDef = def(province.id);
      const poly = polygon(province.id);
      for (const anchor of layoutAnchors(d, province.centre)) expect(insidePolygon(anchor, poly), `${province.id} ${anchor}`).toBe(true);
    }
  });

  it("dresses forests and mountains with stipple and keeps the cartouche, compass and sea names at sea", () => {
    for (const province of art.provinces) {
      const terrain = def(province.id).terrain;
      if (terrain === "forest" || terrain === "mountains") expect(province.fill.split("Z").length - 1, province.id).toBeGreaterThanOrEqual(4);
      expect(province.ink.length, province.id).toBeGreaterThan(0);
    }
    const coast = art.land.split("Z").filter(Boolean).flatMap(parse);
    const { x, y, w, h } = art.cartouche;
    expect(coast.filter(([px, py]) => px > x && px < x + w && py > y && py < y + h)).toEqual([]);
    const [cx, cy] = art.compass.at;
    expect(coast.filter(([px, py]) => Math.hypot(px - cx, py - cy) < art.compass.r + 1)).toEqual([]);
    const land = parse(art.land.split("Z")[0]);
    for (const label of art.seaLabels) expect(insidePolygon(label.at, land), label.text).toBe(false);
    const [vx, vy, vw, vh] = art.viewBox;
    for (const [px, py] of coast) {
      expect(px).toBeGreaterThan(vx + 1); expect(px).toBeLessThan(vx + vw - 1);
      expect(py).toBeGreaterThan(vy + 1); expect(py).toBeLessThan(vy + vh - 1);
    }
  });
});
