import { createHash } from "node:crypto";
import { battleLimitSeconds, stepSeconds, type Setup } from "../gameplay/field";
import { FieldV5 } from "../gameplay/field-v5";
import { advance, snapshot, type Recording } from "../gameplay/recording";
import { validSetupV5 } from "../gameplay/rules-v3";
import { stableMovement, version5 } from "../gameplay/rules-v5";

export const tacticalReplay = "arena-tactical-replay-v1";

export function generateTactical(setup: Setup, actions: Recording["actions"]) {
  if (!validSetupV5(setup) || setup.movement !== stableMovement ||
      !Array.isArray(actions) || actions.length > 400) throw new Error("Invalid tactical replay setup or action stream");
  const field = new FieldV5(setup);
  const frames = [];
  const limit = battleLimitSeconds(setup.size) / stepSeconds;
  let cursor = 0;
  while (!field.frame.result && field.frame.tick <= limit) {
    while (actions[cursor]?.tick === field.frame.tick) {
      if (!field.dispatch(actions[cursor++].action)) throw new Error("Tactical replay order rejected");
    }
    if (field.frame.phase !== "battle") throw new Error("Tactical replay has no battle start");
    frames.push(snapshot(field.frame));
    advance(field);
  }
  if (!field.frame.result || cursor !== actions.length) throw new Error("Tactical replay did not reproduce all actions and a result");
  const final = snapshot(field.frame);
  frames.push(final);
  const data = { version: tacticalReplay, rules: version5, setup, actions, events: field.events, final };
  const digest = createHash("sha256").update(JSON.stringify({ ...data, frames })).digest("hex");
  return { recording: { ...data, digest }, frames };
}

export function reproduceTactical(expected: ReturnType<typeof generateTactical>["recording"]) {
  if (expected.version !== tacticalReplay || expected.rules !== version5) throw new Error("Unsupported tactical replay");
  const actual = generateTactical(expected.setup, expected.actions);
  if (actual.recording.digest !== expected.digest ||
      JSON.stringify(actual.recording.events) !== JSON.stringify(expected.events) ||
      JSON.stringify(actual.recording.final) !== JSON.stringify(expected.final)) throw new Error("Tactical replay digest mismatch");
  return actual;
}
