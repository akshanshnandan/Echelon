// Deterministic per-event randomness for presentation effects. Every spawned particle derives its
// variation from the authoritative event id, so replays and seeks rebuild identical effects.

/** Integer hash to [0, 1). */
export function hash01(seed: number): number {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A small seeded generator (mulberry32) keyed by event id and a salt. */
export function seededRandom(eventId: number, salt = 0): () => number {
  let state = Math.floor(hash01(eventId * 7919 + salt * 104729 + 17) * 4294967296) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
