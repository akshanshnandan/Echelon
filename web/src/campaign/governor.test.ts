// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scriptedOrderSet, scriptedOrders } from "./ai";
import { analyticBridge } from "./bridge";
import { stateDigest } from "./campaign";
import { digestOf, sha256 } from "./digest";
import { activeMandates, applyMandate, delegate, governorOrders, playGovernedTurn, revoke, verifyGovernors } from "./governor";
import { maxMandateTurns } from "./mandate";
import { hash32 } from "./rng";
import { loadCampaign, newSession, playTurn, replayCampaign, saveCampaign, type CampaignSession } from "./save";
import { fresh, placeArmy, withRelation } from "./test-fixtures";
import { armiesOf, recruitCost, scenarioOf } from "./world";
import type { CampaignState, Mandate, MandateLimits, NationId, Order, OrderSet, Posture } from "./types";

const permissive: MandateLimits = { proposePeace: true, proposeAlliance: true, maxSpend: 1000, disband: true, keepCapitalGarrison: true };
const mandate = (nation: NationId, posture: Posture, from = 1, until = from + 9, limits: Partial<MandateLimits> = {}): Mandate =>
  ({ nation, posture, from, until, limits: { ...permissive, ...limits } });
const capital = (state: CampaignState, nation: NationId) => scenarioOf(state).nations.find(n => n.id === nation)!.capital;
const armyAt = (state: CampaignState, nation: NationId, province: string) => armiesOf(state, nation).find(a => a.location === province)!;
const reasons = (filtered: { reason: string }[]) => filtered.map(f => f.reason);

/** Scripted AI for the nations without a mandate (so wars happen), governors for the rest. */
function scriptedFor(session: CampaignSession, nations: NationId[]): OrderSet {
  return Object.fromEntries(nations.filter(n => !session.state.nations.find(x => x.id === n)!.eliminated).map(n => [n, scriptedOrders(session.state, n)]));
}

describe("mandate filter", () => {
  it("never lets a governor declare war or break an alliance, whatever the limits", () => {
    const state = fresh();
    const { kept, filtered } = applyMandate(state, mandate("valdoria", "opportunistic"), [
      { type: "declareWar", target: "brenn" }, { type: "breakAlliance", target: "kesh" },
    ]);
    expect(kept).toEqual([]);
    expect(reasons(filtered)).toEqual(["mandate:no-war", "mandate:no-break-alliance"]);
  });

  it("enforces each limit separately", () => {
    const state = fresh();
    const cheap = recruitCost("line");
    const orders: Order[] = [
      { type: "proposePeace", target: "brenn" }, { type: "proposeAlliance", target: "kesh" },
      { type: "recruit", province: "valdheim", kind: "line" }, { type: "recruit", province: "valdheim", kind: "line" },
    ];
    const allowed = applyMandate(state, mandate("valdoria", "defend", 1, 5, { maxSpend: cheap * 2 }), orders);
    expect(allowed.kept).toHaveLength(4);
    expect(allowed.kept[0]).toBe(orders[0]); // the same objects, in order

    const none = applyMandate(state, mandate("valdoria", "defend", 1, 5, { proposePeace: false, proposeAlliance: false, maxSpend: cheap }), orders);
    expect(none.kept).toEqual([orders[2]]);
    expect(reasons(none.filtered)).toEqual(["mandate:no-peace", "mandate:no-alliance", "mandate:spend-limit"]);
    expect(applyMandate(state, mandate("valdoria", "hold", 1, 5, { maxSpend: 0 }), orders.slice(2)).kept).toEqual([]);

    const field = armyAt(state, "valdoria", "ashford");
    const noDisband = applyMandate(state, mandate("valdoria", "hold", 1, 5, { disband: false }), [{ type: "disband", army: field.id }]);
    expect(reasons(noDisband.filtered)).toEqual(["mandate:no-disband"]);
  });

  it("keeps the last army in a garrisoned capital", () => {
    const state = fresh();
    const garrison = armyAt(state, "valdoria", "valdheim");
    const second = placeArmy(state, "valdoria", "valdheim", ["line"]);
    const leave: Order[] = [
      { type: "move", army: garrison.id, path: ["ashford"] }, { type: "disband", army: second.id },
    ];
    const kept = applyMandate(state, mandate("valdoria", "defend"), leave);
    expect(kept.kept).toEqual([leave[0]]);
    expect(reasons(kept.filtered)).toEqual(["mandate:capital-garrison"]);
    // Without the limit both may go.
    expect(applyMandate(state, mandate("valdoria", "defend", 1, 5, { keepCapitalGarrison: false }), leave).kept).toEqual(leave);
  });
});

describe("governor orders", () => {
  it("is deterministic and only ever orders its own nation's armies", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    placeArmy(state, "brenn", "tallow", ["line", "line", "pike"]);
    for (const posture of ["hold", "defend", "opportunistic"] as const) {
      const report = governorOrders(state, mandate("valdoria", posture));
      expect(governorOrders(structuredClone(state), mandate("valdoria", posture))).toEqual(report);
      expect(report).toMatchObject({ governor: "governor-v1", nation: "valdoria" });
      const own = new Set(armiesOf(state, "valdoria").map(a => a.id));
      for (const order of report.orders) if (order.type === "move" || order.type === "disband") expect(own.has(order.army)).toBe(true);
      expect(report.orders.some(o => o.type === "declareWar" || o.type === "breakAlliance")).toBe(false);
      expect(reasons(report.filtered).filter(r => r.startsWith("validator:"))).toEqual([]);
      expect(report.rationale[0]).toMatch(/mandate for Kingdom of Valdoria, turn 1/);
    }
  });

  it("holds: offers peace, keeps its armies in place", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const report = governorOrders(state, mandate("valdoria", "hold"));
    expect(report.orders).toContainEqual({ type: "proposePeace", target: "brenn" });
    expect(report.orders.filter(o => o.type === "move")).toEqual([]);
    const silent = governorOrders(state, mandate("valdoria", "hold", 1, 5, { proposePeace: false }));
    expect(silent.orders.some(o => o.type === "proposePeace")).toBe(false);
    expect(silent.filtered).toContainEqual({ order: { type: "proposePeace", target: "brenn" }, reason: "mandate:no-peace" });
    expect(silent.rationale).toContain("Withheld: offer peace to Brenn Confederacy (mandate:no-peace).");
  });

  it("defends threatened provinces at even odds or better, never attacking at worse", () => {
    const state = withRelation(fresh(), "valdoria", "brenn", "war");
    const field = armyAt(state, "valdoria", "ashford");
    state.armies.find(a => a.id === field.id)!.location = "frostmere";
    const raider = placeArmy(state, "brenn", "morrow", ["light"]); // in Valdorian land, next to Greywold
    const report = governorOrders(state, mandate("valdoria", "defend"));
    const move = report.orders.find(o => o.type === "move" && o.army === field.id);
    expect(move).toBeDefined();
    expect(report.rationale.some(line => line.startsWith(`Army ${field.id} marches on`) && line.includes("defend the realm"))).toBe(true);
    // The garrison stays home.
    expect(report.orders.some(o => o.type === "move" && o.army === armyAt(state, "valdoria", "valdheim").id)).toBe(false);
    // Against a much stronger raider the field army does not march into it.
    state.armies.find(a => a.id === raider.id)!.regiments = Array.from({ length: 15 }, () => ({ kind: "heavy" as const, strength: 1000 }));
    const cautious = governorOrders(state, mandate("valdoria", "defend"));
    for (const order of cautious.orders) if (order.type === "move") expect(order.path[order.path.length - 1]).not.toBe("morrow");
  });

  it("rallies the nearest army to an ungarrisoned capital", () => {
    const state = fresh();
    const home = armyAt(state, "valdoria", "valdheim");
    state.armies.find(a => a.id === home.id)!.location = "greywold";
    const report = governorOrders(state, mandate("valdoria", "hold"));
    const rally = report.orders.filter(o => o.type === "move");
    expect(rally).toHaveLength(1);
    expect((rally[0] as { path: string[] }).path.at(-1)).toBe(capital(state, "valdoria"));
    expect(report.rationale.join("\n")).toMatch(/the capital has no garrison/);
    expect(governorOrders(state, mandate("valdoria", "hold", 1, 5, { keepCapitalGarrison: false })).orders.filter(o => o.type === "move")).toEqual([]);
  });

  it("logs the war an opportunistic governor may not declare", () => {
    const state = fresh();
    state.turn = [3, 4, 5, 6].find(turn => turn % 4 === hash32("valdoria") % 4)!;
    placeArmy(state, "valdoria", "valdheim", ["elite", "elite", "elite", "heavy", "heavy"]);
    const report = governorOrders(state, mandate("valdoria", "opportunistic", state.turn));
    expect(report.orders.some(o => o.type === "declareWar")).toBe(false);
    expect(report.filtered.filter(f => f.reason === "mandate:no-war")).toHaveLength(1);
    expect(report.rationale.join("\n")).toMatch(/Withheld: declare war on .* \(mandate:no-war\)/);
    // The scripted AI in the same position would have declared it.
    expect(scriptedOrders(state, "valdoria").some(o => o.type === "declareWar")).toBe(true);
  });
});

describe("delegation lifecycle", () => {
  it("validates mandates", () => {
    const session = playTurn(newSession(4, analyticBridge), {}, analyticBridge).session; // turn 2 is next
    expect(() => delegate(session, mandate("valdoria", "hold", 1))).toThrow(/starts at turn 1, but turn 2 is next/);
    expect(() => delegate(session, mandate("nowhere", "hold", 2))).toThrow(/unknown-nation/);
    expect(() => delegate(session, mandate("valdoria", "conquer" as Posture, 2))).toThrow(/unknown-posture/);
    expect(() => delegate(session, mandate("valdoria", "hold", 2, 2 + maxMandateTurns))).toThrow(/too-long/);
    expect(() => delegate(session, mandate("valdoria", "hold", 4, 3))).toThrow(/bad-window/);
    expect(() => delegate(session, mandate("valdoria", "hold", 2, 5, { maxSpend: -1 }))).toThrow(/bad-spend-limit/);
    expect(() => delegate(session, { ...mandate("valdoria", "hold", 2), extra: 1 } as Mandate)).toThrow(/malformed/);
    const both = delegate(delegate(session, mandate("valdoria", "hold", 2)), mandate("brenn", "defend", 3));
    expect(both.mandates!.map(m => m.nation)).toEqual(["brenn", "valdoria"]);
    expect(delegate(both, mandate("valdoria", "defend", 2)).mandates!.map(m => m.posture)).toEqual(["defend", "defend"]);
  });

  it("lets the human override, starts on time, expires and revokes from the next turn", () => {
    let session = delegate(newSession(8, analyticBridge), mandate("valdoria", "hold", 2, 3));
    session = delegate(session, mandate("kesh", "defend", 1, 4));
    // Turn 1: kesh is governed, valdoria's mandate has not started.
    let step = playGovernedTurn(session, { brenn: [] }, analyticBridge);
    expect(step.reports.map(r => r.nation)).toEqual(["kesh"]);
    expect(step.session.history[0].governed!.map(r => r.nation)).toEqual(["kesh"]);
    expect(step.session.history[0].orders.kesh).toEqual(step.reports[0].orders);
    // Turn 2: valdoria's human submits an empty list: they hold, the governor stays out.
    step = playGovernedTurn(step.session, { valdoria: [] }, analyticBridge);
    expect(step.reports.map(r => r.nation)).toEqual(["kesh"]);
    expect(step.session.history[1].orders.valdoria).toEqual([]);
    // Turn 3: both governed. Kesh is revoked before turn 4.
    step = playGovernedTurn(step.session, {}, analyticBridge);
    expect(step.reports.map(r => r.nation)).toEqual(["kesh", "valdoria"]);
    expect(step.session.mandates!.map(m => m.nation)).toEqual(["kesh"]); // valdoria's expired after turn 3
    session = revoke(step.session, "kesh");
    expect(session.mandates).toBeUndefined();
    expect(activeMandates(session)).toEqual([]);
    step = playGovernedTurn(session, {}, analyticBridge);
    expect(step.reports).toEqual([]);
    expect("governed" in step.session.history[3]).toBe(false);
  });
});

describe("governed saves", () => {
  it("leave saves without governors byte-identical to pre-M-D4 saves", () => {
    let plain = newSession(42, analyticBridge);
    let governedPath = newSession(42, analyticBridge);
    for (let i = 0; i < 5; i++) {
      const orders = Object.fromEntries(plain.state.nations.map(n => [n.id, scriptedOrders(plain.state, n.id)]));
      plain = playTurn(plain, orders, analyticBridge).session;
      governedPath = playGovernedTurn(governedPath, orders, analyticBridge).session;
    }
    const text = saveCampaign(plain);
    // SHA-256 of this save as written by the pre-M-D4 code (d141b80).
    expect(sha256(text)).toBe("92f92db482334ac46d4af6e5959c7f0a664fe314135704e39a0692dd8885a351");
    expect(saveCampaign(governedPath)).toBe(text);
  });

  it("round-trip byte-identically with mandates and reports, and replay to the same save", () => {
    let session = delegate(delegate(newSession(13, analyticBridge), mandate("kesh", "defend", 1, 12)), mandate("thalor", "hold", 1, 20));
    for (let i = 0; i < 8; i++) session = playGovernedTurn(session, scriptedFor(session, ["brenn", "corvane", "valdoria"]), analyticBridge).session;
    const text = saveCampaign(session);
    const loaded = loadCampaign(text);
    expect(saveCampaign(loaded)).toBe(text);
    expect(loaded.mandates!.map(m => m.nation)).toEqual(["kesh", "thalor"]);
    expect(loaded.history.every(r => r.governed!.length === 2)).toBe(true);
    expect(saveCampaign(replayCampaign(loaded, analyticBridge))).toBe(text);
    expect(verifyGovernors(loaded, analyticBridge)).toBe(16);
    // Continuing a loaded session is identical to never stopping.
    const straight = playGovernedTurn(session, scriptedFor(session, ["brenn", "corvane", "valdoria"]), analyticBridge).session;
    const resumed = playGovernedTurn(loaded, scriptedFor(loaded, ["brenn", "corvane", "valdoria"]), analyticBridge).session;
    expect(saveCampaign(resumed)).toBe(saveCampaign(straight));
  });

  it("never write a stale mandate, even after plain playTurn calls (verifier-2 #488)", () => {
    // Mandates expire through playTurn too, not only playGovernedTurn.
    let session = delegate(newSession(13, analyticBridge), mandate("kesh", "hold", 1, 2));
    session = playTurn(session, {}, analyticBridge).session;
    expect(session.mandates!.map(m => m.nation)).toEqual(["kesh"]);
    for (let i = 0; i < 2; i++) session = playTurn(session, {}, analyticBridge).session;
    expect(session.mandates).toBeUndefined();
    expect(saveCampaign(loadCampaign(saveCampaign(session)))).toBe(saveCampaign(session));
    // A mandate whose nation is gone is not saved either, so the save still loads.
    const gone = delegate(newSession(13, analyticBridge), mandate("kesh", "hold", 1, 5));
    gone.state.nations.find(n => n.id === "kesh")!.eliminated = true;
    expect("mandates" in JSON.parse(saveCampaign(gone))).toBe(false);
    expect(() => loadCampaign(saveCampaign(gone))).not.toThrow();
    // A scripted order set fills every nation's key, so it overrides every governor.
    const crowded = delegate(newSession(13, analyticBridge), mandate("kesh", "hold", 1, 5));
    expect(playGovernedTurn(crowded, scriptedOrderSet(crowded.state), analyticBridge).reports).toEqual([]);
  });

  it("reject malformed governor data even when re-signed", () => {
    let session = delegate(newSession(13, analyticBridge), mandate("kesh", "hold", 1, 6));
    for (let i = 0; i < 3; i++) session = playGovernedTurn(session, {}, analyticBridge).session;
    const text = saveCampaign(session);
    const resign = (change: (save: Record<string, any>) => void) => {
      const { digest: _digest, ...body } = JSON.parse(text);
      change(body);
      return JSON.stringify({ ...body, digest: digestOf(body) });
    };
    expect(() => loadCampaign(resign(s => { s.mandates = []; }))).toThrow(/mandates must be a non-empty list/);
    expect(() => loadCampaign(resign(s => { s.mandates[0].posture = "conquer"; }))).toThrow(/unknown-posture/);
    expect(() => loadCampaign(resign(s => { s.mandates[0].until = 2; }))).toThrow(/stale mandate/);
    expect(() => loadCampaign(resign(s => { s.history[1].governed = []; }))).toThrow(/non-empty list/);
    expect(() => loadCampaign(resign(s => { s.history[1].governed[0].orders.push({ type: "declareWar", target: "brenn" }); }))).toThrow(/disagree with the recorded orders/);
    expect(() => loadCampaign(resign(s => { s.history[1].governed[0].mandate.from = 3; }))).toThrow(/outside its mandate/);
    expect(() => loadCampaign(resign(s => { s.history[1].governed[0].governor = "governor-v9"; }))).toThrow(/unknown governor/);
  });

  it("verifyGovernors catches a doctored audit trail", () => {
    let session = delegate(newSession(13, analyticBridge), mandate("kesh", "hold", 1, 6));
    for (let i = 0; i < 3; i++) session = playGovernedTurn(session, scriptedFor(session, ["brenn", "valdoria"]), analyticBridge).session;
    expect(verifyGovernors(session, analyticBridge)).toBe(3);
    const doctored = structuredClone(session);
    doctored.history[1].governed![0].rationale.push("The governor was told to do this.");
    expect(() => verifyGovernors(doctored, analyticBridge)).toThrow(/report for kesh diverged at turn 2/);
    const widened = structuredClone(session);
    widened.history[0].governed![0].mandate.posture = "opportunistic";
    expect(() => verifyGovernors(widened, analyticBridge)).toThrow(/diverged at turn 1/);
  });
});

describe("50-turn governed soak", () => {
  it("keeps every governor inside its mandate and the validator, and replays exactly", () => {
    const governed: Record<string, Posture> = { corvane: "defend", kesh: "opportunistic", thalor: "hold" };
    const run = () => {
      let session = newSession(42, analyticBridge);
      let validatorRejections = 0;
      let garrisonBreaches = 0;
      for (let turn = 1; turn <= 50; turn++) {
        // Players renew their mandates every 20 turns, with a modest spending limit.
        if ((turn - 1) % maxMandateTurns === 0) {
          for (const [nation, posture] of Object.entries(governed)) {
            if (!session.state.nations.find(n => n.id === nation)!.eliminated) {
              session = delegate(session, mandate(nation, posture, turn, Math.min(50, turn + maxMandateTurns - 1), { maxSpend: 80 }));
            }
          }
        }
        const before = session.state;
        const step = playGovernedTurn(session, scriptedFor(session, ["brenn", "valdoria"]), analyticBridge);
        validatorRejections += step.result.rejected.length;
        for (const report of step.reports) {
          validatorRejections += report.filtered.filter(f => f.reason.startsWith("validator:")).length;
          expect(report.orders.some(o => o.type === "declareWar" || o.type === "breakAlliance")).toBe(false);
          const spent = report.orders.reduce((sum, o) => sum + (o.type === "recruit" ? recruitCost(o.kind) : 0), 0);
          expect(spent).toBeLessThanOrEqual(80);
          // A garrisoned capital is never emptied by the governor's own orders.
          const home = armiesOf(before, report.nation).filter(a => a.location === capital(before, report.nation)).map(a => a.id);
          const leaving = report.orders.filter(o => (o.type === "move" || o.type === "disband") && home.includes(o.army)).length;
          if (home.length && leaving >= home.length) garrisonBreaches++;
        }
        session = step.session;
      }
      return { session, validatorRejections, garrisonBreaches };
    };
    const { session, validatorRejections, garrisonBreaches } = run();
    expect(session.state.turn).toBe(51);
    expect(validatorRejections).toBe(0);
    expect(garrisonBreaches).toBe(0);
    for (const nation of session.state.nations) expect(Number.isSafeInteger(nation.treasury) && nation.treasury >= 0).toBe(true);
    const reports = session.history.flatMap(r => r.governed ?? []);
    expect(reports.length).toBeGreaterThan(100);
    const events = session.history.flatMap(r => r.events);
    expect(events.filter(e => e.type === "war-declared").length).toBeGreaterThan(0);
    expect(events.filter(e => e.type === "unpaid")).toEqual([]);

    if (process.env.CAMPAIGN_LOG) {
      for (const record of session.history.slice(0, 10)) {
        for (const report of record.governed ?? []) console.log(`T${record.turn} ${report.nation}: ${report.rationale.join(" | ")}`);
      }
      const counts = reports.flatMap(r => r.filtered.map(f => f.reason)).reduce<Record<string, number>>((m, r) => ({ ...m, [r]: (m[r] ?? 0) + 1 }), {});
      console.log(`reports=${reports.length} withheld=${JSON.stringify(counts)} digest=${stateDigest(session.state).slice(0, 16)}`);
    }

    // Deterministic, round-trips, and the audit trail re-derives exactly on replay.
    expect(saveCampaign(run().session)).toBe(saveCampaign(session));
    const loaded = loadCampaign(saveCampaign(session));
    expect(verifyGovernors(loaded, analyticBridge)).toBe(reports.length);
  }, 300_000);
});
