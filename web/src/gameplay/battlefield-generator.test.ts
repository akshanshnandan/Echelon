import { describe, expect, it } from "vitest";
import { archetypes, generateBattlefield, validateBattlefield } from "./battlefield-generator";

describe("seeded battlefield generation", () => {
  it("repeats exactly and preserves mirrored opportunities", () => {
    const spec = { seed: 83427, archetype: "forest" as const };
    const patches = generateBattlefield(15, spec);
    expect(generateBattlefield(15, spec)).toEqual(patches);
    expect(generateBattlefield(15, { ...spec, seed: spec.seed + 1 })).not.toEqual(patches);
    for (let i = 1; i < patches.length; i += 2) {
      if (patches[i].kind === "road") continue;
      const opposite = patches.find(other => other !== patches[i] && other.kind === patches[i].kind &&
        Math.abs(other.x + patches[i].x - 152) < .001 && other.y === patches[i].y);
      if (i >= patches.length - 10) expect(opposite).toBeDefined();
    }
  });

  it("validates 1,000 development seeds per archetype and size without regeneration", () => {
    let failures = 0;
    for (let seed = 100; seed < 1100; seed++)
      for (const archetype of archetypes)
        for (const size of [4, 8, 15] as const)
          if (!validateBattlefield(size, { seed, archetype })) failures++;
    expect(failures).toBe(0);
    expect(validateBattlefield(4, { seed: -1, archetype: "plains" })).toBe(false);
  });
});
