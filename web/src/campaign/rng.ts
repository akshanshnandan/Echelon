// Seeded randomness and stable hashing for the campaign. No Math.random, no clocks.

/** 32-bit FNV-1a over a string. */
export function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Mulberry32: returns integers in [0, 2^32). */
export function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** A seeded stream bound to a campaign seed, a turn and a purpose tag. */
export function stream(seed: number, turn: number, tag: string) {
  return mulberry32(hash32(`${seed}:${turn}:${tag}`));
}

/** Deterministic Fisher–Yates shuffle of a copy. The input order must itself be deterministic. */
export function shuffled<T>(items: readonly T[], next: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
