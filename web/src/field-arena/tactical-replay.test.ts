// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { reproduceTactical, generateTactical } from "./tactical-replay";

const source = JSON.parse(readFileSync(new URL("../../../docs/phase35c-trailer/tactical-source.json", import.meta.url), "utf8"));

describe("integrated tactical recording", () => {
  it("reconstructs the complete stable-movement match with formations and recorded impacts", { timeout: 30_000 }, () => {
    const { recording, frames } = reproduceTactical(source);
    expect(recording.setup.movement).toBe("stable-v1");
    expect(frames).toHaveLength(recording.final.tick + 1);
    expect(frames[0].units).toHaveLength(30);
    expect(frames.some(frame => frame.units.some(unit => "pendingFormation" in unit && unit.pendingFormation))).toBe(true);
    expect(recording.events.some(event => event.type === "charge_hit")).toBe(true);
    expect(recording.events.some(event => event.type === "bayonet_hit")).toBe(true);
  });

  it("rejects an archived solver and a changed digest", { timeout: 30_000 }, () => {
    expect(() => generateTactical({ ...source.setup, movement: undefined }, source.actions)).toThrow(/Invalid tactical/);
    expect(() => reproduceTactical({ ...source, digest: "0".repeat(64) })).toThrow(/digest/);
  });
});
