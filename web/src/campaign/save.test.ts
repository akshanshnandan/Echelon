// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scriptedOrderSet } from "./ai";
import { analyticBridge, type TacticalBridge } from "./bridge";
import { stateDigest } from "./campaign";
import { loadCampaign, newSession, playTurn, replayCampaign, saveCampaign, type CampaignSession } from "./save";

function play(session: CampaignSession, turns: number) {
  for (let i = 0; i < turns; i++) session = playTurn(session, scriptedOrderSet(session.state), analyticBridge).session;
  return session;
}

describe("campaign saves", () => {
  it("round-trips byte-identically", () => {
    const session = play(newSession(21, analyticBridge), 8);
    const text = saveCampaign(session);
    const loaded = loadCampaign(text);
    expect(saveCampaign(loaded)).toBe(text);
    expect(stateDigest(loaded.state)).toBe(stateDigest(session.state));
    const parsed = JSON.parse(text);
    expect(parsed).toMatchObject({ format: "echelon-campaign-save", campaignVersion: 1, rules: "campaign-rules-v1", seed: 21, bridge: "analytic-v1" });
    expect(parsed.history).toHaveLength(8);
    expect(text.endsWith("}\n")).toBe(true);
    // A fresh campaign with no history also round-trips.
    const empty = saveCampaign(newSession(3, analyticBridge));
    expect(saveCampaign(loadCampaign(empty))).toBe(empty);
  });

  it("continues identically after save and load", () => {
    const straight = play(newSession(5, analyticBridge), 12);
    const resumed = play(loadCampaign(saveCampaign(play(newSession(5, analyticBridge), 6))), 6);
    expect(stateDigest(resumed.state)).toBe(stateDigest(straight.state));
    expect(saveCampaign(resumed)).toBe(saveCampaign(straight));
  });

  it("rejects tampered saves, unknown versions and inconsistent history", () => {
    const text = saveCampaign(play(newSession(9, analyticBridge), 4));
    const edit = (change: (save: Record<string, any>) => void) => {
      const save = JSON.parse(text);
      change(save);
      return JSON.stringify(save);
    };
    expect(() => loadCampaign("not json")).toThrow(/not JSON/);
    expect(() => loadCampaign(edit(s => { s.format = "something-else"; }))).toThrow(/unknown format/);
    expect(() => loadCampaign(edit(s => { s.campaignVersion = 2; }))).toThrow(/unsupported campaignVersion 2/);
    expect(() => loadCampaign(edit(s => { s.state.nations[0].treasury += 1000; }))).toThrow(/digest mismatch/);
    expect(() => loadCampaign(edit(s => { s.history.pop(); }))).toThrow(/digest mismatch/);
  });

  it("replays the whole history from the seed and detects divergence", () => {
    const session = play(newSession(17, analyticBridge), 10);
    const replay = replayCampaign(loadCampaign(saveCampaign(session)), analyticBridge);
    expect(saveCampaign(replay)).toBe(saveCampaign(session));
    // A resolver that disagrees with the recorded battles is caught.
    const liar: TacticalBridge = {
      id: "analytic-v1",
      resolve(encounter) {
        const honest = analyticBridge.resolve(encounter);
        return { ...honest, winner: honest.winner === "attacker" ? "defender" : "attacker" };
      },
    };
    const fought = session.history.some(record => record.events.some(e => e.type === "battle"));
    expect(fought).toBe(true);
    expect(() => replayCampaign(session, liar)).toThrow(/diverged/);
    expect(() => playTurn(session, {}, { ...analyticBridge, id: "other" })).toThrow(/Session uses analytic-v1/);
  });
});
