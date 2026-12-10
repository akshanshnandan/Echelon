// Pure layout for how the battlefield meets the country around it, and for the narrow road
// track drawn inside each authoritative road patch. No three.js or canvas here, so the rules
// ("the track stays inside its band", "the fence stays outside the boundary") can be tested.
//
// The playable field must not read as a tile dropped on farmland: a pasture margin of irregular
// width continues the field's grass beyond the boundary, and crops only start further out. The
// boundary itself stays visible through in-world cues (marker stakes and broken fence lines).
import type { Point } from "../../gameplay/field";
import { fbm } from "./noise";
import type { RoadTrack, TerrainPlan } from "./plan";

/** Grass colour shared by the field and the pasture margin, so the seam has no colour step. */
export const meadowColour = "#76813f";

/** Distance from (x, y) to the field rectangle; 0 inside. */
export const fieldDistance = (plan: Pick<TerrainPlan, "width" | "height">, x: number, y: number) =>
  Math.hypot(Math.max(-x, 0, x - plan.width), Math.max(-y, 0, y - plan.height));

export const meadowMin = 6, meadowMax = 19;

/**
 * Width of the pasture margin beyond the boundary next to (x, y). It depends only on the nearest
 * boundary point, so the margin is an offset contour of the field with an irregular width.
 */
export function meadowWidth(plan: Pick<TerrainPlan, "width" | "height" | "seed">, x: number, y: number) {
  const qx = Math.min(plan.width, Math.max(0, x)), qy = Math.min(plan.height, Math.max(0, y));
  const width = 12.5 + 9 * fbm(qx / 19, qy / 19, plan.seed + 91, 2);
  return Math.min(meadowMax, Math.max(meadowMin, width));
}

/** Is (x, y) inside the field or its pasture margin? */
export const inMeadow = (plan: Pick<TerrainPlan, "width" | "height" | "seed">, x: number, y: number) =>
  fieldDistance(plan, x, y) <= meadowWidth(plan, x, y);

/** Outer edge of the pasture margin: a closed loop around the field (rounded at the corners). */
export function meadowContour(plan: Pick<TerrainPlan, "width" | "height" | "seed">, step = 2): Point[] {
  const { width: W, height: H } = plan;
  const points: Point[] = [];
  const push = (px: number, py: number, nx: number, ny: number) => {
    const w = meadowWidth(plan, px, py);
    points.push({ x: px + nx * w, y: py + ny * w });
  };
  const arc = (cx: number, cy: number, from: number) => {
    for (let k = 1; k < 6; k++) { const a = from + k / 6 * Math.PI / 2; push(cx, cy, Math.cos(a), Math.sin(a)); }
  };
  for (let x = 0; x < W; x += step) push(x, 0, 0, -1);
  arc(W, 0, -Math.PI / 2);
  for (let y = 0; y < H; y += step) push(W, y, 1, 0);
  arc(W, H, 0);
  for (let x = W; x > 0; x -= step) push(x, H, 0, 1);
  arc(0, H, Math.PI / 2);
  for (let y = H; y > 0; y -= step) push(0, y, -1, 0);
  arc(0, 0, Math.PI);
  return points;
}

// ---------------------------------------------------------------------------------------------
// Road track: the authoritative road patch is the area of effect (and the 2D map draws all of
// it), but a period road is a cart track a little wider than a marching column. The 3D view
// draws that track along the band's centre line, never wider than the band, and lets it fade
// out where the patch narrows at its tips instead of ending in a point.

/** Half width of the drawn cart track in field units (a regiment column is 1.2 wide). */
export const trackHalf = .78;
/** Distance from the centre line to each wheel rut. */
export const rutOffset = .36;

export type TrackSample = { centre: Point; half: number; fade: number };

/** Samples along a road track: centre point, drawn half width and opacity (0 at the tips). */
export function trackSamples(track: RoadTrack): TrackSample[] {
  const { left, right, centre, vertical } = track.band;
  return centre.map((c, i) => {
    const room = Math.abs(vertical ? right[i].x - left[i].x : right[i].y - left[i].y) / 2;
    const half = Math.min(trackHalf, room);
    return { centre: c, half, fade: Math.max(0, Math.min(1, (room / trackHalf - .35) / .65)) };
  });
}

/** Closed outline of the drawn track (left edge, then right edge reversed). */
export function trackOutline(track: RoadTrack): Point[] {
  const { vertical } = track.band;
  const samples = trackSamples(track);
  const side = (sign: number) => samples.map(({ centre, half }) =>
    vertical ? { x: centre.x + sign * half, y: centre.y } : { x: centre.x, y: centre.y + sign * half });
  return [...side(-1), ...side(1).reverse()];
}

// ---------------------------------------------------------------------------------------------
// Boundary fence: short runs of low post-and-rail fence just outside the boundary, broken by
// gaps and left open where a road leaves the field. Scenery only; units never cross it because
// movement is clamped to the field by the rules, not by this fence.

export type FenceRun = { x: number; y: number; length: number; vertical: boolean };
/** Offset of the fence line outside the boundary. */
export const fenceOffset = 1.3;

export function roadExits(plan: TerrainPlan): Point[] {
  const exits: Point[] = [];
  for (const { band } of plan.roads) for (const end of [band.centre[0], band.centre[band.centre.length - 1]]) {
    const edge = Math.min(end.x, plan.width - end.x, end.y, plan.height - end.y);
    if (edge < 8) exits.push(end);
  }
  return exits;
}

export function boundaryFence(plan: TerrainPlan, random: () => number): FenceRun[] {
  const { width: W, height: H } = plan;
  const runs: FenceRun[] = [];
  const exits = roadExits(plan);
  const o = fenceOffset;
  const edge = (fixed: number, from: number, to: number, vertical: boolean) => {
    let at = from + 2 + random() * 6;
    while (at < to - 3) {
      const length = Math.min(to - 1 - at, 4 + random() * 9);
      const mid = at + length / 2;
      const x = vertical ? fixed : mid, y = vertical ? mid : fixed;
      const nearExit = exits.some(e => vertical ? Math.abs(e.y - y) < length / 2 + 3.5 && Math.abs(e.x - x) < 12
        : Math.abs(e.x - x) < length / 2 + 3.5 && Math.abs(e.y - y) < 12);
      if (length > 2.5 && !nearExit) runs.push({ x, y, length, vertical });
      at += length + 2.5 + random() * 8;
    }
  };
  edge(-o, -o, W + o, false);
  edge(H + o, -o, W + o, false);
  edge(-o, -o, H + o, true);
  edge(W + o, -o, H + o, true);
  return runs;
}
