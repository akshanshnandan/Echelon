import { describe, expect, it } from "vitest";
import { graphicsKey, graphicsModes, parseGraphicsMode, qualityOf, readGraphicsMode } from "./graphics";
import { qualityPresets } from "./types";

const store = (value: string | null) => ({ getItem: (key: string) => (key === graphicsKey ? value : null) });

describe("graphics setting", () => {
  it("parses modes and aliases", () => {
    expect(parseGraphicsMode("2D")).toBe("2d");
    expect(parseGraphicsMode("3d")).toBe("3d-medium");
    expect(parseGraphicsMode("3d-high")).toBe("3d-high");
    expect(parseGraphicsMode("ultra")).toBeUndefined();
    expect(parseGraphicsMode(null)).toBeUndefined();
  });

  it("defaults to the 2D tactical renderer", () => {
    expect(readGraphicsMode("", undefined, () => true)).toBe("2d");
    expect(readGraphicsMode("?renderer=nonsense", store(null), () => true)).toBe("2d");
  });

  it("uses the stored preference and lets the URL override it", () => {
    expect(readGraphicsMode("", store("3d-low"), () => true)).toBe("3d-low");
    expect(readGraphicsMode("?renderer=3d-high", store("3d-low"), () => true)).toBe("3d-high");
    expect(readGraphicsMode("?renderer=2d", store("3d-low"), () => true)).toBe("2d");
  });

  it("falls back to 2D without WebGL", () => {
    expect(readGraphicsMode("?renderer=3d-high", store("3d-low"), () => false)).toBe("2d");
    expect(readGraphicsMode("", store("3d-medium"), () => false)).toBe("2d");
  });

  it("every 3D mode maps to a quality preset with bounded effect budgets", () => {
    for (const { value } of graphicsModes) {
      const quality = qualityOf(value);
      if (value === "2d") { expect(quality).toBeUndefined(); continue; }
      const preset = qualityPresets[quality!];
      expect(preset).toBeDefined();
      expect(preset.smokeBudget).toBeGreaterThan(0);
      expect(preset.smokeBudget).toBeLessThanOrEqual(600);
    }
    expect(qualityPresets.low.smokeBudget).toBeLessThan(qualityPresets.high.smokeBudget);
  });
});
