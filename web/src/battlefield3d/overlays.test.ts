import { describe, expect, it } from "vitest";
import { RibbonBatch, eyeScale, groundPatch, plateBattleLimit, tintFade, tintFar, unitMarker } from "./overlays";
import { farBoostStart, farFigureBoost } from "./soldiers/presentation";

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

  it("narrows segments near a low camera and widens far ones (near-constant screen weight)", () => {
    const batch = new RibbonBatch(flat, 6000);
    batch.eye = { x: 0, y: -3, z: 1, reference: 50 };
    batch.begin();
    batch.polyline([{ x: -0.5, y: 0 }, { x: 0.5, y: 0 }], 1, [1, 1, 1, 1]);
    const near = positions(batch, batch.end()).filter((_, i) => i % 3 === 2);
    batch.begin();
    batch.polyline([{ x: -0.5, y: 60 }, { x: 0.5, y: 60 }], 1, [1, 1, 1, 1]);
    const far = positions(batch, batch.end()).filter((_, i) => i % 3 === 2);
    const width = (zs: number[]) => Math.max(...zs) - Math.min(...zs);
    expect(width(near)).toBeCloseTo(Math.hypot(3, 1) / 50, 4);
    expect(width(far)).toBeCloseTo(Math.hypot(63, 1) / 50, 4);
    expect(eyeScale({ x: 0, y: 0, z: 0, reference: 10 }, 0, 0, flat)).toBe(0.04);
    expect(eyeScale({ x: 0, y: 0, z: 0, reference: 10 }, 100, 0, flat)).toBe(1.4);
  });

  it("fades regiment side tints out at close range so ranks are not sat on a pale plate", () => {
    expect(tintFade(10)).toBe(0);
    expect(tintFade(50)).toBe(1);
    let previous = 0;
    for (let d = 10; d <= 50; d += 2) { const f = tintFade(d); expect(f).toBeGreaterThanOrEqual(previous); previous = f; }
    expect(tintFade(30)).toBeGreaterThan(0.2);
    expect(tintFade(30)).toBeLessThan(0.8);
  });

  it("feathers the deployment wash to transparent at its border (no hard plate edge)", () => {
    const patch = groundPatch(flat, (u, v) => ({ x: u * 10, y: v * 20 }), 4, 8, "#8acce4", .13, true);
    const pos = patch.geometry.getAttribute("position"), col = patch.geometry.getAttribute("color");
    expect(col.itemSize).toBe(4);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), border = x === 0 || x === 10 || z === 0 || z === 20;
      expect(col.getW(i)).toBe(border ? 0 : 1);
    }
    expect(groundPatch(flat, (u, v) => ({ x: u, y: v }), 2, 2, "#fff", .1).geometry.getAttribute("color")).toBeUndefined();
  });

  it("keeps real formations as the wide-zoom read: plates in small battles, glyphs only in big ones", () => {
    expect(unitMarker(16, 30, false)).toBe("none");
    expect(unitMarker(16, 30, true)).toBe("glyph");
    expect(unitMarker(16, 8, false)).toBe("plate");
    expect(unitMarker(plateBattleLimit, 8, true)).toBe("plate");
    expect(unitMarker(50, 8, false)).toBe("glyph");
    // Far tint strengthens only well beyond the fade-in range, and is bounded.
    expect(tintFar(45)).toBe(0);
    expect(tintFar(90)).toBeCloseTo(.5, 5);
    expect(tintFar(400)).toBe(1);
  });

  it("enlarges only figures beyond close range, smoothly and by at most 1.6x", () => {
    expect(farFigureBoost(0)).toBe(1);
    expect(farFigureBoost(farBoostStart)).toBe(1);
    // About 1.3x at the opening command view's distance (M-A4), so soldiers read at default zoom.
    expect(farFigureBoost(30)).toBeGreaterThan(1.25);
    expect(farFigureBoost(30)).toBeLessThan(1.4);
    expect(farFigureBoost(1000)).toBeCloseTo(1.6, 6);
    let previous = 1;
    for (let d = 0; d <= 160; d += 2) {
      const boost = farFigureBoost(d);
      expect(boost).toBeGreaterThanOrEqual(previous);
      expect(boost - previous).toBeLessThan(.06);
      previous = boost;
    }
  });
});
