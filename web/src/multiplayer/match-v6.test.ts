// @vitest-environment node
import { describe, it, expect } from "vitest";
import { hideIntent, Rooms } from "./rooms";
import { OnlineMatch, verifyOnline } from "./match";
import { onlineRulesets, type OnlineRuleset } from "./protocol";
import { battleLimitSeconds, stepSeconds, type Setup } from "../gameplay/field";
import { FieldV6 } from "../gameplay/field-v6";
import { stableMovement } from "../gameplay/rules-v5";

const setup = (): Setup => ({ size: 4, budget: 460, difficulty: "Officer", movement: stableMovement,
  blue: ["line", "field"], red: ["light", "line"] });

function play(ruleset: OnlineRuleset) {
  const match = new OnlineMatch(setup(), ruleset);
  const units = match.field.frame.units;
  const blue = units.filter(unit => unit.side === "blue").map(unit => unit.id);
  const red = units.filter(unit => unit.side === "red").map(unit => unit.id);
  const target = units.find(unit => unit.side === "blue")!;
  expect(match.submit("blue", { type: "advance", ids: blue, point: { x: units.find(unit => unit.side === "red")!.x, y: target.y } })).toBe(true);
  expect(match.submit("red", { type: "charge", ids: [red[0]], target: target.id })).toBe(true);
  const max = battleLimitSeconds(4) / stepSeconds;
  while (match.field.frame.phase === "battle" && match.field.frame.tick < max) match.step();
  return match;
}

describe("online field-command-v6 (opt-in)", () => {
  it("plays a v6 match to a result whose replay verifies only as v6", () => {
    const match = play("v6");
    expect(match.field).toBeInstanceOf(FieldV6);
    const recording = match.recording();
    expect(recording.version).toBe(onlineRulesets.v6);
    expect(verifyOnline(recording).digest).toBe(recording.digest);
    expect(() => verifyOnline({ ...recording, digest: "x" })).toThrow(/mismatch/);
    expect(() => verifyOnline({ ...recording, version: onlineRulesets.v5 })).toThrow(/mismatch/);
    expect(() => verifyOnline({ ...recording, version: "field-v7-online-v1" as never })).toThrow(/Unsupported/);
  }, 120_000);

  it("keeps v5 the default and its recordings unchanged", () => {
    const v5 = play("v5").recording(), v6 = play("v6").recording();
    expect(new OnlineMatch(setup()).ruleset).toBe("v5");
    expect(v5.version).toBe("field-v5-online-v1");
    expect(Object.keys(v5)).toEqual(["version", "setup", "commands", "final", "digest"]);
    expect(verifyOnline(v5).digest).toBe(v5.digest);
    expect(v6.digest).not.toBe(v5.digest);
  }, 120_000);

  it("only advertises the ruleset in room views when it is not the default", () => {
    const view = (rooms: Rooms) => { const seat = rooms.create(); return rooms.view(seat.code, seat.token); };
    expect(view(new Rooms(() => 0, "v6")).ruleset).toBe("v6");
    expect(Object.hasOwn(view(new Rooms(() => 0)), "ruleset")).toBe(false);
  }, 120_000);

  it("hides the opponent's regroup countdown but keeps the viewer's own", () => {
    const match = new OnlineMatch(setup(), "v6");
    const frame = structuredClone(match.field.frame);
    for (const unit of frame.units) (unit as { regroupClear?: number }).regroupClear = 7;
    hideIntent(frame, "blue");
    const clear = (side: string) => frame.units.filter(unit => unit.side === side).map(unit => (unit as { regroupClear?: number }).regroupClear);
    expect(clear("red").every(value => value === 0)).toBe(true);
    expect(clear("blue").every(value => value === 7)).toBe(true);
    expect((match.field.frame.units[0] as { regroupClear?: number }).regroupClear).toBe(0);
  }, 120_000);

  it("starts v6 battles from a v6 room and archives a v6 replay", () => {
    let now = 0;
    const rooms = new Rooms(() => now, "v6");
    const blue = rooms.create(), red = rooms.join(blue.code);
    rooms.act(blue.code, blue.token, { type: "ready", ready: true });
    rooms.act(red.code, red.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    for (let i = 0; i < 875 && !rooms.view(blue.code, blue.token).match?.frame.result; i++) {
      now += 200; rooms.pump();
      if (i % 5 === 0) rooms.view(red.code, red.token);
    }
    const archived = rooms.replay(blue.code, blue.token);
    expect(archived.version).toBe(onlineRulesets.v6);
    expect(verifyOnline(archived).digest).toBe(archived.digest);
  }, 120_000);
});
