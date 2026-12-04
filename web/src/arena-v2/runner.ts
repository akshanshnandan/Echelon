import { budgetFor, draft, sizes, type Size } from "../gameplay/catalog";
import { battleLimitSeconds, centerOf, dimensions, stepSeconds, type Event, type Frame, type Side } from "../gameplay/field";
import { legalArmyV3 } from "../gameplay/rules-v3";
import { stableMovement } from "../gameplay/rules-v5";
import { OnlineMatch, verifyOnline } from "../multiplayer/match";
import type { MatchRecording } from "../multiplayer/protocol";
import { agentProtocol, createGeneral, policyIds, type Observation, type PolicyId, type Roster } from "./general";

export const replayVersion = "arena-v2-match-v1";
const sides = ["blue", "red"] as const;
export type Scenario = { seed: number; size: Size; map: "crossroads" | "orchard" | "countryside";
  blue: PolicyId; red: PolicyId; swapped: boolean; cadence: number; rosters?: [Roster, Roster] };
export type ArenaReplay = { version: typeof replayVersion; scenario: Scenario; battle: MatchRecording };
type SeatMetrics = { offered: number; accepted: number; rejected: number; policyMs: number; peakMs: number };

const presets = ["Vanguard", "Bulwark", "Outriders"];
export function playV2(scenario: Scenario, capture = false) {
  const { seed, size, map, blue, red, swapped, cadence } = scenario;
  if (!Number.isInteger(seed) || seed < 1000 || seed > 1999 || !sizes.includes(size) ||
      !["crossroads", "orchard", "countryside"].includes(map) || !policyIds.includes(blue) || !policyIds.includes(red) ||
      typeof swapped !== "boolean" || !Number.isInteger(cadence) || cadence < 5 || cadence > 30)
    throw Error("Unsupported development scenario");
  const budget = budgetFor(size);
  const rosters = scenario.rosters ?? [draft(presets[seed % 3], size), draft(presets[(seed + 1) % 3], size)];
  if (!Array.isArray(rosters) || rosters.length !== 2 || !rosters.every(army => legalArmyV3(army, size, budget)))
    throw Error("Invalid Arena rosters");
  const match = new OnlineMatch({ size, budget, map: map === "orchard" ? map : "crossroads", difficulty: "Officer",
    movement: stableMovement, mode: map === "countryside" ? "multiple" : "classic",
    ...(map === "countryside" ? { generated: { seed, archetype: map } } : {}),
    blue: rosters[swapped ? 1 : 0], red: rosters[swapped ? 0 : 1] });
  const agents = [createGeneral(blue, seed * 2), createGeneral(red, seed * 2 + 1)];
  const seat = (side: Side) => (side === "blue") !== swapped ? 0 : 1;
  const metrics = Object.fromEntries(sides.map(side =>
    [side, { offered: 0, accepted: 0, rejected: 0, policyMs: 0, peakMs: 0 }])) as Record<Side, SeatMetrics>;
  const { width, height } = dimensions(size);
  const points = map === "countryside" ? [.28, .5, .72].map(fraction => ({ x: width / 2, y: height * fraction })) : [centerOf(size)];
  const frames: Frame[] = [];
  const max = battleLimitSeconds(size) / stepSeconds;
  const started = performance.now();
  while (match.field.frame.phase === "battle" && match.field.frame.tick < max) {
    const tick = match.field.frame.tick;
    if (tick % cadence === 0) {
      const decisions = sides.map(side => {
        const observation: Observation = { protocol: agentProtocol, side, size, width, height, points,
          frame: structuredClone(match.field.frame) };
        const start = performance.now();
        const action = agents[seat(side)].decide(observation);
        const elapsed = performance.now() - start;
        if (elapsed > 2000) throw Error("Trusted policy exceeded the local execution watchdog");
        const stat = metrics[side];
        stat.offered++;
        stat.policyMs += elapsed;
        stat.peakMs = Math.max(stat.peakMs, elapsed);
        return { side, action };
      });
      if (swapped) decisions.reverse();
      for (const { side, action } of decisions) if (action) {
        if (match.submit(side, action)) metrics[side].accepted++;
        else metrics[side].rejected++;
      }
    }
    if (capture) frames.push(structuredClone(match.field.frame));
    match.step();
  }
  const battle = match.recording();
  if (capture) frames.push(battle.final);
  const recording: ArenaReplay = { version: replayVersion, scenario: structuredClone(scenario), battle };
  return { recording, frames, events: match.field.events as Event[], metrics, elapsedMs: performance.now() - started };
}

export function reproduceV2(expected: ArenaReplay) {
  if (expected.version !== replayVersion) throw Error("Unsupported V2 Arena recording");
  verifyOnline(expected.battle);
  const result = playV2(expected.scenario, true);
  if (result.recording.battle.digest !== expected.battle.digest) throw Error("V2 Arena policy reproduction diverged");
  return result;
}
