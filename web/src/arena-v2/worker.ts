import { parentPort } from "node:worker_threads";
import { playV2, reproduceV2, type ArenaReplay, type Scenario } from "./runner";
import { onlineRecordingView } from "./recording-view";
import { thinFrames } from "./hosted";
import { verifyOnline } from "../multiplayer/match";
import type { MatchRecording } from "../multiplayer/protocol";

if (!parentPort) throw Error("Arena worker requires a parent");
parentPort.once("message", (job: { kind: "match"; scenario: Scenario } |
  { kind: "verify-arena"; recording: ArenaReplay } |
  { kind: "verify-online"; recording: MatchRecording }) => {
  try {
    if (job.kind === "match") {
      const result = playV2(job.scenario, true);
      verifyOnline(result.recording.battle);
      parentPort!.postMessage({ ok: true, result: { ...result, frames: thinFrames(result.frames) } });
    } else if (job.kind === "verify-arena") {
      const result = reproduceV2(job.recording);
      parentPort!.postMessage({ ok: true, result: { ...result, frames: thinFrames(result.frames) } });
    } else {
      const result = onlineRecordingView(job.recording);
      parentPort!.postMessage({ ok: true, result: { ...result, frames: thinFrames(result.frames) } });
    }
  } catch (error) {
    parentPort!.postMessage({ ok: false, error: error instanceof Error ? error.message : "Arena worker failed" });
  }
});
