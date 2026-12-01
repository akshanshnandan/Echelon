import { describe, expect, it } from "vitest";
import { catalog } from "./catalog";
import { Field } from "./field";
import { inspectUnit, formationId, legalArmyV3, validSetupForVersion, validSetupV3, version3 } from "./rules-v3";

describe("Field v3 interface contract", () => {
  it("accepts underfilled asymmetric legal armies with dense stable IDs", () => {
    expect(legalArmyV3(["line"], 8, 920)).toBe(true);
    expect(legalArmyV3([], 8, 920)).toBe(false);
    expect(legalArmyV3(["field", "siege", "field"], 8, 920)).toBe(false);
    const setup = { size: 8 as const, budget: 920, difficulty: "Cadet" as const,
      blue: ["line"] as (keyof typeof catalog)[], red: ["pike", "light"] as (keyof typeof catalog)[] };
    expect(validSetupV3(setup)).toBe(true);
    expect(validSetupForVersion(setup, version3)).toBe(true);
    expect(validSetupForVersion(setup, "field-command-v2")).toBe(false);
    expect([formationId("blue", 0, 1), formationId("red", 0, 1), formationId("red", 1, 1)])
      .toEqual([0, 1, 2]);
  });

  it("does not invent historical tactical fields", () => {
    const field = new Field({ size: 4, budget: 460, difficulty: "Cadet",
      blue: ["line", "pike", "archer", "light"], red: ["line", "pike", "archer", "light"] });
    const detail = inspectUnit(field.frame.units[0], "field-command-v1", 0);
    expect(detail.stamina).toBeNull();
    expect(detail.activity).toBeNull();
    expect(detail.chargeReady).toBeNull();
    expect(Object.isFrozen(detail)).toBe(true);
    expect(version3).toBe("field-command-v3");
  });
});
