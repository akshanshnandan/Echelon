// Shared presentation scale for the 3D battlefield. Field units are the authoritative unit of
// distance (1 three.js unit = 1 field unit). Figures are drawn at a readable, slightly heroic
// scale: a regiment's footprint matches the 2D tactical body (map.ts) so selection rings,
// order previews and figures agree in both renderers.
import { artillery, mounted, type UnitKind } from "../gameplay/catalog";

export type Layout = "line" | "column" | "square";

/** Standing infantryman height to the top of the head (headgear adds ~15%). */
export const soldierHeight = 0.42;
/** Height above ground of a musket muzzle when presenting. */
export const muzzleHeight = 0.33;

/**
 * Regiment footprint in field units. `front` runs across the facing direction, `depth` along it.
 * The regiment's authoritative position is the centre of this footprint.
 */
export function regimentFootprint(kind: UnitKind, layout: Layout): { front: number; depth: number } {
  if (artillery(kind)) return { front: 1.9, depth: 1.5 };
  if (mounted(kind)) return layout === "column" ? { front: 1.1, depth: 2.4 } : { front: 2.4, depth: 1.3 };
  if (layout === "square") return { front: 1.5, depth: 1.5 };
  if (layout === "column") return { front: 1.2, depth: 2.0 };
  return { front: 2.1, depth: kind === "pike" ? 1.2 : 0.95 };
}

/** Field facing angle (atan2 in field x/y) to a three.js rotation about +Y for a +X-forward model. */
export const yawFromFacing = (facing: number) => -facing;

/** Ticks a volley takes to roll from one flank of the line to the other (fire by files). */
export const volleyRippleTicks = 0.6;

/**
 * Presentation-only delay, in ticks after the authoritative volley event, at which the file at
 * `lateral` (field units across the facing, +lateral = the line's right as drawn) discharges.
 * The muzzle flashes (effects) and each musketeer's recoil (soldiers) both use it, so flash and
 * recoil coincide and the volley ripples down the line instead of popping at random.
 */
export function volleyDelay(lateral: number, half: number) {
  if (!(half > 0)) return 0;
  return volleyRippleTicks * Math.min(1, Math.max(0, (half - lateral) / (2 * half)));
}
