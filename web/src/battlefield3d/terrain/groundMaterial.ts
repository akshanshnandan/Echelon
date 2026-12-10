// Shared ground material for the battlefield and the landscape ring (original procedural code).
//
// Both ground meshes use the same shader additions in field coordinates, so grass tone, grain
// and texture scale continue across the boundary without a seam:
// - broad lush/dry, bleached and light/dark variation from a tiling noise texture (173, 61 and
//   23 unit scales);
// - fine grain at two scales (2.3 and 9.7 units) so the ground stays crisp close to the camera;
// - on the field, a road mask (R track, G ruts) that is sharpened per pixel, so the cart track
//   has crisp, slightly ragged edges and ruts at any zoom although the baked map is coarser;
// - visual-only swells (M-A3): a shading-normal tilt from a ~36-unit noise height, so open
//   ground reads as gently rolling without moving a vertex (picking and placement unaffected).
import * as THREE from "three";
import { lattice, periodicFbm, periodicNoise } from "./noise";

/** Packed-earth colour of the cart track. */
export const trackColour = "#9d8a6a";

/** Generated tile data by key: deterministic, so it is built once per page and shared. */
const tileCache = new Map<string, Uint8Array>();

function dataTexture(key: string, size: number, fill: (data: Uint8Array, i: number, x: number, y: number) => void) {
  let data = tileCache.get(key);
  if (!data) {
    data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      fill(data, i, x, y);
      data[i + 3] = 255;
    }
    tileCache.set(key, data);
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/**
 * Seamless detail tile. R: fine grass grain; G: coarser clumps; B: grit and pebbles for earth.
 * Pixel values average ~0.5 so multiplying by .8 + .4 * value keeps the mean colour.
 */
export function detailTexture(size = 128) {
  return dataTexture(`detail-${size}`, size, (data, i, x, y) => {
    const white = (lattice(x, y, 7) + 1) / 2, white2 = (lattice(x, y, 19) + 1) / 2;
    const blades = periodicFbm(x / 4, y / 4, size / 4, 41, 2);
    data[i] = byte(.5 + blades * .32 + (white - .5) * .42);
    data[i + 1] = byte(.5 + periodicFbm(x / 16, y / 16, size / 16, 53, 3) * .55);
    const pebble = white2 > .985 ? .85 : white2 < .02 ? .18 : .5 + (white - .5) * .3;
    data[i + 2] = byte(pebble + periodicNoise(x / 8, y / 8, size / 8, 61) * .2);
  });
}

/** Seamless broad-variation tile. R: lush/dry; G: light/dark; B: edge wobble. */
export function variationTexture(size = 128) {
  return dataTexture(`variation-${size}`, size, (data, i, x, y) => {
    data[i] = byte(.5 + periodicFbm(x / 16, y / 16, size / 16, 71, 3) * .75);
    data[i + 1] = byte(.5 + periodicFbm(x / 16, y / 16, size / 16, 83, 3) * .75);
    data[i + 2] = byte(.5 + periodicFbm(x / 8, y / 8, size / 8, 97, 2) * .75);
  });
}

const vertexDeclarations = "varying vec2 vField;\n";
const fragmentDeclarations = /* glsl */ `
varying vec2 vField;
uniform sampler2D groundDetail;
uniform sampler2D groundVariation;
#ifdef GROUND_MASK
uniform sampler2D groundMask;
uniform vec3 trackColour;
#endif
`;
const fragmentBody = /* glsl */ `
#include <map_fragment>
{
  // Mid and fine scales are sampled on rotated axes so the tiles never line up into a visible grid.
  vec2 gR1 = mat2(.8, -.6, .6, .8) * vField, gR2 = mat2(.6, .8, -.8, .6) * vField;
  vec4 gV = texture2D(groundVariation, vField / 61.0);
  vec4 gM = texture2D(groundVariation, gR1 / 23.0 + vec2(.37, .71));
  vec4 gB = texture2D(groundVariation, gR2 / 173.0 + vec2(.13, .57));
  vec4 gD = texture2D(groundDetail, vField / 2.3);
  vec4 gC = texture2D(groundDetail, gR2 / 9.7 + vec2(.5, .21));
  // Grass: broad lush/dry tone, light/dark swathes at three scales and grain at two, so a large
  // open field still shows meadow, rough and sun-bleached ground from the wide view.
  vec3 grass = diffuseColor.rgb;
  grass *= mix(vec3(.84, .96, .8), vec3(1.14, 1.06, .8), gV.r);
  grass *= 1.0 + (gM.g - .5) * .3 + (gB.g - .5) * .34;
  float bleached = smoothstep(.56, .78, gB.r) * (.55 + .45 * gV.g);
  grass = mix(grass, grass * vec3(1.2, 1.1, .78), bleached * .7);
  float lush = smoothstep(.6, .8, gM.r) * (1.0 - bleached);
  grass = mix(grass, grass * vec3(.82, .98, .8), lush * .6);
  grass *= (.8 + .4 * gD.r) * (.91 + .18 * gC.g);
#ifdef GROUND_MASK
  vec4 mask = texture2D(groundMask, vMapUv);
  float wobble = (gD.g - .5) * .45 + (gM.b - .5) * .35;
  float aa = fwidth(mask.r) + .02;
  float track = smoothstep(.5 - aa, .5 + aa, mask.r + wobble * .4);
  float aaRut = fwidth(mask.g) + .02;
  float rut = smoothstep(.5 - aaRut, .5 + aaRut, mask.g + wobble * .25) * track;
  vec3 earth = mix(trackColour, diffuseColor.rgb, .3) * (.9 + .2 * gV.g) * (.78 + .44 * gD.b) * (.92 + .16 * gC.g);
  earth *= 1.0 - .32 * rut;
  diffuseColor.rgb = mix(grass, earth, track);
#else
  diffuseColor.rgb = grass;
#endif
}
`;

/** Visual-only ground swells: amplitude (field units) and feature scale of the shading-only relief. */
export const swell = { amplitude: 2.6, scale: 290, step: 1.8 } as const;

const normalBody = /* glsl */ `
#include <normal_fragment_maps>
{
  // Visual-only swells: gentle light and shade from a low-frequency height in field space. Only
  // the shading normal changes; the mesh, picking, movement and figure placement all keep the
  // authoritative heightfield.
  vec2 sq = mat2(.28, -.96, .96, .28) * vField;
  vec2 sOff = vec2(.23, .81);
  float sE = ${swell.step.toFixed(2)};
  float sxp = texture2D(groundVariation, (sq + vec2(sE, 0.)) / ${swell.scale.toFixed(1)} + sOff).r;
  float sxm = texture2D(groundVariation, (sq - vec2(sE, 0.)) / ${swell.scale.toFixed(1)} + sOff).r;
  float szp = texture2D(groundVariation, (sq + vec2(0., sE)) / ${swell.scale.toFixed(1)} + sOff).r;
  float szm = texture2D(groundVariation, (sq - vec2(0., sE)) / ${swell.scale.toFixed(1)} + sOff).r;
  vec2 sGrad = vec2(sxp - sxm, szp - szm) * (${swell.amplitude.toFixed(2)} / (2.0 * sE));
  // Back from the rotated sampling axes to field x/z (transpose of the rotation).
  sGrad = vec2(.28 * sGrad.x - .96 * sGrad.y, .96 * sGrad.x + .28 * sGrad.y);
  normal = normalize(normal + (viewMatrix * vec4(-sGrad.x, 0.0, -sGrad.y, 0.0)).xyz);
}
`;

/**
 * Ground material with the shared detail shader. `mask` (field only) is an RGB texture in the
 * same UV space as `map`: R = cart track, G = wheel ruts, painted with soft edges.
 */
export function groundMaterial(map: THREE.Texture | undefined, mask?: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ map: map ?? null, color: map ? "#ffffff" : "#76813f", roughness: .97, metalness: 0 });
  if (!map || typeof document === "undefined") return material;
  const detail = detailTexture(), variation = variationTexture();
  material.userData.detail = detail;
  material.userData.variation = variation;
  if (mask) material.userData.mask = mask;
  material.onBeforeCompile = shader => {
    shader.uniforms.groundDetail = { value: detail };
    shader.uniforms.groundVariation = { value: variation };
    if (mask) {
      shader.uniforms.groundMask = { value: mask };
      shader.uniforms.trackColour = { value: new THREE.Color(trackColour) };
    }
    shader.vertexShader = vertexDeclarations + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n  vField = position.xz;");
    shader.fragmentShader = (mask ? "#define GROUND_MASK\n" : "") + fragmentDeclarations + shader.fragmentShader
      .replace("#include <map_fragment>", fragmentBody).replace("#include <normal_fragment_maps>", normalBody);
  };
  material.customProgramCacheKey = () => mask ? "echelon-ground-mask" : "echelon-ground";
  return material;
}
