// @vitest-environment node
import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import type { UnitKind } from "./catalog";
import { commandV2 } from "./commander-v2";
import { centerOf, distance, Field, type Setup } from "./field";
import { FieldV2 } from "./field-v2";
import { readRecording, report } from "./recording";
import { rulesV2, version2 } from "./rules-v2";
import { Session } from "./session";
import { groundAt, maps, patches } from "./terrain";

const army: UnitKind[] = ["line", "elite", "pike", "archer"];
const setup: Setup = { size: 4, budget: 415, blue: army, red: army, difficulty: "Officer", map: "crossroads" };

it("resolves mutually lethal attacks at equal strength, including Cadet", () => {
  const original = new Field(setup);
  for (const unit of original.frame.units) unit.alive = 0;
  Object.assign(original.frame.units[0], { alive: 1, x: 40, y: 32 });
  Object.assign(original.frame.units[4], { alive: 1, x: 44, y: 32 });
  original.dispatch({ type: "begin" });
  original.step();
  expect(original.frame.result?.winner).toBe("blue");

  const field = new FieldV2({ ...setup, difficulty: "Cadet" });
  const [blue,,, , red] = field.frame.units;
  for (const unit of field.frame.units) unit.alive = 0;
  Object.assign(blue, { alive: 1, x: 40, y: 32, facing: 0 });
  Object.assign(red, { alive: 1, x: 44, y: 32, facing: Math.PI });
  field.dispatch({ type: "begin" });
  field.step();
  expect([blue.killed, red.killed, blue.inflictedKilled, red.inflictedKilled]).toEqual([1, 1, 1, 1]);
  expect(field.frame.result?.winner).toBeNull();
});

it("assigns clustered overkill once and keeps both army totals conserved", () => {
  const field = new FieldV2(setup);
  const [a, b,,, victim] = field.frame.units;
  Object.assign(a, { x: 40, y: 30 });
  Object.assign(b, { x: 40, y: 34 });
  Object.assign(victim, { x: 44, y: 32, alive: 3, wounded: rulesV2[victim.kind].people - 3 });
  field.dispatch({ type: "begin" });
  field.step();
  const credit = [a, b].map(unit => unit.inflictedKilled + unit.inflictedWounded);
  expect(credit.every(n => n > 0)).toBe(true);
  expect(credit.reduce((sum, n) => sum + n, 0)).toBe(3);
  expect(victim.alive + victim.killed + victim.wounded).toBe(rulesV2[victim.kind].people);
});

it("routes around a stationary formation, keeps separation, then reaches a queued slot", () => {
  const field = new FieldV2(setup);
  const [mover, blocker] = field.frame.units;
  Object.assign(mover, { x: 14, y: 32 });
  Object.assign(blocker, { x: 23, y: 32 });
  field.dispatch({ type: "begin" });
  field.dispatch({ type: "order", ids: [0], point: { x: 32, y: 32 } });
  field.dispatch({ type: "order", ids: [0], point: { x: 38, y: 34 }, queue: true });
  for (let i = 0; i < 130; i++) {
    field.step();
    expect(distance(blocker, mover)).toBeGreaterThanOrEqual(2.349998);
  }
  expect(mover.orders).toHaveLength(0);
  expect(distance(mover, { x: 38, y: 34 })).toBeLessThan(0.03);
});

it("lets two friendly formations exchange sides without overlapping or stalling", () => {
  const field = new FieldV2(setup);
  const [one, two] = field.frame.units;
  Object.assign(one, { x: 20, y: 31 });
  Object.assign(two, { x: 33, y: 31 });
  field.dispatch({ type: "begin" });
  field.dispatch({ type: "order", ids: [0], point: { x: 33, y: 31 } });
  field.dispatch({ type: "order", ids: [1], point: { x: 20, y: 31 } });
  for (let i = 0; i < 100; i++) {
    field.step();
    expect(distance(one, two)).toBeGreaterThanOrEqual(2.349998);
  }
  expect(one.x).toBeCloseTo(33, 1);
  expect(two.x).toBeCloseTo(20, 1);
});

it("uses the same ellipse for movement, cover, and the displayed terrain", () => {
  const ground = patches(4, "orchard");
  const marsh = ground.find(patch => patch.kind === "marsh")!;
  const center = centerOf(4);
  expect(groundAt(ground, marsh)).toBe("marsh");
  expect(groundAt(ground, { x: marsh.x, y: marsh.y + marsh.ry + 0.01 })).toBe("open");
  expect(groundAt(ground, center)).toBe("road");
  const travel = (x: number, y: number) => {
    const field = new FieldV2({ ...setup, map: "orchard" });
    const unit = field.frame.units[0];
    Object.assign(unit, { x, y });
    field.dispatch({ type: "begin" });
    field.dispatch({ type: "order", ids: [0], point: { x: x + 1, y } });
    field.step();
    return unit.x - x;
  };
  expect(travel(center.x, center.y)).toBeGreaterThan(travel(marsh.x, marsh.y) * 1.9);

  const volley = (x: number, y: number) => {
    const field = new FieldV2({ ...setup, map: "orchard" });
    const [source,,, , target] = field.frame.units;
    Object.assign(source, { x: x - 7, y, facing: 0 });
    Object.assign(target, { x, y, facing: Math.PI });
    field.dispatch({ type: "begin" });
    field.step();
    return source.inflictedKilled + source.inflictedWounded;
  };
  const woods = ground.find(patch => patch.kind === "woods")!;
  expect(volley(woods.x, woods.y)).toBeLessThan(volley(center.x, center.y));
});

it("verifies both replay versions and tallies inflicted kills and wounds independently", { timeout: 20_000 }, () => {
  for (const ruleset of ["field-command-v1", version2] as const) {
    const session = new Session({ ...setup, map: ruleset === version2 ? "orchard" : undefined }, ruleset);
    session.issue({ type: "begin" });
    session.issue({ type: "order", ids: [0, 1, 2, 3], point: centerOf(4) });
    while (session.field.frame.phase === "battle") session.update(0.05, 4);
    const raw = JSON.stringify(session.recording);
    if (ruleset === "field-command-v1") {
      expect(createHash("sha256").update(raw).digest("hex")).toBe("bca6a03016247487ef885cfab561b9e6cce0856da225983a79b7d0d826850392");
    }
    const recording = readRecording(raw);
    expect(recording.version).toBe(ruleset);
    const result = report(recording.setup, recording.frames.at(-1)!, recording.events, ruleset);
    expect(result.armies[0].enemyKilled).toBe(result.armies[1].killed);
    expect(result.armies[0].enemyWounded).toBe(result.armies[1].wounded);
  }
});

const groups: { price: number; teams: UnitKind[][] }[] = [
  { price: 415, teams: [army, ["heavy", "archer", "archer", "pike"], ["field", "light", "line", "pike"], ["siege", "pike", "pike", "archer"]] },
  { price: 435, teams: [["elite", "line", "line", "archer"], ["heavy", "line", "line", "pike"],
    ["field", "light", "line", "line"], ["siege", "line", "archer", "pike"]] },
];

it("measures exact-spend matchups across maps, deployment orders and side swaps", { timeout: 30_000 }, () => {
  const wins = [0, 0, 0, 0], guns = [0, 0];
  const duration: number[] = [];
  let draws = 0, blueWins = 0;
  for (const { price, teams } of groups) {
    expect(teams.every(team => team.reduce((sum, kind) => sum + rulesV2[kind].cost, 0) === price)).toBe(true);
    for (const map of Object.keys(maps) as (keyof typeof maps)[]) for (let offset = 0; offset < 3; offset++) {
      for (const [left, blue] of teams.entries()) for (const [right, red] of teams.entries()) {
        if (left === right) continue;
        const rotate = (team: UnitKind[]) => [...team.slice(offset), ...team.slice(0, offset)];
        const field = new FieldV2({ ...setup, budget: price, blue: rotate(blue), red: rotate(red), map });
        field.dispatch({ type: "begin" });
        while (field.frame.phase === "battle") {
          commandV2(field, "blue"); commandV2(field, "red"); field.step();
        }
        duration.push(field.frame.tick / 5);
        const winner = field.frame.result?.winner;
        if (winner) { wins[winner === "blue" ? left : right]++; blueWins += Number(winner === "blue"); }
        else draws++;
        for (const unit of field.frame.units) {
          if (unit.kind === "field") guns[0] += rulesV2.field.ammo - unit.ammo;
          if (unit.kind === "siege") guns[1] += rulesV2.siege.ammo - unit.ammo;
        }
      }
    }
  }
  duration.sort((a, b) => a - b);
  expect(duration).toHaveLength(144);
  expect(guns.every(shots => shots > 0)).toBe(true);
  console.info("Exact-spend Field v2", { wins, draws, blueWins, gunShots: guns, duration: [duration[0], duration[72], duration.at(-1)] });
});
