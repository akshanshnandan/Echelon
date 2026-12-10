// @vitest-environment node
import { describe, expect, it } from "vitest";
import { budgetFor, draft } from "./catalog";
import type { Action } from "./field";
import { explainAction } from "./order-feedback";
import { infantryFormation } from "./rules-v4";
import { stableMovement, version5 } from "./rules-v5";
import { Session } from "./session";
import { patches } from "./terrain";

function session(begin = true) {
  const value = new Session({ size: 8, map: "crossroads", budget: budgetFor(8), difficulty: "Officer", movement: stableMovement,
    blue: draft("Vanguard", 8), red: draft("Bulwark", 8) }, version5);
  if (begin) expect(value.issue({ type: "begin" })).toBe(true);
  return value;
}
const context = (value: Session) => ({ frame: value.field.frame, side: "blue" as const, size: 8 as const, ground: patches(8, "crossroads") });
const blueIds = (value: Session) => value.field.frame.units.filter(unit => unit.side === "blue").map(unit => unit.id);

describe("single-player order explanation (M-B2)", () => {
  it("restricts a mixed formation change to line infantry, explains the rest, and the engine accepts it", () => {
    const value = session();
    const ids = blueIds(value);
    const infantry = value.field.frame.units.filter(unit => ids.includes(unit.id) && infantryFormation(unit)).map(unit => unit.id);
    expect(infantry.length).toBeGreaterThan(0);
    expect(infantry.length).toBeLessThan(ids.length);
    const explained = explainAction({ type: "formation", ids, formation: "square" } as Action, context(value));
    expect(explained.action).toMatchObject({ type: "formation", ids: infantry });
    expect(explained.message).toContain(`Formation change: ${infantry.length} of ${ids.length} regiments.`);
    expect(explained.message).toContain("not line or elite infantry");
    expect(value.issue(explained.action!)).toBe(true);
  });

  it("says why nothing happened instead of a generic refusal", () => {
    const value = session();
    const ids = blueIds(value);
    const rally = explainAction({ type: "rally", ids } as Action, context(value));
    expect(rally.action).toBeNull();
    expect(rally.message).toBe(`Rally refused. ${ids.length} are not routing.`);
    const outside = explainAction({ type: "order", ids, point: { x: -5, y: 3 } } as Action, context(value));
    expect(outside.action).toBeNull();
    expect(outside.message).toBe("That point is outside the battlefield.");
  });

  it("names a single regiment with the supplied labeller", () => {
    const value = session();
    const [first] = blueIds(value);
    const explained = explainAction({ type: "rally", ids: [first] } as Action, context(value), () => "The 1st Foot");
    expect(explained.message).toBe("Rally refused. The 1st Foot is not routing.");
  });

  it("passes deployment, begin and fully valid orders through untouched", () => {
    const deploying = session(false);
    const deploy = { type: "deploy", ids: [0], point: { x: 10, y: 10 } } as Action;
    expect(explainAction(deploy, context(deploying))).toEqual({ action: deploy, message: "" });
    const begin = { type: "begin" } as Action;
    expect(explainAction(begin, context(deploying))).toEqual({ action: begin, message: "" });
    const value = session();
    const hold = { type: "hold", ids: blueIds(value) } as Action;
    expect(explainAction(hold, context(value))).toEqual({ action: hold, message: "" });
  });
});
