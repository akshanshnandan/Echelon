// @vitest-environment node
import { describe, expect, it } from "vitest";
import { analyticBridge } from "./bridge";
import { resolveTurn } from "./campaign";
import { acceptsAlliance, acceptsPeace, diplomacyProblem } from "./diplomacy";
import { validateOrders } from "./orders";
import { army, fresh, placeArmy, withRelation } from "./test-fixtures";
import { nationStrength, relation, relationEntry } from "./world";
import type { CampaignState, OrderSet } from "./types";

const turn = (state: CampaignState, orders: OrderSet = {}) => resolveTurn(state, orders, analyticBridge);
const types = (result: ReturnType<typeof turn>) => result.events.map(e => e.type);
/** Removes Brenn's second army, so Brenn is no longer stronger than every other crown. */
const weakenBrenn = (state: CampaignState) => {
  state.armies = state.armies.filter(a => a.id !== 2);
  return state;
};

describe("diplomatic transitions", () => {
  it("allows only the documented transitions", () => {
    const state = fresh();
    expect(diplomacyProblem(state, "brenn", { type: "declareWar", target: "kesh" })).toBeNull();
    expect(diplomacyProblem(state, "brenn", { type: "proposePeace", target: "kesh" })).toBe("not-at-war");
    expect(diplomacyProblem(state, "brenn", { type: "breakAlliance", target: "kesh" })).toBe("not-allied");
    expect(diplomacyProblem(state, "brenn", { type: "declareWar", target: "brenn" })).toBe("self-target");
    expect(diplomacyProblem(state, "brenn", { type: "declareWar", target: "atlantis" })).toBe("unknown-nation");
    withRelation(state, "brenn", "kesh", "war");
    expect(diplomacyProblem(state, "brenn", { type: "declareWar", target: "kesh" })).toBe("already-at-war");
    expect(diplomacyProblem(state, "kesh", { type: "proposeAlliance", target: "brenn" })).toBe("at-war");
    withRelation(state, "brenn", "valdoria", "alliance");
    expect(diplomacyProblem(state, "brenn", { type: "declareWar", target: "valdoria" })).toBe("allied");
    expect(diplomacyProblem(state, "brenn", { type: "proposeAlliance", target: "valdoria" })).toBe("already-allied");
    withRelation(state, "brenn", "thalor", "truce");
    expect(diplomacyProblem(state, "brenn", { type: "declareWar", target: "thalor" })).toBe("truce-active");
    expect(diplomacyProblem(state, "thalor", { type: "proposeAlliance", target: "brenn" })).toBe("truce-active");
    // The validator rejects the same orders before the turn resolves.
    expect(validateOrders(state, { brenn: [{ type: "declareWar", target: "valdoria" }] }).rejected.map(r => r.reason)).toEqual(["allied"]);
  });

  it("declares war through a turn and logs it", () => {
    const result = turn(fresh(), { kesh: [{ type: "declareWar", target: "corvane" }] });
    expect(relation(result.state, "corvane", "kesh")).toBe("war");
    expect(relationEntry(result.state, "kesh", "corvane")?.since).toBe(1);
    expect(types(result)).toContain("war-declared");
  });

  it("drops a second order that a first order in the same turn made obsolete", () => {
    // Both declare war on each other: the first one in seeded order applies, the other is superseded.
    const result = turn(fresh(), { kesh: [{ type: "declareWar", target: "corvane" }], corvane: [{ type: "declareWar", target: "kesh" }] });
    expect(relation(result.state, "corvane", "kesh")).toBe("war");
    expect(types(result).filter(t => t === "war-declared")).toHaveLength(1);
    expect(types(result).filter(t => t === "superseded")).toHaveLength(1);
  });
});

describe("peace and truces", () => {
  it("accepts peace when the target is not clearly winning and refuses when it is", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    expect(nationStrength(state, "brenn") * 4).toBeLessThanOrEqual(nationStrength(state, "valdoria") * 5);
    expect(acceptsPeace(state, "brenn", "valdoria")).toBe(true);
    placeArmy(state, "brenn", "crossmere", ["line", "line", "line", "line", "pike", "pike"]);
    expect(acceptsPeace(state, "brenn", "valdoria")).toBe(false);
    const refused = turn(state, { valdoria: [{ type: "proposePeace", target: "brenn" }] });
    expect(types(refused)).toContain("peace-refused");
    expect(relation(refused.state, "valdoria", "brenn")).toBe("war");
    // Mutual proposals are always accepted, whatever the balance of strength.
    const mutual = turn(state, { valdoria: [{ type: "proposePeace", target: "brenn" }], brenn: [{ type: "proposePeace", target: "valdoria" }] });
    expect(relation(mutual.state, "valdoria", "brenn")).toBe("truce");
  });

  it("accepts peace after twelve turns of war or when the target has no army", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    placeArmy(state, "brenn", "crossmere", ["line", "line", "line", "line", "pike", "pike"]);
    expect(acceptsPeace(state, "brenn", "valdoria")).toBe(false);
    state.turn = 13;
    expect(acceptsPeace(state, "brenn", "valdoria")).toBe(true);
    state.turn = 2;
    state.armies = state.armies.filter(a => a.owner !== "brenn");
    expect(acceptsPeace(state, "brenn", "valdoria")).toBe(true);
  });

  it("turns accepted peace into a truce that blocks war and then expires to peace", () => {
    let state = withRelation(fresh(), "valdoria", "brenn", "war");
    let result = turn(state, { valdoria: [{ type: "proposePeace", target: "brenn" }] });
    expect(types(result)).toContain("peace-signed");
    state = result.state;
    expect(relationEntry(state, "brenn", "valdoria")).toMatchObject({ state: "truce", since: 1, until: 6 });
    // Declaring war during the truce is rejected.
    result = turn(state, { brenn: [{ type: "declareWar", target: "valdoria" }] });
    expect(result.rejected.map(r => r.reason)).toEqual(["truce-active"]);
    state = result.state;
    while (state.turn <= 6) state = turn(state).state;
    expect(relation(state, "brenn", "valdoria")).toBe("truce");
    result = turn(state);
    expect(types(result)).toContain("truce-expired");
    expect(relationEntry(result.state, "brenn", "valdoria")).toMatchObject({ state: "peace", since: 7, until: null });
  });

  it("sends armies home from the other side's land when peace is signed", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const raider = placeArmy(state, "valdoria", "tallow", ["light"]);
    const result = turn(state, { valdoria: [{ type: "proposePeace", target: "brenn" }] });
    expect(army(result.state, raider.id)?.location).toBe("ashford");
    expect(types(result)).toContain("withdrawn");
  });
});

describe("alliances", () => {
  it("accepts an alliance against a shared enemy", () => {
    const state = weakenBrenn(fresh());
    withRelation(state, "valdoria", "corvane", "war");
    withRelation(state, "thalor", "corvane", "war");
    expect(acceptsAlliance(state, "thalor", "valdoria")).toBe(true);
    const result = turn(state, { valdoria: [{ type: "proposeAlliance", target: "thalor" }] });
    expect(relation(result.state, "valdoria", "thalor")).toBe("alliance");
    expect(types(result)).toContain("alliance-formed");
  });

  it("accepts an alliance against a stronger common neighbour and refuses without one", () => {
    const state = fresh();
    // Brenn borders both and is stronger than either.
    expect(acceptsAlliance(state, "thalor", "valdoria")).toBe(true);
    weakenBrenn(state);
    expect(nationStrength(state, "brenn")).toBeLessThanOrEqual(Math.max(nationStrength(state, "thalor"), nationStrength(state, "valdoria")));
    expect(acceptsAlliance(state, "thalor", "valdoria")).toBe(false);
    const refused = turn(state, { valdoria: [{ type: "proposeAlliance", target: "thalor" }] });
    expect(types(refused)).toContain("alliance-refused");
    expect(relation(refused.state, "valdoria", "thalor")).toBe("peace");
    // Mutual proposals are always accepted.
    const mutual = turn(state, { valdoria: [{ type: "proposeAlliance", target: "thalor" }], thalor: [{ type: "proposeAlliance", target: "valdoria" }] });
    expect(relation(mutual.state, "valdoria", "thalor")).toBe("alliance");
  });

  it("refuses an alliance with a nation at war with one of its allies", () => {
    const state = weakenBrenn(fresh());
    withRelation(state, "valdoria", "corvane", "war");
    withRelation(state, "thalor", "corvane", "war");
    withRelation(state, "valdoria", "kesh", "alliance");
    withRelation(state, "kesh", "thalor", "war");
    expect(acceptsAlliance(state, "valdoria", "thalor")).toBe(false);
    expect(acceptsAlliance(state, "thalor", "valdoria")).toBe(false);
  });

  it("breaks an alliance back to peace and withdraws armies from the former ally", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "alliance");
    const guest = placeArmy(state, "valdoria", "crossmere", ["line"]);
    const result = turn(state, { brenn: [{ type: "breakAlliance", target: "valdoria" }] });
    expect(relation(result.state, "valdoria", "brenn")).toBe("peace");
    expect(types(result)).toContain("alliance-broken");
    expect(army(result.state, guest.id)?.location).toBe("ashford");
  });
});
