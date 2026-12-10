import { describe, expect, it } from "vitest";
import { smokeAtlasPixels } from "./textures";
import { smokeVariant } from "./index";

const cell = 32;
const width = cell * 2;
const alphaAt = (data: Uint8Array, x: number, y: number) => data[(y * width + x) * 4 + 3];

describe("wispy smoke atlas", () => {
  const data = smokeAtlasPixels(cell);

  it("is deterministic", () => {
    expect(Array.from(smokeAtlasPixels(cell))).toEqual(Array.from(data));
  });

  it("has four distinct variants, each normalised to the same peak", () => {
    const cells = [0, 1, 2, 3].map((v) => {
      const ox = (v % 2) * cell, oy = Math.floor(v / 2) * cell, values: number[] = [];
      for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) values.push(alphaAt(data, ox + x, oy + y));
      return values;
    });
    for (const values of cells) {
      expect(Math.max(...values)).toBeGreaterThanOrEqual(240);
      expect(Math.max(...values)).toBeLessThanOrEqual(243);
      // Wispy, not a solid disc: a good share of the cell is clear and the cover varies.
      expect(values.filter((a) => a === 0).length).toBeGreaterThan(values.length * 0.2);
    }
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
      const differing = cells[a].filter((value, i) => Math.abs(value - cells[b][i]) > 24).length;
      expect(differing).toBeGreaterThan(cell * cell * 0.1);
    }
  });

  it("is fully transparent along every cell border so mipmaps never bleed between variants", () => {
    for (let i = 0; i < width; i++) {
      for (const edge of [0, cell - 1, cell, width - 1]) {
        expect(alphaAt(data, i, edge)).toBe(0);
        expect(alphaAt(data, edge, i)).toBe(0);
      }
    }
  });

  it("picks a stable variant per puff and uses all four", () => {
    const seen = new Set<number>();
    for (let event = 0; event < 64; event++) {
      const puff = { event, birth: event * 3, x: event * 0.37 };
      const v = smokeVariant(puff);
      expect(v).toBe(smokeVariant({ ...puff }));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(4);
      seen.add(v);
    }
    expect(seen.size).toBe(4);
  });
});
