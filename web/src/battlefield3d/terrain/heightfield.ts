// Visual relief for the 3D battlefield. Elevation is presentation only: it never affects play.
//
// Inside the boundary the ground rolls gently (|h| < ~1, low slopes), flattens under roads,
// sinks slightly (<= .25) in marsh and along the river channel. Beyond the boundary larger hills
// rise towards the horizon. Every sampler is O(1) in the field size (a loop over the handful of
// patches) and deterministic for a given battlefield. Original code, no external data.
import type { BattlefieldSetup, HeightSampler } from "../types";
import { fbm, smoothstep } from "./noise";
import { bandAt, planTerrain, type TerrainPlan } from "./plan";

export type Bridge = {
  x: number; y: number;
  /** Half span along x (across the channel) and half width along y (across the road). */
  halfLength: number; halfWidth: number;
  /** Deck height at the abutments. */
  deck: number;
  /** Extra rise of the deck at mid span. */
  rise: number;
};

export type Relief = {
  /** Height of the sculpted ground mesh (river bed carved). */
  ground: HeightSampler;
  /** Ground before the river carve: the water surface sits just below it. */
  uncarved: HeightSampler;
  /** Where things stand: the ground, or the bridge deck on bridges. */
  standing: HeightSampler;
  bridges: Bridge[];
  /** River water level at field y (only meaningful where the plan has a river). */
  waterLevel(y: number): number;
};

export const marshSink = .1;
export const channelDepth = .15;

export function buildRelief(plan: TerrainPlan): Relief {
  const { width: W, height: H, ext, seed, patches, river } = plan;
  const roads = patches.filter(p => p.kind === "road");
  const marshes = patches.filter(p => p.kind === "marsh");
  const hillAmplitude = Math.max(W, H) * .06;

  const low = (x: number, y: number) => fbm(x / 26, y / 26, seed, 1) * .8;
  const natural = (x: number, y: number) => {
    const inner = fbm(x / 26, y / 26, seed, 3) * .82 + fbm(x / 8, y / 8, seed + 7, 1) * .1;
    const dx = Math.max(-x, 0, x - W), dy = Math.max(-y, 0, y - H);
    if (dx <= 0 && dy <= 0) return inner;
    const d = Math.hypot(dx, dy);
    const hills = (fbm(x / 46, y / 46, seed + 31, 3) * .55 + .6) * hillAmplitude * smoothstep(2.5, ext * .55, d);
    const rim = smoothstep(ext * .45, ext * 1.05, d) * hillAmplitude * .65;
    return inner + hills + rim;
  };
  /** Approximate signed distance to a patch ellipse (never overestimates; negative inside). */
  const edgeDistance = (p: (typeof patches)[number], x: number, y: number) =>
    (Math.sqrt(((x - p.x) / p.rx) ** 2 + ((y - p.y) / p.ry) ** 2) - 1) * Math.min(p.rx, p.ry);
  // Transitions are measured in field units (not ellipse-relative), so thin roads and narrow
  // marshes never produce steep banks.
  const roadMask = (x: number, y: number) => {
    let mask = 0;
    for (const p of roads) {
      const d = edgeDistance(p, x, y);
      if (d < 2.6) mask = Math.max(mask, 1 - smoothstep(-.35 * Math.min(p.rx, p.ry), 2.6, d));
    }
    return mask;
  };
  const uncarved = (x: number, y: number) => {
    let h = natural(x, y);
    if (x < -2 || y < -2 || x > W + 2 || y > H + 2) return h;
    let marsh = 0;
    for (const p of marshes) {
      const d = edgeDistance(p, x, y);
      if (d < .6) marsh = Math.max(marsh, 1 - smoothstep(-Math.min(2.2, .6 * Math.min(p.rx, p.ry)), .6, d));
    }
    if (marsh > 0) h = h * (1 - .55 * marsh) - marshSink * marsh;
    const road = roadMask(x, y);
    if (road > 0) h += (low(x, y) - h) * road;
    return h;
  };
  // Bridges wherever a crossing road meets open water in the river channel. The deck covers the
  // road band; elsewhere on road ground the channel is filled in (an embankment), so open water
  // only ever shows on marsh ground or under a deck.
  const bridges: Bridge[] = [];
  if (river) for (const track of plan.roads) {
    if (track.patch === river.causeway || track.band.vertical) continue;
    let y = track.patch.y, centre = river.strip(y).centre, band = bandAt(track, centre);
    for (let i = 0; i < 3 && band; i++) {
      y = band.centre;
      centre = river.strip(y).centre;
      band = bandAt(track, centre);
    }
    if (!band) continue;
    const half = river.strip(y).half;
    if (half < .2) continue;
    const halfLength = half * 1.25 + .7;
    let halfWidth = Infinity;
    for (let k = -1; k <= 1; k += .25) {
      const b = bandAt(track, centre + k * halfLength);
      halfWidth = Math.min(halfWidth, b ? b.half - Math.abs(b.centre - y) : 0);
    }
    halfWidth *= .95;
    if (halfWidth < .3) continue;
    const deck = Math.max(uncarved(centre - halfLength, y), uncarved(centre + halfLength, y)) + .04;
    bridges.push({ x: centre, y, halfLength, halfWidth, deck, rise: Math.min(.22, half * .12) });
  }
  /** 1 on road ground (and just beyond it), except under a bridge deck. */
  const roadBlock = (x: number, y: number) => {
    let block = 0;
    for (const p of roads) {
      const d = edgeDistance(p, x, y);
      if (d < .3) block = Math.max(block, 1 - smoothstep(-.6, .3, d));
    }
    if (block > 0) for (const b of bridges)
      if (Math.abs(x - b.x) <= b.halfLength) block *= smoothstep(-.5, .6, Math.abs(y - b.y) - b.halfWidth);
    return block;
  };
  const carve = (x: number, y: number) => {
    if (!river) return 0;
    const { half, centre } = river.strip(y);
    if (half <= 0) return 0;
    const d = Math.abs(x - centre);
    if (d >= half * 1.25) return 0;
    return (1 - smoothstep(half * .6, half * 1.25, d)) * (1 - roadBlock(x, y));
  };
  const ground = (x: number, y: number) => uncarved(x, y) - channelDepth * carve(x, y);
  const waterLevel = (y: number) => river ? uncarved(river.strip(y).centre, y) - .07 : 0;

  const standing = (x: number, y: number) => {
    const h = ground(x, y);
    for (const b of bridges) {
      const u = (x - b.x) / b.halfLength, v = (y - b.y) / b.halfWidth;
      if (Math.abs(u) <= 1 && Math.abs(v) <= 1) return Math.max(h, b.deck + b.rise * (1 - u * u));
    }
    return h;
  };
  return { ground, uncarved, standing, bridges, waterLevel };
}

/** Pure height sampler for a battle: where figures stand (ground, or bridge decks). */
export function makeHeightField(setup: BattlefieldSetup): HeightSampler {
  return buildRelief(planTerrain(setup)).standing;
}
