// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hideIntent } from "./rooms";
import type { Event, Frame } from "../gameplay/field";

// field-v5 emits `charge_failed` with the target when a charge approach is aborted (cavalry
// reaching woods/marsh) or the launch is refused. Neither was ever visible on the field, so
// the opponent must not learn the intended target from the failure (verifier-2 #251 obs. a).
describe("hideIntent strips aborted-charge targets", () => {
  const frame = () => ({ units: [
    { id: 1, side: "blue", orders: [], chargeApproachTarget: null },
    { id: 2, side: "red", orders: [{ point: { x: 1, y: 1 } }], chargeApproachTarget: 1 },
  ] }) as unknown as Frame;
  const events = (): Event[] => [
    { id: 1, tick: 5, type: "charge_failed", unit: 2, target: 1 },
    { id: 2, tick: 5, type: "charge_failed", unit: 1, target: 2 },
    { id: 3, tick: 6, type: "charge_failed", unit: 2 },
    { id: 4, tick: 7, type: "charge", unit: 2, target: 1 },
    { id: 5, tick: 8, type: "charge_hit", unit: 2, target: 1 },
  ];

  it("hides the enemy's failed-charge target but keeps the viewer's own and launched ones", () => {
    const seen = events();
    hideIntent(frame(), "blue", seen);
    expect(seen[0]).toEqual({ id: 1, tick: 5, type: "charge_failed", unit: 2 });
    expect(seen[1]).toMatchObject({ unit: 1, target: 2 });
    expect(seen[2]).toEqual({ id: 3, tick: 6, type: "charge_failed", unit: 2 });
    expect(seen[3]).toMatchObject({ type: "charge", target: 1 });
    expect(seen[4]).toMatchObject({ type: "charge_hit", target: 1 });
  });

  it("is symmetric for the other seat", () => {
    const seen = events();
    hideIntent(frame(), "red", seen);
    expect(seen[0]).toMatchObject({ unit: 2, target: 1 });
    expect(seen[1]).toEqual({ id: 2, tick: 5, type: "charge_failed", unit: 1 });
  });
});
