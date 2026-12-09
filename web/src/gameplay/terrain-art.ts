// Pure geometry for terrain painting. Every shape returned here lies inside the authoritative
// terrain ellipse from terrain.ts, so the art never suggests ground effects the rules don't apply.
import type { Patch } from "./terrain";
import type { Point } from "./field";

/** Is the point inside (or on) the patch ellipse, with a small tolerance? */
export const insidePatch = (patch: Patch, point: Point, tolerance = 1e-6) =>
  ((point.x - patch.x) / patch.rx) ** 2 + ((point.y - patch.y) / patch.ry) ** 2 <= 1 + tolerance;

/**
 * A road track along the long axis of a road patch: a band of roughly constant width with a
 * gentle meander, narrowing to a point near the tips so it always stays inside the ellipse.
 * Returns the left edge, the right edge (both from one tip to the other) and the centre line.
 */
export function roadBand(patch: Patch, wobble: readonly number[], samples = 64) {
  const vertical = patch.ry > patch.rx;
  const length = vertical ? patch.ry : patch.rx, breadth = vertical ? patch.rx : patch.ry;
  const half = breadth * .5, sway = breadth * .14;
  const left: Point[] = [], right: Point[] = [], centre: Point[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = -1 + 2 * i / samples;
    // Allowed half-width of the ellipse at this point along the axis, with a margin.
    const room = breadth * Math.sqrt(Math.max(0, 1 - t * t)) * .92;
    const phase = wobble.length ? wobble[i % wobble.length] : 0;
    const offset = Math.max(-room, Math.min(room, sway * Math.sin(t * 3.2 + phase) * Math.min(1, room / breadth * 1.4)));
    const width = Math.max(0, Math.min(half, room - Math.abs(offset)));
    const along = t * length;
    const at = (across: number): Point => vertical ? { x: patch.x + across, y: patch.y + along } : { x: patch.x + along, y: patch.y + across };
    left.push(at(offset - width));
    right.push(at(offset + width));
    centre.push(at(offset));
  }
  return { left, right, centre, vertical };
}
