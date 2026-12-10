import { describe, expect, it } from "vitest";
import { createSky, defaultSunDirection, skyPalette, skyPalettes } from "./sky";
import { qualityPresets } from "../types";

describe("sky lighting moods", () => {
  it("defaults to a low golden-hour sun that is lower and warmer than the day mood", () => {
    expect(skyPalette).toBe(skyPalettes.golden);
    const golden = defaultSunDirection(), day = defaultSunDirection("day");
    expect(golden.length()).toBeCloseTo(1, 6);
    expect(day.length()).toBeCloseTo(1, 6);
    expect(golden.y).toBeLessThan(day.y);
    // Above the horizon but low enough for long raking shadows (10-25 degrees).
    const elevation = Math.asin(golden.y) * 180 / Math.PI;
    expect(elevation).toBeGreaterThan(10);
    expect(elevation).toBeLessThan(25);
    expect(skyPalettes.golden.sunIntensity).toBeGreaterThan(skyPalettes.golden.ambientIntensity);
  });

  it("exposes the palette's lights on the created sky", () => {
    const sky = createSky(qualityPresets.high);
    expect(sky.mood).toBe("golden");
    expect(sky.sunIntensity).toBe(skyPalettes.golden.sunIntensity);
    expect(sky.sunDirection.equals(defaultSunDirection())).toBe(true);
    sky.dispose();
    const day = createSky(qualityPresets.low, "day");
    expect(day.ambientIntensity).toBe(skyPalettes.day.ambientIntensity);
    day.dispose();
  });
});
