// @vitest-environment node
import { describe, expect, it } from "vitest";
import { archetypes } from "./battlefield-generator";
import { patches, type Patch } from "./terrain";
import { insidePatch, roadBand } from "./terrain-art";

const sizes = [4, 8, 15, 25] as const;
const wobbles = [[], [0], [0.4, 2.1, 5.3], Array.from({ length: 9 }, (_, i) => i * 0.77)];

function roads() {
  const found: Patch[] = [];
  for (const size of sizes) {
    for (const map of ["crossroads", "orchard"] as const) found.push(...patches(size, map).filter(patch => patch.kind === "road"));
    for (const archetype of archetypes)
      for (let seed = 100; seed < 120; seed++)
        try {
          found.push(...patches(size, "crossroads", { seed, archetype }).filter(patch => patch.kind === "road"));
        } catch { /* some archetypes do not support every size */ }
  }
  return found;
}

describe("road art", () => {
  const all = roads();

  it("covers fixed and generated roads", () => {
    expect(all.length).toBeGreaterThan(16);
  });

  it("never paints a road outside its authoritative ellipse", () => {
    let outside = 0, checked = 0;
    for (const patch of all)
      for (const wobble of wobbles) {
        const band = roadBand(patch, wobble);
        for (const point of [...band.left, ...band.right, ...band.centre]) {
          checked++;
          if (!insidePatch(patch, point, 1e-6)) outside++;
        }
      }
    expect(checked).toBeGreaterThan(1000);
    expect(outside).toBe(0);
  });

  it("runs along the long axis and is deterministic", () => {
    let mismatched = 0;
    for (const patch of all) {
      const band = roadBand(patch, [1.2, 3.4]);
      const again = roadBand(patch, [1.2, 3.4]);
      const middle = band.left.length >> 1;
      const width = Math.hypot(band.left[middle].x - band.right[middle].x, band.left[middle].y - band.right[middle].y);
      if (band.vertical !== patch.ry > patch.rx || band.left.length !== 65 || width <= 0 ||
        JSON.stringify(again) !== JSON.stringify(band)) mismatched++;
    }
    expect(mismatched).toBe(0);
  });

  it("detects points outside a patch", () => {
    const patch: Patch = { x: 0, y: 0, rx: 4, ry: 2, kind: "road" };
    expect(insidePatch(patch, { x: 4, y: 0 })).toBe(true);
    expect(insidePatch(patch, { x: 3.9, y: 1.5 })).toBe(false);
  });
});
