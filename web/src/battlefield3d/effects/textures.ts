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
