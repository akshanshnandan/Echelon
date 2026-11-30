import { describe, expect, it } from "vitest";
import { challengeFromSetup, challengeLink, parseChallenge, validateChallenge } from "./challenge";
import { initialSetup } from "./Setup";

const roster = ["infantry", "infantry", "cavalry", "artillery"] as const;

describe("Command challenge links", () => {
  it("round trips a legal scenario", () => {
    const setup = {...initialSetup, map:"ridge_forest" as const, seed:341, human_army:"Red" as const, opponent:"defensive"};
    const link = challengeLink(challengeFromSetup(setup,[...roster]), "https://example.org", "/play");
    expect(new URL(link).pathname).toBe("/play");
    expect(parseChallenge(new URL(link).search)).toEqual({setup:{...setup,first_army:"Blue",deployment:"fixed",roster:[...roster]}});
  });

  it("rejects invalid, overspent, and unavailable-model scenarios", () => {
    const base = challengeFromSetup(initialSetup,[...roster]);
    expect(() => validateChallenge({...base,roster:["artillery","artillery","artillery","artillery"]})).toThrow("resources");
    expect(() => validateChallenge({...base,opponent_model_id:"ppo-a0"})).toThrow("unavailable");
    expect(() => validateChallenge({...base,seed:-1})).toThrow("Unsupported");
    expect(() => validateChallenge({...base,extra:1})).toThrow("fields");
    expect(parseChallenge(`?challenge=${encodeURIComponent(JSON.stringify({...base,opponent_model_id:"ppo-a0"}))}`).error).toMatch(/unavailable/);
    expect(parseChallenge(`?challenge=${"x".repeat(4097)}`).error).toMatch(/too large/);
  });
});
