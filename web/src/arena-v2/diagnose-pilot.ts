import { distance, type Point, type Side } from "../gameplay/field";
import { walkVerifiedRecording } from "./recording-view";
import type { MatchRecording } from "../multiplayer/protocol";

/** Inspect recorded decisions against pre-command authoritative snapshots. */
export function diagnosePilot(recording: MatchRecording, side: Side) {
  const counts = { commands: 0, retreatMoves: 0, forwardMoves: 0, targetedOrders: 0, holds: 0,
    inFlightReplacements: 0, directionReversals: 0 };
  const targets = new Map<number, Point>();
  const direction = side === "blue" ? 1 : -1;
  walkVerifiedRecording(recording, () => {}, ({ side: actingSide, action }, episode) => {
    if (actingSide !== side) return;
    counts.commands++;
    if (action.type === "hold") counts.holds++;
    if (action.type !== "order") return;
    const unit = episode.field.unit(action.ids[0])!;
    const x = action.point.x - unit.x;
    const y = action.point.y - unit.y;
    if (action.target !== undefined) counts.targetedOrders++;
    else if (x * direction < -3) counts.retreatMoves++;
    else if (x * direction > 3) counts.forwardMoves++;
    const current = unit.orders[0];
    const previous = targets.get(unit.id);
    if (current && distance(unit, current.point) > 3) counts.inFlightReplacements++;
    if (previous && (previous.x - unit.x) * x + (previous.y - unit.y) * y < -9)
      counts.directionReversals++;
    targets.set(unit.id, action.point);
  });
  return { digest: recording.digest, side, ...counts, control: recording.final.control,
    destinations: Object.fromEntries(targets), outcome: recording.final.result };
}
