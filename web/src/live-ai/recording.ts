import type { Event, Frame, Setup } from "../gameplay/field";
import { FieldV5 } from "../gameplay/field-v5";
import type { LoggedCommand } from "./battle";
import { stepWithoutRedCommander } from "./battle";

/**
 * Versioned single-player replay for battles against a learned commander. The original
 * `Recording`/`verify()` format re-runs the scripted red commander and stores actions without a side,
 * so it cannot describe these battles; it is left unchanged. This format stores every command with its
 * side plus the tick from which the scripted fallback commanded the policy side, so verification is
 * model-free and deterministic.
 */
export const policyRecordingVersion = "field-v5-policy-v1";

export type PolicyRecording = {
  version: typeof policyRecordingVersion;
  policy: { id: string; encoding: string; side: "red"; modelSha256: string };
  setup: Setup;
  commands: LoggedCommand[];
  fallbackFromTick: number | null;
  frames: readonly Frame[];
  events: readonly Event[];
};

export function verifyPolicyRecording(recording: PolicyRecording) {
  const { setup, commands, frames, events, fallbackFromTick } = recording;
  if (recording.version !== policyRecordingVersion || recording.policy?.side !== "red" || !Array.isArray(commands) ||
      commands.length > 20_000 || !Array.isArray(frames) || frames.length > 1276 || frames.at(-1)?.phase !== "result" ||
      !Array.isArray(events) || (fallbackFromTick !== null && !Number.isSafeInteger(fallbackFromTick))) return false;
  const field = new FieldV5(setup);
  let index = 0;
  for (const [i, frame] of frames.entries()) {
    while (commands[index]?.tick === field.frame.tick) {
      const { side, action } = commands[index++];
      if ((side !== "blue" && side !== "red") || !field.dispatch(action, side)) return false;
    }
    if (frame.tick !== i || JSON.stringify(field.frame) !== JSON.stringify(frame)) return false;
    if (i < frames.length - 1) {
      if (field.frame.phase !== "battle") return false;
      stepWithoutRedCommander(field, fallbackFromTick !== null && field.frame.tick >= fallbackFromTick ? "red" : null);
    }
  }
  return index === commands.length && JSON.stringify(field.events) === JSON.stringify(events);
}

export function readPolicyRecording(text: string): PolicyRecording {
  if (text.length > 24_000_000) throw new Error("Recording is too large.");
  try {
    const value = JSON.parse(text) as PolicyRecording;
    if (value?.version === policyRecordingVersion && verifyPolicyRecording(value)) return value;
  } catch {
    // Fall through to the shared error.
  }
  throw new Error("This file could not be verified as a Learned General replay.");
}
