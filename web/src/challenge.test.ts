import { describe, expect, it } from "vitest";
import { challengeFromSetup, challengeLink, DAMAGED_CHALLENGE, DAMAGED_RESULT, parseChallenge, parseResult, resultLink, validateChallenge, validateResult } from "./challenge";
import { initialSetup } from "./Setup";

const roster = ["infantry", "infantry", "cavalry", "artillery"] as const;

describe("Command challenge links", () => {
  it("round trips a legal scenario", () => {
    const setup = {...initialSetup, map:"ridge_forest" as const, seed:341, human_army:"Red" as const, opponent:"defensive"};
    const link = challengeLink(challengeFromSetup(setup,[...roster]), "https://example.org", "/play");
    expect(new URL(link).pathname).toBe("/play");
    expect(parseChallenge(new URL(link).search)).toEqual({setup:{...setup,first_army:"Blue",deployment:"fixed",roster:[...roster]}});
  });

  it("shares the official domain from Render and preserves local links", () => {
    const challenge = challengeFromSetup(initialSetup, [...roster]);
    expect(new URL(challengeLink(challenge, "https://echelon-browser.onrender.com", "/")).origin)
      .toBe("https://playechelon.org");
    expect(new URL(challengeLink(challenge, "http://localhost:5173", "/")).origin)
      .toBe("http://localhost:5173");
  });

  it("round trips the fixed trained opponent and rejects unsupported battle sizes", () => {
    for (const [code,id] of [["ppo_b_seed1","command-ppo-b-seed1-8k"],
      ["ppo_fixed_seed1_50k","command-ppo-fixed-seed1-50k"],
      ["ppo_mixed_seed1_50k","command-ppo-mixed-seed1-50k"]]) {
      const setup={...initialSetup,opponent:code,human_army:"Red" as const};
      const challenge=challengeFromSetup(setup,[...roster]);
      expect(challenge.opponent_model_id).toBe(id);
      expect(parseChallenge(new URL(challengeLink(challenge,"https://example.org","/play")).search).setup?.opponent).toBe(code);
      expect(()=>validateChallenge({...challenge,size:"field"})).toThrow("four-formation");
    }
  });

  it("rejects invalid, overspent, and unavailable-model scenarios", () => {
    const base = challengeFromSetup(initialSetup,[...roster]);
    expect(() => validateChallenge({...base,roster:["artillery","artillery","artillery","artillery"]})).toThrow("resources");
    expect(() => validateChallenge({...base,opponent_model_id:"ppo-a0"})).toThrow("unavailable");
    expect(() => validateChallenge({...base,seed:-1})).toThrow("Unsupported");
    expect(() => validateChallenge({...base,extra:1})).toThrow("fields");
    expect(parseChallenge(`?challenge=${encodeURIComponent(JSON.stringify({...base,opponent_model_id:"ppo-a0"}))}`).error).toMatch(/unavailable/);
    expect(parseChallenge(`?challenge=${"x".repeat(4097)}`).error).toMatch(/too large/);
    // A truncated link reads as damaged, never as the JSON parser's "Unexpected token".
    expect(parseChallenge("?challenge=%7B%22map").error).toBe(DAMAGED_CHALLENGE);
  });

  it("round trips a locally shared result and rejects forged field shapes", () => {
    const challenge=challengeFromSetup(initialSetup,[...roster]);
    const result=validateResult({version:1,challenge,outcome:{winner:"Blue",reason:"objective",
      tick:1800,time:180,objective:{Blue:35,Red:0},surviving:{Blue:3,Red:1},recording_sha256:"a".repeat(64)}});
    const link=resultLink(result,"https://example.org","/");
    expect(parseResult(new URL(link).search).result).toEqual(result);
    expect(parseResult("?result=garbage").error).toBe(DAMAGED_RESULT);
    expect(parseResult(`?result=${encodeURIComponent(JSON.stringify({...result,version:9}))}`).error).toBe(DAMAGED_RESULT);
    expect(()=>validateResult({...result,outcome:{...result.outcome,recording_sha256:"bad"}})).toThrow("outcome");
    expect(()=>validateResult({...result,outcome:{...result.outcome,surviving:{Blue:-1,Red:1}}})).toThrow("statistics");
  });
});
