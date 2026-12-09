// Terrain plan: the authoritative patches of a battle plus the purely presentational layout that
// is derived from them (road tracks, the river channel). Pure, deterministic, no three.js.
//
// Authoritative data comes from gameplay/terrain.ts (patches/groundAt) and gameplay/terrain-art.ts
// (insidePatch/roadBand). Nothing here changes what the rules see; it only decides where scenery
// is drawn, and every feature is kept inside the ellipse whose ground effect it suggests.
import { dimensions, type Point } from "../../gameplay/field";
import { groundAt, patches as gamePatches, type Patch } from "../../gameplay/terrain";
import { roadBand } from "../../gameplay/terrain-art";
import type { BattlefieldSetup } from "../types";
import { hashString, mulberry } from "./noise";

export type RoadTrack = { patch: Patch; band: ReturnType<typeof roadBand> };

export type RiverPlan = {
  patch: Patch;
  /** The road running along the marsh (a causeway), if any. The channel keeps to one side of it. */
  causeway?: Patch;
  side: 1 | -1;
  /** Channel centre x and half width at field y (half 0 = no open water there). */
  strip(y: number): { centre: number; half: number };
};

export type TerrainPlan = {
  setup: BattlefieldSetup;
  width: number;
  height: number;
  /** Width of the landscape ring beyond each edge of the field. */
  ext: number;
  seed: number;
  legacy: boolean;
  patches: Patch[];
  roads: RoadTrack[];
  river?: RiverPlan;
  orchard: boolean;
};

/**
 * Replicates the random stream of the 2D terrain painting in gameplay/map.ts (seed 342) so the 3D
 * road tracks meander exactly like the 2D ones. Call counts mirror map.ts terrain(): 260 washes x 4,
 * 11000 grass strokes x 4, then per patch in reverse order: road 1 wobble + 160 x 3, woods 48 +
 * 110 x 5, marsh 48 + 90 x 4. If map.ts changes, tracks still stay inside the band (roadBand
 * guarantees it); only the exact 2D/3D meander match is lost.
 */
export function roadWobbles(list: readonly Patch[]) {
  let seed = 342;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 260 * 4 + 11000 * 4; i++) random();
  const result = new Map<Patch, number[]>();
  for (const patch of [...list].reverse()) {
    if (patch.kind === "road") {
      result.set(patch, [random() * Math.PI * 2]);
      for (let i = 0; i < 160 * 3; i++) random();
    } else {
      const calls = patch.kind === "woods" ? 48 + 110 * 5 : 48 + 90 * 4;
      for (let i = 0; i < calls; i++) random();
    }
  }
  return result;
}

export function setupSeed(setup: BattlefieldSetup) {
  return setup.generated
    ? (setup.generated.seed ^ hashString(setup.generated.archetype)) >>> 0
    : hashString(`${setup.map ?? "legacy"}:${setup.size}`);
}

function planRiver(list: readonly Patch[], seed: number, width: number): RiverPlan | undefined {
  const patch = list.find(p => p.kind === "marsh" && p.ry > p.rx * 4);
  if (!patch) return undefined;
  const causeway = list.find(p => p.kind === "road" && p.ry > p.rx && Math.abs(p.x - patch.x) < patch.rx * .6);
  const random = mulberry(seed ^ 0x51f15e);
  const side: 1 | -1 = random() < .5 ? -1 : 1;
  const phase = random() * Math.PI * 2;
  const maxHalf = Math.max(.6, width * .012);
  const strip = (y: number) => {
    const t = (y - patch.y) / patch.ry;
    if (Math.abs(t) >= 1) return { centre: patch.x, half: 0 };
    const outer = patch.rx * Math.sqrt(1 - t * t) * .84;
    const inner = causeway
      ? causeway.rx * Math.sqrt(Math.max(0, 1 - ((y - causeway.y) / causeway.ry) ** 2)) + .35 + (causeway.x - patch.x) * side
      : -outer;
    if (outer <= inner) return { centre: patch.x + side * outer, half: 0 };
    const room = (outer - inner) / 2;
    const mid = (outer + inner) / 2 + Math.sin(y * .11 + phase) * room * .18;
    return { centre: patch.x + side * mid, half: Math.min(maxHalf, room * .68) };
  };
  return { patch, causeway, side, strip };
}

export function planTerrain(setup: BattlefieldSetup): TerrainPlan {
  const { width, height } = dimensions(setup.size);
  const seed = setupSeed(setup);
  const legacy = setup.map === undefined;
  const list = legacy ? [] : gamePatches(setup.size, setup.map!, setup.generated);
  const wobbles = roadWobbles(list);
  const roads = list.filter(p => p.kind === "road").map(patch => ({ patch, band: roadBand(patch, wobbles.get(patch) ?? []) }));
  const river = !legacy && setup.generated?.archetype === "river" ? planRiver(list, seed, width) : undefined;
  return { setup, width, height, ext: Math.max(width, height) * .75, seed, legacy, patches: list, roads, river,
    orchard: setup.map === "orchard" && !setup.generated };
}

export const ground = (plan: TerrainPlan, point: Point) => plan.legacy ? "open" : groundAt(plan.patches, point);

/** Ellipse test against a patch shrunk by `margin` field units on each axis. */
export function insideShrunk(patch: Patch, x: number, y: number, margin: number) {
  const rx = patch.rx - margin, ry = patch.ry - margin;
  if (rx <= 0 || ry <= 0) return false;
  return ((x - patch.x) / rx) ** 2 + ((y - patch.y) / ry) ** 2 <= 1;
}

/** Centre y (horizontal band) or x (vertical band) of a road track and its half width near a coordinate. */
export function bandAt(track: RoadTrack, along: number) {
  const { left, right, centre, vertical } = track.band;
  const key = (p: Point) => vertical ? p.y : p.x;
  const across = (p: Point) => vertical ? p.x : p.y;
  if (along <= key(centre[0]) || along >= key(centre[centre.length - 1])) return undefined;
  let i = 0;
  while (i < centre.length - 2 && key(centre[i + 1]) < along) i++;
  const t = (along - key(centre[i])) / (key(centre[i + 1]) - key(centre[i]) || 1);
  const lerp = (a: Point, b: Point) => across(a) + (across(b) - across(a)) * t;
  return { centre: lerp(centre[i], centre[i + 1]), half: Math.abs(lerp(right[i], right[i + 1]) - lerp(left[i], left[i + 1])) / 2 };
}
