import { active, distance } from "../gameplay/field";
import type { General } from "./general";

/** Trusted local example. Keep existing orders and send idle units toward one objective. */
export function createObjectivePatrol(): General {
  return {
    decide({ frame, side, points }) {
      const point = points[Math.floor(points.length / 2)];
      const unit = frame.units.find(candidate => candidate.side === side && active(candidate) &&
        candidate.orders.length === 0 && distance(candidate, point) > 3);
      return unit ? { type: "order", ids: [unit.id], point } : null;
    },
  };
}
