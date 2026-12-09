import type { Frame } from "../gameplay/field";
import { OnlineMatch, verifyOnline } from "../multiplayer/match";
import type { MatchRecording } from "../multiplayer/protocol";

export function walkVerifiedRecording(recording: MatchRecording, visitFrame: (frame: Frame) => void,
  beforeCommand?: (entry: MatchRecording["commands"][number], match: OnlineMatch) => void) {
  verifyOnline(recording);
  const match = new OnlineMatch(recording.setup);
  let index = 0;
  while (match.field.frame.phase === "battle") {
    while (recording.commands[index]?.tick === match.field.frame.tick) {
      const entry = recording.commands[index++];
      beforeCommand?.(entry, match);
      if (!match.submit(entry.side, entry.action)) throw Error("Verified command rejected during playback");
    }
    visitFrame(match.field.frame);
    match.step();
  }
  visitFrame(match.field.frame);
  return match.field.events;
}

export function onlineRecordingView(recording: MatchRecording) {
  const frames: Frame[] = [];
  const events = walkVerifiedRecording(recording, frame => frames.push(structuredClone(frame)));
  return { recording, frames, events };
}
