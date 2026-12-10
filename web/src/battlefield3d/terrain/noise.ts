// Deterministic noise and random helpers for the 3D terrain. Original code, no external assets.
// Everything here is pure and seeded so the same battlefield always produces the same scenery.

/** Small fast seeded PRNG (mulberry32 variant) returning values in [0, 1). */
export function mulberry(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a string hash. */
export function hashString(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

/** Hash of an integer lattice point to [-1, 1). */
export function lattice(ix: number, iy: number, seed: number) {
  let hash = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 0x27d4eb2d);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296 * 2 - 1;
}

/** Smooth 2D value noise in [-1, 1]. */
export function valueNoise(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy, seed), b = lattice(ix + 1, iy, seed);
  const c = lattice(ix, iy + 1, seed), d = lattice(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Fractal value noise in [-1, 1]. */
export function fbm(x: number, y: number, seed: number, octaves: number) {
  let sum = 0, amplitude = 1, norm = 0, frequency = 1;
  for (let octave = 0; octave < octaves; octave++) {
    sum += amplitude * valueNoise(x * frequency, y * frequency, seed + octave * 1013);
    norm += amplitude;
    amplitude *= .5;
    frequency *= 2.03;
  }
  return sum / norm;
}

/** Value noise in [-1, 1] whose lattice repeats every `period` cells (seamless tiles). */
export function periodicNoise(x: number, y: number, period: number, seed: number) {
  const wrap = (i: number) => ((i % period) + period) % period;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = lattice(wrap(ix), wrap(iy), seed), b = lattice(wrap(ix + 1), wrap(iy), seed);
  const c = lattice(wrap(ix), wrap(iy + 1), seed), d = lattice(wrap(ix + 1), wrap(iy + 1), seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Fractal periodic noise in [-1, 1] over a tile of `period` base cells (octaves double the period). */
export function periodicFbm(x: number, y: number, period: number, seed: number, octaves: number) {
  let sum = 0, amplitude = 1, norm = 0, frequency = 1;
  for (let octave = 0; octave < octaves; octave++) {
    sum += amplitude * periodicNoise(x * frequency, y * frequency, period * frequency, seed + octave * 1013);
    norm += amplitude;
    amplitude *= .5;
    frequency *= 2;
  }
  return sum / norm;
}

export const clamp01 = (value: number) => value < 0 ? 0 : value > 1 ? 1 : value;
export function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
