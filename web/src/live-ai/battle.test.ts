import { describe, expect, it } from "vitest";
import { CandidateMatch } from "../arena-v2/candidates";
import { createGeneral } from "../arena-v2/general";
import type { ResearchScenario } from "../arena-v2/learning";
import { commandV5 } from "../gameplay/commander-v5";
import { FieldV5 } from "../gameplay/field-v5";
import { snapshot } from "../gameplay/recording";
import { PolicyBattle } from "./battle";
import { PolicyCommander } from "./commander";
import { beginField, generalController, playOut, playSetup, researchSetup } from "./headless";
import { maskedArgmax, type PolicyNetwork } from "./network";
import { actionLength, candidateContext, observeCandidates } from "./observation";
import { policyRecordingVersion, verifyPolicyRecording, type PolicyRecording } from "./recording";

/** Deterministic stand-in for the ONNX network: varied, observation-dependent logits. */
function fakeNetwork(failAt = Infinity): PolicyNetwork & { calls: number } {
  const network = {
    calls: 0,
    async logits(observation: Float32Array) {
      if (network.calls++ >= failAt) throw Error("model crashed");
      let sum = 0;
      for (let i = 0; i < observation.length; i++) sum += observation[i] * ((i % 7) + 1);
      return Float32Array.from({ length: actionLength }, (_, i) => Math.sin(i * 12.9898 + sum * 78.233));
    },
  };
  return network;
}

const scenario: ResearchScenario = { seed: 71001, size: 4, map: "crossroads", mode: "classic", cadence: 10,
  side: "red", roster: "Vanguard", opponentRoster: "Vanguard", opponent: "balanced" };

function recordingOf(battle: PolicyBattle, frames: PolicyRecording["frames"]): PolicyRecording {
  return { version: policyRecordingVersion, policy: { id: "test", encoding: "field-v5-candidates-v1", side: "red", modelSha256: "0" },
    setup: battle.field.setup, commands: battle.commands, fallbackFromTick: battle.fallbackFromTick,
    frames, events: battle.field.events };
}

/** Plays a Play-style battle (scripted-free blue general) while collecting one frame per tick. */
async function recordedBattle(network: PolicyNetwork | null) {
  const setup = playSetup({ size: 4, map: "crossroads", blue: "Vanguard", red: "Bulwark" });
  // A recording starts before `begin`, as in Session, so `begin` is logged at tick 0.
  const battle = new PolicyBattle(new FieldV5(setup), "red",
    network && new PolicyCommander(network, candidateContext(setup, "red")));
  battle.dispatch({ type: "begin" }, "blue");
  const frames = [snapshot(battle.field.frame)];
  const blue = generalController(createGeneral("aggressive", 7), "blue");
  const start = battle.field.frame.tick;
  while (battle.field.frame.phase === "battle") {
    const planned = blue(battle, battle.field.frame.tick - start);
    if (battle.decisionDue) await battle.decide();
    if (planned) battle.dispatch(planned.action, planned.side);
    frames[battle.field.frame.tick] = snapshot(battle.field.frame);
    battle.step();
    frames.push(snapshot(battle.field.frame));
  }
  return { battle, frames };
}

describe("PolicyBattle", () => {
  it("reproduces the research match exactly when driven by the same network", async () => {
    // Reference: the training-time CandidateMatch with actions from the same network and masking.
    const network = fakeNetwork();
    const match = new CandidateMatch(scenario);
    const context = candidateContext(match.match.field.setup, "red");
    for (;;) {
      const { observation, mask } = observeCandidates(match.match.field.frame, context);
      const action = maskedArgmax(await network.logits(observation), mask);
      if (match.advance(action).terminated) break;
    }
    const setup = researchSetup({ size: 4, map: "crossroads", blue: "Vanguard", red: "Vanguard" });
    const battle = new PolicyBattle(beginField(setup), "red", new PolicyCommander(fakeNetwork(), candidateContext(setup, "red")));
    const outcome = await playOut(battle, generalController(createGeneral("balanced", scenario.seed * 2 + 1), "blue"));
    expect(JSON.stringify(battle.field.frame)).toBe(JSON.stringify(match.match.field.frame));
    expect(outcome.result).toEqual(match.match.field.frame.result);
    expect(battle.commander!.stats.illegalSelections).toBe(0);
    expect(battle.commander!.stats.decisions).toBe(match.metrics.decisions);
  }, 60_000);

  it("writes a model-free replay that verifies, and rejects tampering", async () => {
    const { battle, frames } = await recordedBattle(fakeNetwork());
    expect(battle.field.frame.result).toBeTruthy();
    expect(battle.commands.some(command => command.side === "red")).toBe(true);
    const recording = recordingOf(battle, frames);
    expect(verifyPolicyRecording(structuredClone(recording))).toBe(true);
    const tampered = structuredClone(recording);
    const index = tampered.commands.findIndex(command => command.side === "red");
    tampered.commands.splice(index, 1);
    expect(verifyPolicyRecording(tampered)).toBe(false);
    expect(verifyPolicyRecording({ ...structuredClone(recording), fallbackFromTick: 0 })).toBe(false);
  }, 60_000);

  it("falls back to the scripted commander when the model fails mid-battle", async () => {
    const { battle, frames } = await recordedBattle(fakeNetwork(5));
    expect(battle.fallbackReason).toBe("decision-failed");
    expect(battle.fallbackFromTick).toBe(50);
    expect(battle.field.frame.result).toBeTruthy();
    expect(verifyPolicyRecording(recordingOf(battle, frames))).toBe(true);
  }, 60_000);

  it("falls back from the first tick when the model never loads, matching scripted play", async () => {
    const { battle, frames } = await recordedBattle(null);
    expect(battle.fallbackReason).toBe("load-failed");
    expect(battle.fallbackFromTick).toBe(0);
    expect(battle.commands.every(command => command.side === "blue")).toBe(true);
    expect(verifyPolicyRecording(recordingOf(battle, frames))).toBe(true);
    // Same battle with the stock scripted red commander gives the same final frame.
    const setup = playSetup({ size: 4, map: "crossroads", blue: "Vanguard", red: "Bulwark" });
    const reference = new PolicyBattle(beginField(setup), "red");
    reference.fallBack("load-failed");
    let index = 1; // skip the logged begin
    while (reference.field.frame.phase === "battle") {
      while (battle.commands[index]?.tick === reference.field.frame.tick)
        reference.dispatch(battle.commands[index].action, battle.commands[index++].side);
      reference.step();
    }
    expect(JSON.stringify(reference.field.frame)).toBe(JSON.stringify(battle.field.frame));
    expect(typeof commandV5).toBe("function");
  }, 60_000);

  it("is deterministic across runs", async () => {
    const first = await recordedBattle(fakeNetwork());
    const second = await recordedBattle(fakeNetwork());
    expect(JSON.stringify(second.battle.commands)).toBe(JSON.stringify(first.battle.commands));
    expect(JSON.stringify(second.battle.field.frame)).toBe(JSON.stringify(first.battle.field.frame));
  }, 60_000);

  it("times out a hung model and falls back", async () => {
    const setup = playSetup({ size: 4, map: "orchard", blue: "Vanguard", red: "Vanguard" });
    const hung: PolicyNetwork = { logits: () => new Promise(() => undefined) };
    const battle = new PolicyBattle(beginField(setup), "red", new PolicyCommander(hung, candidateContext(setup, "red")), 20);
    await battle.decide();
    expect(battle.fallbackReason).toBe("decision-timeout");
    expect(battle.decisionDue).toBe(false);
  });
});
