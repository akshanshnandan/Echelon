// Procedurally generated effect textures (original assets, no files). Built as DataTextures so
// they work without a 2D canvas context (tests, workers) and cost nothing to download.
import * as THREE from "three";
import { hash01 } from "./random";

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Bilinear value noise on an integer lattice, seeded. */
function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (i: number, j: number) => hash01(i * 374761 + j * 668265 + seed * 1013);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const fbm = (x: number, y: number, seed: number) =>
  valueNoise(x, y, seed) * 0.55 + valueNoise(x * 2.1, y * 2.1, seed + 1) * 0.3 + valueNoise(x * 4.3, y * 4.3, seed + 2) * 0.15;

/** RGBA pixels for a 2-tile atlas (tile 0 soft billowing puff, tile 1 muzzle flash), size*2 x size. */
export function effectAtlasPixels(size = 64): Uint8Array {
  const width = size * 2, data = new Uint8Array(width * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < width; x++) {
    const tile = x < size ? 0 : 1;
    const px = ((x % size) + 0.5) / size * 2 - 1, py = (y + 0.5) / size * 2 - 1;
    const d = Math.hypot(px, py);
    let r = 1, g = 1, b = 1, a: number;
    if (tile === 0) {
      const n = fbm(px * 2.6 + 5, py * 2.6 + 5, 11);
      a = smoothstep(1, 0.15, d + (n - 0.5) * 0.55) * (0.62 + 0.38 * fbm(px * 4 + 9, py * 4 + 9, 23));
      const shade = 0.86 + 0.14 * n - 0.06 * Math.max(0, py);
      r = g = b = shade;
    } else {
      const angle = Math.atan2(py, px);
      const rays = Math.pow(Math.abs(Math.cos(angle * 2.5)), 10) * Math.exp(-d * 3.2);
      const core = Math.exp(-d * d * 9);
      a = Math.min(1, core * 1.15 + rays * 0.8) * smoothstep(1, 0.75, d);
      r = 1; g = 0.93 + 0.07 * core; b = 0.78 + 0.22 * core;
    }
    const i = (y * width + x) * 4;
    data[i] = Math.round(r * 255); data[i + 1] = Math.round(g * 255); data[i + 2] = Math.round(b * 255);
    data[i + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
  }
  return data;
}

/**
 * RGBA pixels for a 2x2 atlas of wispy black-powder smoke puffs (four variants, `cell` px each).
 * Technique adapted from Echelon's own trailer renderer (trailers/engine/fx.js `smokeAtlas`,
 * commit b5fabbe, original project code): a few hundred small soft blobs clustered in irregular
 * lobes, then fbm erosion so the edges break up into wisps instead of reading as ovals. Re-done
 * without a 2D canvas (pure arrays) so it also runs in tests and workers.
 */
export function smokeAtlasPixels(cell = 128): Uint8Array {
  const width = cell * 2, alpha = new Float32Array(width * width), k = cell / 256;
  let state = 77;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * cell + cell / 2, oy = Math.floor(v / 2) * cell + cell / 2;
    const lobes: [number, number, number][] = [];
    for (let l = 0; l < 4; l++) {
      const a = random() * Math.PI * 2, d = (18 + random() * 34) * k;
      lobes.push([ox + Math.cos(a) * d, oy + Math.sin(a) * d * 0.8, (26 + random() * 22) * k]);
    }
    lobes.push([ox, oy, 46 * k]);
    for (let i = 0; i < 260; i++) {
      const lobe = lobes[Math.floor(random() * lobes.length)], a = random() * Math.PI * 2, d = Math.pow(random(), 0.8) * lobe[2];
      const x = lobe[0] + Math.cos(a) * d, y = lobe[1] + Math.sin(a) * d, rad = (6 + random() * 20) * k, peak = 0.035 + random() * 0.06;
      const x0 = Math.max(0, Math.floor(x - rad)), x1 = Math.min(width - 1, Math.ceil(x + rad));
      const y0 = Math.max(0, Math.floor(y - rad)), y1 = Math.min(width - 1, Math.ceil(y + rad));
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const r = Math.hypot(px + 0.5 - x, py + 0.5 - y) / rad;
        if (r >= 1) continue;
        // Radial gradient stops 0 -> peak, 0.5 -> 0.55 peak, 1 -> 0, composited "over".
        const g = r < 0.5 ? peak * (1 - 0.9 * r) : peak * 0.55 * (2 - 2 * r);
        const o = py * width + px;
        alpha[o] = g + alpha[o] * (1 - g);
      }
    }
  }
  const data = new Uint8Array(width * width * 4), peaks = [0, 0, 0, 0], shades = new Float32Array(width * width);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const lx = (x % cell) / cell - 0.5, ly = (y % cell) / cell - 0.5, rr = Math.hypot(lx, ly) * 2.05;
    const n = fbm(x / (34 * k), y / (34 * k), 91), n2 = fbm(x / (11 * k) + 40, y / (11 * k) + 17, 92);
    const erode = smoothstep(0.28, 0.72, n * 0.8 + n2 * 0.2 + (1 - rr) * 0.35);
    const o = y * width + x;
    alpha[o] *= Math.min(1, Math.max(0, 1 - rr) * 2.4) * erode * (0.75 + 0.5 * n2);
    const cellIndex = (x < cell ? 0 : 1) + (y < cell ? 0 : 2);
    peaks[cellIndex] = Math.max(peaks[cellIndex], alpha[o]);
    // Gentle self-shading: denser cores and the underside a little darker.
    shades[o] = 0.8 + 0.16 * n2 + 0.06 * (1 - n) - 0.07 * Math.max(0, ly * 2);
  }
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const o = y * width + x, cellIndex = (x < cell ? 0 : 1) + (y < cell ? 0 : 2);
    const a = peaks[cellIndex] > 0 ? alpha[o] / peaks[cellIndex] * 0.95 : 0, s = Math.round(Math.min(1, shades[o]) * 255);
    data[o * 4] = s; data[o * 4 + 1] = s; data[o * 4 + 2] = s; data[o * 4 + 3] = Math.round(a * 255);
  }
  return data;
}

/** RGBA pixels for a churned-earth scorch of a roundshot graze. */
export function churnedEarthPixels(size = 64): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = (x + 0.5) / size * 2 - 1, py = (y + 0.5) / size * 2 - 1;
    // Elongated along +x (the shot's direction of travel once rotated).
    const d = Math.hypot(px * 0.8, py * 1.25);
    const n = fbm(px * 3 + 3, py * 3 + 3, 41), speck = valueNoise(px * 16 + 50, py * 16 + 50, 7);
    const a = smoothstep(1, 0.35, d + (n - 0.5) * 0.6) * (0.75 + 0.25 * speck);
    const dark = 0.75 + 0.5 * n * speck;
    const i = (y * size + x) * 4;
    data[i] = Math.round(Math.min(255, 78 * dark)); data[i + 1] = Math.round(Math.min(255, 58 * dark));
    data[i + 2] = Math.round(Math.min(255, 38 * dark)); data[i + 3] = Math.round(a * 255);
  }
  return data;
}

function dataTexture(data: Uint8Array, width: number, height: number) {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export const createEffectAtlas = (size = 64) => dataTexture(effectAtlasPixels(size), size * 2, size);
export const createChurnedEarthTexture = (size = 64) => dataTexture(churnedEarthPixels(size), size, size);
export const createSmokeAtlas = (cell = 128) => dataTexture(smokeAtlasPixels(cell), cell * 2, cell * 2);
