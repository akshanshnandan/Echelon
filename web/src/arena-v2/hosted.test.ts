// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hostedScenario, thinFrames } from "./hosted";
import type { Frame } from "../gameplay/field";

describe("hosted Arena boundaries", () => {
  it("admits only bounded built-in development matches", () => {
    expect(hostedScenario({ seed: 1000, size: 4, map: "crossroads", blue: "balanced", red: "maneuver" }))
      .toMatchObject({ cadence: 10, swapped: false });
    for (const change of [{ size: 15 }, { seed: 81001 }, { blue: "uploaded" }, { map: "unknown" }])
      expect(() => hostedScenario({ seed: 1000, size: 4, map: "crossroads", blue: "balanced", red: "maneuver", ...change }))
        .toThrow(/Unsupported/);
  });

  it("retains the final authoritative frame when thinning", () => {
    const frames = Array.from({ length: 8 }, (_, tick) => ({ tick } as Frame));
    expect(thinFrames(frames).map(frame => frame.tick)).toEqual([0, 3, 6, 7]);
  });
});
