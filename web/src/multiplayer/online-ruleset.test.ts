// @vitest-environment node
import { describe, expect, it } from "vitest";
import { version5 } from "../gameplay/rules-v5";
import { version6 } from "../gameplay/rules-v6";
import { fieldVersionFor, rulesetLabel } from "./orders";

describe("room ruleset on the client (M-B2)", () => {
  it("inspects with the room's rules; rooms without a ruleset are v5", () => {
    expect(fieldVersionFor(undefined)).toBe(version5);
    expect(fieldVersionFor("v5")).toBe(version5);
    expect(fieldVersionFor("v6")).toBe(version6);
  });

  it("labels only the non-default ruleset", () => {
    expect(rulesetLabel(undefined)).toBe("");
    expect(rulesetLabel("v5")).toBe("");
    expect(rulesetLabel("v6")).toBe("Experimental rules v6");
  });
});
