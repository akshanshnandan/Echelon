// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { budgetFor, type UnitKind } from "./catalog";
import type { Setup, Unit } from "./field";
import { FieldV5 } from "./field-v5";
import { FieldV6 } from "./field-v6";
import { RegimentInspection, regimentName } from "./BattleHud";
import { inspectUnit, v5Family } from "./rules-v3";
import { rulesV2 } from "./rules-v2";
import { version4 } from "./rules-v4";
import { stableMovement, version5 } from "./rules-v5";
import { version6 } from "./rules-v6";

const blue: UnitKind[] = ["archer", "line", "line", "heavy", "field", "light", "line", "pike"];
const setup: Setup = { size: 8, map: "crossroads", budget: budgetFor(8), difficulty: "Officer", movement: stableMovement,
  blue, red: ["line", "line", "pike", "archer", "light", "heavy", "field", "line"],
  blueFaction: "britain", blueSpecial: ["rifles", null, null, null, null, null, null, null] };

const rifles = (units: readonly Unit[]) => units.find(unit => (unit as { special?: string }).special === "rifles")!;
const markup = (unit: Unit, frame: FieldV5["frame"], ruleset: typeof version5 | typeof version6) =>
  renderToStaticMarkup(createElement(RegimentInspection, { unit, frame, size: 8, map: "crossroads", ruleset }));

describe("ruleset-aware regiment inspection (M-B2)", () => {
  it("treats v6 as part of the v5 family and nothing else", () => {
    expect(v5Family(version5)).toBe(true);
    expect(v5Family(version6)).toBe(true);
    expect(v5Family(version4)).toBe(false);
  });

  it("shows a v6 regiment's faction, special name and formation, which v5 inspection already showed", () => {
    const v6 = new FieldV6(setup);
    const unit = rifles(v6.frame.units);
    expect(regimentName(unit, version6)).toBe("Rifle infantry");
    const html = markup(unit, v6.frame, version6);
    expect(html).toContain("Rifle infantry");
    expect(html).toContain("Britain");
    expect(markup(v6.frame.units[1], v6.frame, version6)).toContain("formation");
  });

  it("reports the range each ruleset actually uses: advertised in v6, the base kind's in v5", () => {
    const v5 = new FieldV5(setup), v6 = new FieldV6(setup);
    const base = rulesV2.archer.range;
    expect(base).not.toBe(21);
    expect(inspectUnit(rifles(v6.frame.units), version6, 0).maximumRange).toBe(21);
    expect(inspectUnit(rifles(v5.frame.units), version5, 0).maximumRange).toBe(base);
    // The panel matches the range ring and the simulation (before M-B2 the v5 panel showed 21).
    expect(markup(rifles(v6.frame.units), v6.frame, version6)).toContain("21 range");
    expect(markup(rifles(v5.frame.units), v5.frame, version5)).toContain(`${base} range`);
  });
});
