// @vitest-environment node
import { describe, expect, it } from "vitest";
import { analyticBridge } from "./bridge";
import { resolveTurn } from "./campaign";
import { validateOrders } from "./orders";
import { army, fresh, withRelation } from "./test-fixtures";
import type { OrderSet } from "./types";

const reasons = (state: ReturnType<typeof fresh>, orders: OrderSet) =>
  validateOrders(state, orders).rejected.map(r => r.reason);

describe("illegal order rejection", () => {
  it("rejects orders for armies the nation does not own or that do not exist", () => {
    const state = fresh();
    expect(reasons(state, { valdoria: [{ type: "move", army: 1, path: ["highcairn"] }] })).toEqual(["not-owner"]);
    expect(reasons(state, { valdoria: [{ type: "disband", army: 3 }] })).toEqual(["not-owner"]);
    expect(reasons(state, { valdoria: [{ type: "move", army: 999, path: ["frostmere"] }] })).toEqual(["unknown-army"]);
  });

  it("checks adjacency, passage, movement points, contact stops and duplicates", () => {
    const state = fresh();
    expect(reasons(state, { valdoria: [{ type: "move", army: 10, path: ["frostmere"] }] })).toEqual(["not-adjacent"]);
    expect(reasons(state, { valdoria: [{ type: "move", army: 10, path: ["brennholt"] }] })).toEqual(["no-passage"]);
    expect(reasons(state, { valdoria: [{ type: "move", army: 10, path: ["valdheim", "frostmere"] }] })).toEqual(["insufficient-movement"]);
    expect(reasons(state, { valdoria: [{ type: "move", army: 10, path: ["greywold"] }] })).toEqual([]); // first step always allowed
    expect(reasons(state, { valdoria: [{ type: "move", army: 10, path: ["nowhere"] }] })).toEqual(["unknown-province"]);
    expect(reasons(state, { valdoria: [{ type: "move", army: 9, path: ["frostmere"] }, { type: "move", army: 9, path: ["ashford"] }] }))
      .toEqual(["duplicate-army-order"]);
    withRelation(state, "valdoria", "brenn", "war");
    expect(reasons(state, { valdoria: [{ type: "move", army: 9, path: ["ashford", "brennholt", "crossmere"] }] })).toEqual(["must-stop"]);
    expect(reasons(state, { valdoria: [{ type: "move", army: 9, path: ["ashford", "brennholt"] }] })).toEqual([]);
  });

  it("checks recruitment site, unit type and funds against the start-of-turn treasury", () => {
    const state = fresh();
    expect(reasons(state, { valdoria: [{ type: "recruit", province: "frostmere", kind: "line" }] })).toEqual(["no-city"]);
    expect(reasons(state, { valdoria: [{ type: "recruit", province: "brennholt", kind: "line" }] })).toEqual(["not-owner"]);
    expect(reasons(state, { valdoria: [{ type: "recruit", province: "valdheim", kind: "dragon" as never }] })).toEqual(["unknown-unit"]);
    expect(reasons(state, { valdoria: [{ type: "recruit", province: "valdheim", kind: "heavy" }] })).toEqual(["insufficient-funds"]);
    expect(reasons(state, { valdoria: [{ type: "recruit", province: "valdheim", kind: "line" }, { type: "recruit", province: "ashford", kind: "pike" }] }))
      .toEqual(["insufficient-funds"]);
  });

  it("rejects malformed orders, unknown order types, unknown nations and invalid diplomacy", () => {
    const state = fresh();
    const orders = { valdoria: [null, { type: 5 }, { type: "move", army: 9, path: "frostmere" }, { type: "teleport" },
      { type: "declareWar", target: "valdoria" }, { type: "proposePeace", target: "brenn" }, { type: "declareWar", target: "atlantis" }] };
    expect(reasons(state, orders as unknown as OrderSet))
      .toEqual(["malformed", "malformed", "malformed", "unknown-order", "self-target", "not-at-war", "unknown-nation"]);
    expect(reasons(state, { atlantis: [{ type: "disband", army: 1 }] })).toEqual(["unknown-nation"]);
    expect(reasons(state, { valdoria: "attack!" } as unknown as OrderSet)).toEqual(["malformed"]);
  });

  it("still executes a nation's legal orders and logs every rejection", () => {
    const state = fresh();
    const { state: next, rejected, events } = resolveTurn(state, {
      valdoria: [{ type: "move", army: 1, path: ["highcairn"] }, { type: "move", army: 9, path: ["frostmere"] }],
    }, analyticBridge);
    expect(rejected).toHaveLength(1);
    expect(events.filter(e => e.type === "rejected")).toHaveLength(1);
    expect(army(next, 9)?.location).toBe("frostmere");
    expect(army(next, 1)?.location).toBe("brennholt");
    expect(army(state, 9)?.location).toBe("valdheim"); // input untouched
  });

  it("an eliminated nation can no longer give orders", () => {
    const state = fresh();
    state.nations.find(n => n.id === "kesh")!.eliminated = true;
    expect(reasons(state, { kesh: [{ type: "move", army: 5, path: ["windrake"] }] })).toEqual(["unknown-nation"]);
  });
});
