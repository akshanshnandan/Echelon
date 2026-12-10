// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scriptedOrderSet } from "./ai";
import { analyticBridge } from "./bridge";
import { stateDigest } from "./campaign";
import { loadCampaign, newSession, playTurn, replayCampaign, saveCampaign, type CampaignSession } from "./save";
import { scenarioOf } from "./world";
import type { CampaignState } from "./types";

const turns = 50;

function checkInvariants(state: CampaignState) {
  const provinces = new Set(scenarioOf(state).provinces.map(p => p.id));
  const live = new Set(state.nations.filter(n => !n.eliminated).map(n => n.id));
  expect(state.provinces).toHaveLength(25);
  for (const p of state.provinces) expect(live.has(p.owner)).toBe(true);
  for (const nation of state.nations) {
    expect(Number.isSafeInteger(nation.treasury) && nation.treasury >= 0).toBe(true);
    if (nation.eliminated) continue;
    const l = nation.ledger!;
    expect(l.end).toBe(l.start + l.income - l.recruitment - l.upkeepPaid);
    expect(l.end).toBe(nation.treasury);
  }
  const ids = new Set<number>();
  for (const army of state.armies) {
    expect(ids.has(army.id)).toBe(false);
    ids.add(army.id);
    expect(army.id).toBeLessThan(state.nextArmyId);
    expect(live.has(army.owner)).toBe(true);
    expect(provinces.has(army.location)).toBe(true);
    expect(army.regiments.length).toBeGreaterThan(0);
    expect(army.regiments.length).toBeLessThanOrEqual(15);
    for (const r of army.regiments) expect(Number.isInteger(r.strength) && r.strength > 0).toBe(true);
  }
  for (const r of state.relations) {
    expect(r.a < r.b).toBe(true);
    if (r.state === "truce") expect(r.until).not.toBeNull();
  }
}

function soak(seed: number, count = turns, start?: CampaignSession) {
  let session = start ?? newSession(seed, analyticBridge);
  let rejected = 0;
  for (let i = 0; i < count; i++) {
    const { session: next, result } = playTurn(session, scriptedOrderSet(session.state), analyticBridge);
    rejected += result.rejected.length;
    checkInvariants(next.state);
    session = next;
  }
  return { session, rejected };
}

describe("50-turn AI-vs-AI soak", () => {
  it("keeps every invariant, accepts every scripted order and is reproducible", () => {
    const { session, rejected } = soak(42);
    expect(rejected).toBe(0);
    expect(session.state.turn).toBe(turns + 1);
    const events = session.history.flatMap(record => record.events);
    const count = (type: string) => events.filter(e => e.type === type).length;
    expect(count("war-declared")).toBeGreaterThan(0);
    expect(count("battle")).toBeGreaterThan(0);
    expect(count("recruited")).toBeGreaterThan(0);
    expect(count("captured") + count("siege")).toBeGreaterThan(0);
    // The scripted AI budgets upkeep, so nobody's regiments desert for want of pay.
    expect(count("unpaid")).toBe(0);

    if (process.env.CAMPAIGN_LOG) {
      const lines = session.history.slice(0, 10).flatMap(record =>
        record.events.filter(e => e.type !== "turn").map(e => `T${e.turn} ${e.text}`).concat(`T${record.turn} digest ${record.digest.slice(0, 16)}`));
      console.log(lines.join("\n"));
      console.log(`summary: ${Object.entries(events.reduce<Record<string, number>>((m, e) => ({ ...m, [e.type]: (m[e.type] ?? 0) + 1 }), {}))
        .map(([k, v]) => `${k}=${v}`).join(" ")}`);
    }

    // Same seed, same orders, same digest.
    const again = soak(42);
    expect(stateDigest(again.session.state)).toBe(stateDigest(session.state));
    expect(again.session.history.map(r => r.digest)).toEqual(session.history.map(r => r.digest));

    // Save halfway, load, continue: identical to the uninterrupted run.
    const half = soak(42, turns / 2);
    const resumed = soak(42, turns / 2, loadCampaign(saveCampaign(half.session)));
    expect(saveCampaign(resumed.session)).toBe(saveCampaign(session));

    // A server can rebuild the whole campaign from seed + orders.
    expect(stateDigest(replayCampaign(session, analyticBridge).state)).toBe(stateDigest(session.state));
  }, 120_000);

  it("stays legal across several seeds", () => {
    for (const seed of [1, 2, 3]) {
      const { session, rejected } = soak(seed, 30);
      expect(rejected).toBe(0);
      expect(session.history.flatMap(r => r.events).filter(e => e.type === "unpaid")).toEqual([]);
    }
  }, 120_000);
});
