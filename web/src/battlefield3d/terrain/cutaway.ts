// Camera cut-away for trees: screen-door (dither) discard of tree fragments that would hide the
// regiments the camera is looking at. Presentation only.
//
// A fragment is cut when it lies inside a vertical capsule (radius R at the camera widening to
// R + WIDEN at the target, 1-unit smooth edge) around
// the ground footprint of the camera->target sight line AND is not well below that line (so only
// the parts that actually occlude are cut: near the target everything, further back only crowns
// that rise into the line), or when it is within NEAR units of the camera. The whole effect fades
// out as the camera pulls back past ~41-46 units. `cutawayWeight` is the pure reference for the
// GLSL in `cutawayFragment`; keep them in step.
import * as THREE from "three";

export type Vec3 = { x: number; y: number; z: number };

export const cutawayDefaults = { radius: 3.5, widen: 3.5, edge: 1, near: 4, fadeStart: 41, fadeEnd: 46 } as const;
export type CutawayOptions = Partial<Record<keyof typeof cutawayDefaults, number>>;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Cut-away amount in [0, 1] for a point (terrain-local coordinates, y up). 1 = fully discarded. */
export function cutawayWeight(p: Vec3, camera: Vec3, target: Vec3, options: CutawayOptions = {}): number {
  const o = { ...cutawayDefaults, ...options };
  const fade = 1 - smoothstep(o.fadeStart, o.fadeEnd, Math.hypot(camera.x - target.x, camera.y - target.y, camera.z - target.z));
  if (fade <= 0) return 0;
  const dx = camera.x - target.x, dz = camera.z - target.z;
  const length2 = dx * dx + dz * dz;
  const t = length2 > 1e-6 ? Math.min(1, Math.max(0, ((p.x - target.x) * dx + (p.z - target.z) * dz) / length2)) : 0;
  const qx = target.x + dx * t, qz = target.z + dz * t, lineY = target.y + (camera.y - target.y) * t;
  // The capsule widens towards the target (radius + widen there, radius at the camera) so a whole
  // regiment frontage seen from a low General's eye pose stays clear, not just its centre.
  const r = o.radius + o.widen * (1 - t);
  const radial = 1 - smoothstep(r - o.edge / 2, r + o.edge / 2, Math.hypot(p.x - qx, p.z - qz));
  const above = smoothstep(-1, -.4, p.y - lineY);
  const near = 1 - smoothstep(o.near - 1, o.near, Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z));
  return Math.max(radial * above, near) * fade;
}

/** 4x4 ordered-dither threshold in (0, 1) for an integer pixel coordinate. */
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const ditherThreshold = (px: number, py: number) => (bayer[(py & 3) * 4 + (px & 3)] + .5) / 16;

/** Discarded at this pixel? (screen-door: a weight of w removes roughly a fraction w of pixels) */
export const cutawayDiscards = (weight: number, px: number, py: number) => weight > ditherThreshold(px, py);

export type CutawayUniforms = {
  uCutCamera: { value: THREE.Vector3 };
  uCutTarget: { value: THREE.Vector3 };
  /** x radius, y edge, z near, w fade (0 = off, 1 = full) — fade computed on the CPU. */
  uCutParams: { value: THREE.Vector4 };
  /** Extra radius at the target end of the capsule (the widening). */
  uCutWiden: { value: number };
};

/** Shader uniforms; `options` (radius, edge, near, widen) reach the GLSL the same way they reach `cutawayWeight`. */
export const createCutawayUniforms = (options: Pick<CutawayOptions, "radius" | "edge" | "near" | "widen"> = {}): CutawayUniforms => {
  const o = { ...cutawayDefaults, ...options };
  return {
    uCutCamera: { value: new THREE.Vector3() },
    uCutTarget: { value: new THREE.Vector3() },
    uCutParams: { value: new THREE.Vector4(o.radius, o.edge, o.near, 0) },
    uCutWiden: { value: o.widen },
  };
};

/** Stores camera/target (terrain-local) and the distance fade into the uniforms. */
export function setCutaway(uniforms: CutawayUniforms, camera: Vec3, target: Vec3) {
  uniforms.uCutCamera.value.set(camera.x, camera.y, camera.z);
  uniforms.uCutTarget.value.set(target.x, target.y, target.z);
  const distance = Math.hypot(camera.x - target.x, camera.y - target.y, camera.z - target.z);
  uniforms.uCutParams.value.w = 1 - smoothstep(cutawayDefaults.fadeStart, cutawayDefaults.fadeEnd, distance);
}

export const cutawayVertexHead = "varying vec3 vCutLocal;\n";
/** Insert after <begin_vertex>/sway: terrain-local position (mesh has identity transform under the terrain root). */
export const cutawayVertex = `
  vCutLocal = transformed;
  #ifdef USE_INSTANCING
    vCutLocal = (instanceMatrix * vec4(transformed, 1.)).xyz;
  #endif`;

export const cutawayFragmentHead = `varying vec3 vCutLocal;
uniform vec3 uCutCamera;
uniform vec3 uCutTarget;
uniform vec4 uCutParams;
uniform float uCutWiden;
const float cutBayer[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
`;
/** Insert at the top of main(): mirrors cutawayWeight + cutawayDiscards. */
export const cutawayFragment = `
  if (uCutParams.w > 0.) {
    vec2 cutD = uCutCamera.xz - uCutTarget.xz;
    float cutL2 = dot(cutD, cutD);
    float cutT = cutL2 > 1e-6 ? clamp(dot(vCutLocal.xz - uCutTarget.xz, cutD) / cutL2, 0., 1.) : 0.;
    vec3 cutQ = mix(uCutTarget, uCutCamera, cutT);
    float cutR = uCutParams.x + uCutWiden * (1. - cutT);
    float cutRadial = 1. - smoothstep(cutR - uCutParams.y * .5, cutR + uCutParams.y * .5, distance(vCutLocal.xz, cutQ.xz));
    float cutAbove = smoothstep(-1., -.4, vCutLocal.y - cutQ.y);
    float cutNear = 1. - smoothstep(uCutParams.z - 1., uCutParams.z, distance(vCutLocal, uCutCamera));
    float cutWeight = max(cutRadial * cutAbove, cutNear) * uCutParams.w;
    ivec2 cutPx = ivec2(gl_FragCoord.xy) & 3;
    if (cutWeight > (cutBayer[cutPx.y * 4 + cutPx.x] + .5) / 16.) discard;
  }`;

/**
 * Where the camera looks at the ground: marches the view ray over `ground` (terrain-local).
 * Falls back to a point 30 units ahead on the camera's footprint if the ray misses (sky).
 */
export function sightTarget(origin: Vec3, direction: Vec3, ground: (x: number, y: number) => number, maxDistance = 240): Vec3 {
  const at = (s: number) => ({ x: origin.x + direction.x * s, y: origin.y + direction.y * s, z: origin.z + direction.z * s });
  const below = (s: number) => { const p = at(s); return p.y <= ground(p.x, p.z); };
  if (below(0)) return { x: origin.x, y: ground(origin.x, origin.z), z: origin.z };
  let previous = 0;
  for (let s = 1; s <= maxDistance; s += 1) {
    if (below(s)) {
      let lo = previous, hi = s;
      for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (below(mid)) hi = mid; else lo = mid; }
      const p = at(hi);
      return { x: p.x, y: ground(p.x, p.z), z: p.z };
    }
    previous = s;
  }
  const h = Math.hypot(direction.x, direction.z) || 1;
  const x = origin.x + direction.x / h * 30, z = origin.z + direction.z / h * 30;
  return { x, y: ground(x, z), z };
}
