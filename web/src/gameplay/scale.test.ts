// @vitest-environment node
import { expect, it } from "vitest";
import { commandV2 } from "./commander-v2";
import { stepSeconds, type Setup } from "./field";
import { FieldV2 } from "./field-v2";
import { sample, snapshot } from "./recording";
import { rulesV2, version2 } from "./rules-v2";
import { Session } from "./session";
import type { UnitKind } from "./catalog";

const drills: readonly (readonly [UnitKind[], UnitKind[]])[] = [
  [["line", "elite", "pike", "archer"], ["heavy", "archer", "archer", "pike"]],
  [["field", "light", "line", "pike"], ["siege", "pike", "pike", "archer"]],
];
const roster = (quartet: UnitKind[], size: number) => {
  const result = Array.from({ length: size }, (_, index) => quartet[index % 4]);
  if (size === 15) result.splice(12, 3, "line", "archer", "pike");
  return result;
};

it("runs matched 8v8 and 15v15 diagnostics and profiles v2 recording and interpolation", { timeout: 30_000 }, () => {
  for (const size of [8, 15] as const) {
    const rows = [];
    const tickCosts: number[] = [], renderCosts: number[] = [];
    let replayBytes = 0;
    for (const [first, second] of drills) for (const map of ["crossroads", "orchard"] as const) {
      for (const swapped of [false, true]) {
        const [blue, red] = (swapped ? [second, first] : [first, second]).map(team => roster(team, size));
        const cost = (team: UnitKind[]) => team.reduce((sum, kind) => sum + rulesV2[kind].cost, 0);
        expect(cost(blue)).toBe(cost(red));
        const setup: Setup = { size, blue, red, budget: cost(blue), difficulty: "Officer", map };
        const session = new Session(setup, version2);
        const field = session.field as FieldV2;
        session.issue({ type: "begin" });
        while (field.frame.phase === "battle") {
          const start = performance.now();
          commandV2(field, "blue"); commandV2(field, "red"); field.step();
          session.frames.push(snapshot(field.frame));
          tickCosts.push(performance.now() - start);
          const renderStart = performance.now();
          sample(session.frames, field.frame.tick - 0.5);
          renderCosts.push(performance.now() - renderStart);
        }
        expect(field.frame.result).toBeDefined();
        expect(field.frame.units.every(unit => unit.alive + unit.killed + unit.wounded === rulesV2[unit.kind].people)).toBe(true);
        replayBytes = Math.max(replayBytes, Buffer.byteLength(JSON.stringify(session.recording)));
        rows.push({ map, swapped, pairing: first[0], winner: field.frame.result?.winner,
          seconds: Math.round(field.frame.tick * stepSeconds) });
      }
    }
    const p95 = (values: number[]) => +(values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)]).toFixed(3);
    console.info("Field v2 scale", { size, rows, tickP95Ms: p95(tickCosts), interpolationP95Ms: p95(renderCosts), replayBytes });
  }
});
