import { describe, expect, it } from "vitest";
import { RibbonBatch } from "./overlays";

const flat = () => 0;
const positions = (batch: RibbonBatch, count: number) =>
  Array.from((batch.mesh.geometry.attributes.position.array as Float32Array).slice(0, count * 3));

describe("3D overlay ribbons", () => {
  it("lays a straight ribbon on the ground with the requested width", () => {
    const batch = new RibbonBatch(flat, 600);
    batch.begin();
    batch.polyline([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0.2, [1, 1, 1, 1]);
    const count = batch.end();
    expect(count).toBe(6);
    const zs = positions(batch, count).filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.2, 5);
  });

  it("scales line widths with the zoom factor so close views stay readable", () => {
    const batch = new RibbonBatch(flat, 600);
    batch.scale = 0.25;
    batch.begin();
    batch.polyline([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0.2, [1, 1, 1, 1]);
    const count = batch.end();
    const zs = positions(batch, count).filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.05, 5);
  });

  it("follows the relief and never exceeds its capacity", () => {
    const batch = new RibbonBatch((x) => x * 0.5, 30);
    batch.begin();
    batch.polyline([{ x: 0, y: 0 }, { x: 20, y: 0 }], 0.2, [1, 1, 1, 1]);
    const count = batch.end();
    expect(count).toBe(30);
    const p = positions(batch, count);
    for (let i = 0; i < count; i++) expect(p[i * 3 + 1]).toBeCloseTo(p[i * 3] * 0.5 + 0.07, 5);
  });

  it("skips the gaps of dashed lines", () => {
    const solid = new RibbonBatch(flat, 6000), dashed = new RibbonBatch(flat, 6000);
    solid.begin(); dashed.begin();
    solid.polyline([{ x: 0, y: 0 }, { x: 12, y: 0 }], 0.1, [1, 1, 1, 1]);
    dashed.polyline([{ x: 0, y: 0 }, { x: 12, y: 0 }], 0.1, [1, 1, 1, 1], false, [0.5, 0.5]);
    expect(dashed.end()).toBeLessThan(solid.end());
  });
});
