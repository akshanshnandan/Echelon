// @vitest-environment node
import { describe, expect, it } from "vitest";
import { direction, figureCap, figureCount, formationSlots, paletteFor, tileLevel } from "./soldiers";

describe("soldier figure budget", () => {
  it("keeps large armies cheaper and adds detail only when zoomed in", () => {
    expect(figureCap(4, 1, false)).toBe(12);
    expect(figureCap(15, 1, false)).toBe(10);
    expect(figureCap(25, 1, false)).toBe(8);
    expect(figureCap(25, 2.4, false)).toBe(14);
    expect(figureCap(25, 2.4, true)).toBe(6);
  });

  it("follows regiment strength without ever hiding a living regiment", () => {
    expect(figureCount(0, 120, 10)).toBe(0);
    expect(figureCount(1, 120, 10)).toBe(1);
    expect(figureCount(120, 120, 10)).toBe(10);
    expect(figureCount(500, 120, 10)).toBe(10);
    let previous = 0;
    for (let alive = 1; alive <= 120; alive++) {
      const count = figureCount(alive, 120, 10);
      expect(count).toBeGreaterThanOrEqual(previous);
      previous = count;
    }
  });
});

describe("formation slots", () => {
  const centred = (slots: { x: number; y: number }[]) => {
    const mean = slots.reduce((sum, slot) => ({ x: sum.x + slot.x, y: sum.y + slot.y }), { x: 0, y: 0 });
    return { x: mean.x / slots.length, y: mean.y / slots.length };
  };

  it("returns one slot per figure, centred on the regiment", () => {
    for (const layout of ["line", "column", "square"] as const)
      for (const count of [1, 5, 10, 18]) {
        const slots = formationSlots("line", layout, count);
        expect(slots).toHaveLength(count);
        const middle = centred(slots);
        // Every rank is centred along the front; complete blocks are centred both ways.
        if (layout !== "square") expect(Math.abs(middle.y)).toBeLessThan(1e-9);
        if ((layout !== "square" && (count === 10 || count === 18)) || (layout === "square" && count % 4 === 0)) {
          expect(Math.abs(middle.x)).toBeLessThan(1e-9);
          expect(Math.abs(middle.y)).toBeLessThan(1e-9);
        }
      }
    expect(formationSlots("line", "line", 0)).toEqual([]);
  });

  it("draws a line wider than it is deep and a column deeper than it is wide", () => {
    const extent = (slots: { x: number; y: number }[], axis: "x" | "y") =>
      Math.max(...slots.map(slot => slot[axis])) - Math.min(...slots.map(slot => slot[axis]));
    const line = formationSlots("line", "line", 10), column = formationSlots("line", "column", 10);
    expect(extent(line, "y")).toBeGreaterThan(extent(line, "x"));
    expect(extent(column, "x")).toBeGreaterThan(extent(column, "y"));
  });

  it("deepens rather than widens the line at close zoom", () => {
    const files = (count: number) => new Set(formationSlots("line", "line", count).map(slot => slot.y.toFixed(6))).size;
    expect(files(10)).toBe(5);
    expect(files(16)).toBe(6);
  });

  it("faces every side of a square outwards", () => {
    const square = formationSlots("line", "square", 8);
    for (const slot of square) {
      const outward = Math.atan2(slot.y, slot.x);
      const difference = Math.abs(Math.atan2(Math.sin(outward - slot.angle), Math.cos(outward - slot.angle)));
      expect(difference).toBeLessThan(Math.PI / 4 + 1e-9);
    }
  });

  it("puts the gun ahead of at most four crew", () => {
    const battery = formationSlots("field", "line", 10);
    expect(battery).toHaveLength(5);
    expect(battery.slice(1).every(crew => crew.x < battery[0].x)).toBe(true);
  });
});

describe("sprite helpers", () => {
  it("wraps facing angles into sixteen directions", () => {
    expect(direction(0)).toBe(0);
    expect(direction(Math.PI / 2)).toBe(4);
    expect(direction(-Math.PI / 8)).toBe(15);
    expect(direction(Math.PI * 2)).toBe(0);
    expect(direction(Math.PI * 4 + Math.PI)).toBe(8);
  });

  it("picks the smallest cached tile at least as large as needed", () => {
    expect(tileLevel(3)).toBe(16);
    expect(tileLevel(16)).toBe(16);
    expect(tileLevel(17)).toBe(24);
    expect(tileLevel(500)).toBe(128);
  });

  it("dresses the two armies in different coats with no red on the blue side", () => {
    const blue = paletteFor("blue"), red = paletteFor("red");
    expect(blue.coat).not.toBe(red.coat);
    for (const colour of [blue.coat, blue.cuff]) {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16));
      expect(r - Math.min(g, b)).toBeLessThan(40);
    }
  });
});
