import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { commandV3 } from "../gameplay/commander-v3";
import { battleLimitSeconds, stepSeconds, type Frame, type Order, type Side } from "../gameplay/field";
import { FieldV3 } from "../gameplay/field-v3";
import { report } from "../gameplay/recording";
import { selectAction, validateAgent, type Agent } from "./agents";
import { competitive, decide } from "./competitive";
import { applyChoice, decisionTicks, legalActions, observe, protocol, sides, type ArenaAction } from "./protocol";
import { rng, seat, seedDeployment, validateScenario, type Scenario } from "./scenarios";

export const matchVersion = "field-arena-match-v1";
type Decision = { tick: number; seconds: number; side: Side } & (
  { action: ArenaAction; components?: Record<string, number> } |
  { nativeOrders: { unit: number; orders: Order[] }[] }
);
export type Entrants = readonly [Agent, Agent];

export function playMatch(scenario: Scenario, entrants: Entrants, captureFrames = false) {
  validateScenario(scenario);
  if (!Array.isArray(entrants) || entrants.length !== 2) throw new Error("Expected two Arena entrants");
  entrants.forEach(validateAgent);
  const started = performance.now();
  const field = new FieldV3(scenario.setup);
  seedDeployment(field, scenario);
  const initial = structuredClone(field.frame);
  const frames: Frame[] = captureFrames ? [initial] : [];
  const decisions: Decision[] = [];
  const decisionMs = { blue: 0, red: 0 };
  const counts = { blue: { opportunities: 0, commands: 0, passes: 0 }, red: { opportunities: 0, commands: 0, passes: 0 } };
  const random = entrants.map((_, index) => rng(scenario.seed * 31 + index));
  field.dispatch({ type: "begin" });
  const maxTicks = Math.round(battleLimitSeconds(scenario.setup.size) / stepSeconds);
  while (field.frame.phase === "battle" && field.frame.tick < maxTicks) {
    const { tick } = field.frame;
    // Arena policies choose before either side mutates the frame.
    const choices = sides.map(side => {
      const index = seat(side, scenario.mirrored), agent = entrants[index];
      if (agent.id === "scripted" || tick % decisionTicks) return undefined;
      const actions = legalActions(field, side);
      const observation = observe(field, side);
      const startedDecision = performance.now();
      const selection = competitive(agent.id) ? decide(agent.id, observation, actions)
        : { index: selectAction(agent.id, observation, actions, random[index]) };
      decisionMs[side] += performance.now() - startedDecision;
      return { tick, side, ...selection };
    });
    // Reverse application order in the return leg. Current actions only mutate their own side.
    for (const side of scenario.mirrored ? ["red", "blue"] as const : sides) {
      const agent = entrants[seat(side, scenario.mirrored)];
      const mark = { side, tick, seconds: tick / 5 };
      if (agent.id === "scripted") {
        const cadence = { Cadet: 35, Officer: 20, Veteran: 12 }[field.setup.difficulty];
        if (tick % cadence && tick % 10) continue;
        counts[side].opportunities++;
        const units = field.frame.units.filter(unit => unit.side === side);
        const before = units.map(unit => JSON.stringify(unit.orders));
        commandV3(field, side);
        const nativeOrders = units.flatMap((unit, index) => before[index] === JSON.stringify(unit.orders) ? [] :
          [{ unit: unit.id, orders: structuredClone(unit.orders) }]);
        counts[side].commands += nativeOrders.length;
        if (nativeOrders.length) decisions.push({ ...mark, nativeOrders });
      } else {
        const choice = choices[side === "blue" ? 0 : 1];
        if (!choice) continue;
        const { tick: decisionTick, side: decisionSide, index } = choice;
        const action = applyChoice(field, side, { tick: decisionTick, side: decisionSide, index });
        counts[side].opportunities++;
        if (action.kind === "pass") counts[side].passes++;
        else counts[side].commands++;
        decisions.push("components" in choice ? { ...mark, action, components: choice.components } : { ...mark, action });
      }
    }
    field.step();
    if (captureFrames) frames.push(structuredClone(field.frame));
  }
  if (!field.frame.result) throw new Error("Arena battle exceeded the engine tick limit");
  const summary = report(field.setup, field.frame, field.events, protocol.rules);
  const result = {
    version: matchVersion, protocol, scenario: structuredClone(scenario), entrants: structuredClone(entrants),
    initial, final: field.frame, decisions, counts, events: field.events, armies: summary.armies,
    meanFitMorale: Object.fromEntries(sides.map(side => {
      const fit = field.frame.units.filter(unit => unit.side === side && unit.alive > 0 && !unit.routing);
      return [side, fit.length ? fit.reduce((sum, unit) => sum + unit.morale, 0) / fit.length : null];
    })),
  };
  const digest = hashRecord(result);
  return { ...result, digest, wallMs: performance.now() - started, frames, decisionMs };
}

export type Match = ReturnType<typeof playMatch>;

function hashRecord(record: object) {
  return createHash("sha256").update(JSON.stringify(record)).digest("hex");
}

/** Verify the recorded decisions and events, then rebuild display frames with the pinned built-ins. */
export function reproduceMatch(expected: Match, captureFrames = true) {
  if (expected.version !== matchVersion) throw new Error("Incompatible Arena recording version");
  const { digest, wallMs: _wallMs, frames: _frames, decisionMs: _decisionMs, ...record } = expected;
  if (hashRecord(record) !== digest) throw new Error("Arena recording digest mismatch");
  const actual = playMatch(expected.scenario, expected.entrants, captureFrames);
  if (actual.digest !== digest) throw new Error("Arena reproduction diverged");
  return actual;
}
