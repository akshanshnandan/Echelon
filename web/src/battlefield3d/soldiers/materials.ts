// Shared soldier materials: Lambert with vertex colours plus a vertex-shader pose system that
// animates limbs, weapons, flags, horses and guns from per-instance state. A matching depth
// material carries the same pose so shadows follow the animation. Original code.
//
// Per-instance `aState` = (state id, start time [s, same clock as uTime], gait cycle 0..1,
// flags + seed fraction). Per-vertex `aPart` = (pivot xyz, part id) from models.ts.
import * as THREE from "three";
import { FLAG, STATE, gunWheelRadius } from "./presentation";
import { PART, RIDER, TINT, horseHipY, pivots, riderLift, riderShift } from "./models";

const f = (n: number) => n.toFixed(4);
const v3 = (p: readonly number[]) => `vec3(${f(p[0])},${f(p[1])},${f(p[2])})`;

/** Melee clash variants by seeded share: v = fract(seed * 3.7) below `thrust` lunges with the
 *  bayonet, below `parry` holds a raised guard, otherwise swings an overhead butt-stroke. */
export const MELEE_VARIANTS = { thrust: 0.45, parry: 0.75 } as const;
export type MeleeVariant = "thrust" | "parry" | "butt";
/** CPU mirror of the shader's per-figure melee choice (tests, tooling). Crews always thrust. */
export function meleeVariant(seed: number, crew = false): MeleeVariant {
  const v = (((seed * 3.7) % 1) + 1) % 1;
  if (crew || v < MELEE_VARIANTS.thrust) return "thrust";
  return v < MELEE_VARIANTS.parry ? "parry" : "butt";
}

export const soldierHeader = /* glsl */`
attribute vec4 aState;
attribute vec4 aPart;
uniform float uTime;
vec3 pPos;
vec3 pNrm;
bool poseReady = false;

mat3 sRotX(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 sRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 sRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void sRot(inout vec3 p, inout vec3 n, vec3 pivot, mat3 r) { p = pivot + r * (p - pivot); n = r * n; }

vec3 soldierTint() {
  float seed = fract(aState.w);
  vec3 shade = vec3(0.94 + 0.12 * fract(seed * 13.7));
  if (aPart.w >= ${f(TINT - 0.5)}) {
    float h = fract(seed * 5.31);
    vec3 base = vec3(0.0685, 0.0296, 0.0144);
    vec3 coat = h < 0.34 ? base : h < 0.54 ? vec3(0.026, 0.013, 0.007) : h < 0.74 ? vec3(0.15, 0.058, 0.02)
      : h < 0.9 ? vec3(0.013, 0.012, 0.011) : vec3(0.36, 0.34, 0.32);
    return coat / base * shade;
  }
  return shade;
}

void soldierPose() {
  poseReady = true;
  vec3 p = position;
  vec3 n = normal;
  int st = int(aState.x + 0.5);
  float t = uTime - aState.y;
  float cyc = aState.z * 6.2831853;
  float seed = fract(aState.w);
  int fl = int(aState.w - seed + 0.5);
  int part = int(mod(aPart.w, 100.0) + 0.5);
  vec3 piv = aPart.xyz;
  bool rider = part > ${RIDER} && part < ${RIDER + 10};
  if (rider) part -= ${RIDER};
  vec3 off = rider ? vec3(${f(riderShift)}, ${f(riderLift)}, 0.0) : vec3(0.0);
  bool horseRig = (part >= ${PART.horse} && part <= ${PART.tail}) || (part >= ${PART.shinFL} && part <= ${PART.shinHR});
  bool gunRig = part == ${PART.barrel} || part == ${PART.carriage} || part == ${PART.wheel};
  bool fall = st == ${STATE.fall};
  int act = fall ? 0 : st;
  float live = fall ? 0.0 : 1.0;
  bool drum = (fl & ${FLAG.drum}) != 0;
  bool bowF = (fl & ${FLAG.bow}) != 0;
  bool upright = (fl & ${FLAG.upright}) != 0;
  bool swordF = (fl & ${FLAG.sword}) != 0;
  bool portF = (fl & ${FLAG.port}) != 0;
  bool unarmedF = (fl & ${FLAG.unarmed}) != 0;
  bool crewF = (fl & ${FLAG.crew}) != 0;

  if (part >= 1 && part <= 8) {
    float legA = 0.0, legL0 = 0.0, legR0 = 0.0, lean = 0.0, bob = 0.0, headYaw = 0.0;
    vec2 aL = vec2(0.05, -0.06), aR = vec2(0.12, 0.04);
    float wTh = 0.0;
    vec3 wT = ${v3(pivots.weapon)};
    float s1 = sin(cyc);
    float wp = 0.0;
    if (act == ${STATE.march}) { legA = 0.42 * s1; aL.x = -0.38 * s1; bob = 0.025 * abs(cos(cyc)); }
    else if (act == ${STATE.run}) {
      legA = 0.68 * s1; aL.x = -0.6 * s1; lean = -0.12; bob = 0.05 * abs(cos(cyc));
      wTh = -0.75; wT = vec3(0.2, 1.05, 0.1); aR = vec2(0.55, 0.3);
    } else if (act == ${STATE.charge}) {
      legA = 0.66 * s1; lean = -0.18; bob = 0.05 * abs(cos(cyc));
      wTh = -1.47; wT = vec3(0.24, 1.05, 0.12); aR = vec2(0.45, 0.2); aL = vec2(0.95, -0.35);
    } else if (act == ${STATE.fire} && !crewF) {
      wp = smoothstep(-0.6, -0.2, t) * (1.0 - smoothstep(1.5, 2.0, t));
      float k = t > 0.0 ? exp(-t * 9.0) : 0.0;
      wTh = mix(0.12, -1.5708 + k * 0.3, wp);
      wT = mix(vec3(0.35, 0.18, 0.1), vec3(0.2 - k * 0.1, 1.4, 0.17), wp);
      aR = mix(vec2(0.6, 0.2), vec2(1.25, 0.35), wp);
      aL = mix(vec2(0.6, -0.2), vec2(1.45, -0.5), wp);
      lean = k * 0.08 * wp;
    } else if (act == ${STATE.fire}) {
      // Gun crew at the discharge: a flinch back from the piece, hands to the ears, then recover.
      float k = t > 0.0 ? smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.5, 1.4, t)) : 0.0;
      lean = 0.16 * k; legL0 = 0.18 * k; legR0 = -0.12 * k;
      aL = mix(vec2(0.05, -0.06), vec2(2.6, -0.45), k); aR = mix(vec2(0.12, 0.04), vec2(2.6, 0.45), k);
    } else if (act == ${STATE.reload}) {
      float r = sin(t * 5.0 + seed * 6.0);
      wTh = 0.12; wT = vec3(0.35, 0.18, 0.1); aR = vec2(0.75 + 0.35 * r, 0.25); aL = vec2(0.6, -0.2);
    } else if (act == ${STATE.melee}) {
      // Melee clash: each man fights his own way (seeded) - a lunging bayonet thrust, a raised
      // parry, or an overhead butt-stroke - and the line surges forward as it closes (t = 0 is the
      // moment the regiment's melee begins). Gun crews keep the plain rammer jab.
      float v = fract(seed * 3.7);
      if (crewF || v < ${f(MELEE_VARIANTS.thrust)}) {
        float th = max(0.0, sin(uTime * 5.5 + seed * 20.0));
        wTh = -1.47; wT = vec3(0.24 + 0.36 * th, 1.05, 0.12);
        aR = vec2(0.45 + 0.5 * th, 0.2); aL = vec2(0.95 + 0.3 * th, -0.35);
        lean = -0.1 - 0.1 * th; legL0 = 0.3 + 0.15 * th; legR0 = -0.25;
      } else if (v < ${f(MELEE_VARIANTS.parry)}) {
        float g = sin(uTime * 4.0 + seed * 17.0);
        wTh = -0.6 + 0.25 * g; wT = vec3(0.25, 1.35, 0.05);
        aR = vec2(1.5 + 0.15 * g, 0.25); aL = vec2(1.75 + 0.15 * g, -0.35);
        lean = 0.06; legL0 = 0.25; legR0 = -0.3;
      } else {
        float u = 0.5 + 0.5 * sin(uTime * 4.5 + seed * 20.0);
        wTh = mix(0.9, -2.2, u); wT = vec3(mix(0.05, 0.4, u), mix(1.6, 1.1, u), 0.1);
        aR = vec2(mix(2.4, 0.9, u), 0.2); aL = vec2(mix(2.2, 1.0, u), -0.3);
        lean = -0.05 - 0.12 * u; legL0 = 0.35; legR0 = -0.2;
      }
      lean -= t >= 0.0 ? 0.15 * (1.0 - smoothstep(0.0, 0.4, t)) : 0.0;
    } else if (act == ${STATE.rout}) {
      legA = 0.75 * s1; lean = -0.22; bob = 0.05 * abs(cos(cyc));
      aL = vec2(0.7 * sin(cyc + 1.3), -0.2); aR = vec2(0.7 * s1, 0.15);
      wTh = -1.1; wT = vec3(0.1, 0.95, 0.3);
    } else if (act == ${STATE.turn}) {
      legA = 0.2 * sin(uTime * 7.0 + seed * 6.0);
    }
    if (bowF) {
      if (act == ${STATE.fire}) {
        wTh = 0.0; wT = mix(${v3(pivots.weapon)}, vec3(0.5, 1.3, -0.02), wp);
        aL = mix(vec2(0.05, -0.06), vec2(1.5, -0.2), wp);
        aR = mix(vec2(0.12, 0.04), vec2(t > 0.0 ? 0.9 : 1.35, 0.75), wp);
      } else if (act == ${STATE.reload}) {
        wTh = 0.0; wT = vec3(0.22, 1.0, 0.12); aL = vec2(0.5, -0.1); aR = vec2(-0.3 + 0.4 * sin(t * 2.0 + seed * 5.0), 0.1);
      } else if (act == ${STATE.melee} || act == ${STATE.charge} || act == ${STATE.run}) {
        wTh = -0.3; wT = vec3(0.15, 1.0, 0.25);
      }
    }
    if (swordF) {
      if (act == ${STATE.charge} || act == ${STATE.run}) { wTh = -1.35; wT = vec3(0.35, 1.45, 0.27); aR = vec2(1.3, 0.1); }
      else if (act == ${STATE.melee}) {
        float u = 0.5 + 0.5 * sin(uTime * 6.0 + seed * 20.0);
        wTh = mix(0.5, -2.0, u); wT = vec3(mix(0.0, 0.35, u), mix(1.75, 1.25, u), 0.27); aR = vec2(mix(2.6, 1.0, u), 0.1);
      } else if (act == ${STATE.fire}) { wTh = -0.7; wT = vec3(0.25, 1.6, 0.27); aR = vec2(1.9, 0.1); aL = vec2(0.05, -0.06); lean = 0.0; }
      else if (act == ${STATE.rout}) { wTh = -1.2; wT = vec3(0.1, 0.95, 0.3); }
      else { wTh = 0.0; wT = ${v3(pivots.weapon)}; aR = vec2(0.12, 0.04); }
    }
    if (portF && (act == ${STATE.melee} || act == ${STATE.charge})) {
      // Rear pike ranks hold their pikes raised at the port behind the levelled front two.
      wTh = -0.4; wT = vec3(0.22, 1.1, 0.14); aR = vec2(0.7, 0.25); aL = vec2(0.85, -0.3);
      if (act == ${STATE.melee}) { lean = -0.06; legL0 = 0.2; legR0 = -0.15; }
    }
    if (upright) {
      wTh = (act == ${STATE.run} || act == ${STATE.charge}) ? -0.25 : act == ${STATE.rout} ? -0.5 : 0.0;
      wT = vec3(0.1, 1.05, 0.25); aR = vec2(0.3, 0.15);
      if (act != ${STATE.march} && act != ${STATE.rout}) aL = vec2(0.6, -0.4);
    }
    if (drum) {
      aR = vec2(0.85 + 0.3 * sin(uTime * 16.0), 0.3);
      aL = vec2(0.85 + 0.3 * sin(uTime * 16.0 + 3.1416), -0.3);
    }
    if (rider) {
      legA = 0.0; legL0 = 0.0; legR0 = 0.0; bob = 0.0;
      if (act != ${STATE.rout}) aL = vec2(0.6, -0.25);
      lean = act == ${STATE.charge} ? -0.25 : act == ${STATE.run} || act == ${STATE.rout} ? -0.12 : 0.0;
    }
    // Idle life: weight shifts and glances. Off for the dead.
    lean += (sin(uTime * 0.8 + seed * 40.0) * 0.012) * live;
    headYaw = sin(uTime * 0.37 + seed * 50.0) * 0.22 * live;

    if (part == ${PART.legL}) sRot(p, n, piv, sRotZ(legA + legL0));
    else if (part == ${PART.legR}) sRot(p, n, piv, sRotZ(-legA + legR0));
    else if (part == ${PART.armL}) sRot(p, n, piv, sRotZ(aL.x) * sRotX(aL.y));
    else if (part == ${PART.armR}) sRot(p, n, piv, sRotZ(aR.x) * sRotX(aR.y));
    else if (part == ${PART.head}) sRot(p, n, piv, sRotY(headYaw));
    else if (part == ${PART.weapon} || part == ${PART.flag}) {
      if (part == ${PART.flag}) {
        float d = max(0.0, piv.x - p.x);
        p.z += sin(uTime * 4.2 + d * 6.0 + seed * 6.0) * 0.1 * d;
      }
      mat3 r = sRotZ(wTh);
      p = piv + (wT - ${v3(pivots.weapon)}) + r * (p - piv);
      n = r * n;
      // Thrown away in the rout: collapse the weapon to a point (zero-area, draws nothing).
      if (unarmedF && part == ${PART.weapon}) p = wT;
    }
    if (part != ${PART.legL} && part != ${PART.legR}) sRot(p, n, ${v3(pivots.torso)} + off, sRotZ(lean));
    p.y += bob;
  }

  if (horseRig || rider) {
    float gA = 0.0, pitch = 0.0, hbob = 0.0, nod = 0.0, kA = 0.0;
    vec4 ph = vec4(0.0);
    float gc = cyc;
    if (act == ${STATE.march} || act == ${STATE.turn} || act == ${STATE.melee}) {
      if (act != ${STATE.march}) gc = uTime * 3.5 + seed * 6.0;
      gA = act == ${STATE.march} ? 0.32 : 0.18; ph = vec4(1.5708, 4.7124, 0.0, 3.1416);
      kA = act == ${STATE.march} ? 0.55 : 0.35;
      nod = 0.06 * sin(gc * 2.0); hbob = 0.02 * abs(sin(gc * 2.0));
    } else if (act == ${STATE.run}) {
      gA = 0.5; kA = 0.9; ph = vec4(0.0, 3.1416, 3.1416, 0.0); hbob = 0.04 * abs(sin(gc)); nod = 0.04 * sin(gc * 2.0);
    } else if (act == ${STATE.charge} || act == ${STATE.rout}) {
      gA = 0.75; kA = 1.15; ph = vec4(2.4, 2.9, 0.0, 0.5); pitch = 0.07 * sin(gc + 0.4);
      hbob = 0.07 * (0.5 + 0.5 * sin(gc + 1.2)); nod = 0.14 * sin(gc + 0.4);
    } else nod = 0.04 * sin(uTime * 0.9 + seed * 30.0) * live;
    if (horseRig) {
      if (part >= ${PART.legFL} && part <= ${PART.legHR}) {
        float phase = part == ${PART.legFL} ? ph.x : part == ${PART.legFR} ? ph.y : part == ${PART.legHL} ? ph.z : ph.w;
        sRot(p, n, piv, sRotZ(gA * sin(gc + phase)));
      } else if (part >= ${PART.shinFL} && part <= ${PART.shinHR}) {
        // Lower leg: folds at the knee/hock while the leg swings forward (front cannons tuck back,
        // hind ones forward under the hock), then swings with the upper leg about the hip.
        float phase = part == ${PART.shinFL} ? ph.x : part == ${PART.shinFR} ? ph.y : part == ${PART.shinHL} ? ph.z : ph.w;
        float x = gc + phase;
        float bend = kA * pow(max(0.0, cos(x - 0.3)), 1.5) * (part <= ${PART.shinFR} ? -1.0 : 1.0);
        sRot(p, n, piv, sRotZ(bend));
        sRot(p, n, vec3(piv.x, ${f(horseHipY)}, piv.z), sRotZ(gA * sin(x)));
      } else if (part == ${PART.neck}) sRot(p, n, piv, sRotZ(-nod));
      else if (part == ${PART.tail}) sRot(p, n, piv, sRotZ(-0.1 - gA * 0.5) * sRotX(sin(uTime * 1.3 + seed * 9.0) * 0.12 * (live + 0.0)));
    }
    sRot(p, n, vec3(0.0, 1.1, 0.0), sRotZ(pitch));
    p.y += hbob;
  }

  if (gunRig && act == ${STATE.fire}) {
    float k = t >= 0.0 ? smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.2, 1.6, t)) : 0.0;
    if (part == ${PART.barrel}) sRot(p, n, piv, sRotZ(t >= 0.0 ? exp(-t * 5.0) * 0.12 : 0.0));
    // The wheels roll back with the carriage (rolling without slipping: angle = distance / radius).
    if (part == ${PART.wheel}) sRot(p, n, piv, sRotZ(0.55 * k / ${f(gunWheelRadius)}));
    p.x -= 0.55 * k;
  } else if (gunRig && act == ${STATE.march} && part == ${PART.wheel}) {
    // Moving the piece: one wheel turn per gait cycle (presentation.ts sets the cycle rate so).
    sRot(p, n, piv, sRotZ(-cyc));
  }

  if (fall) {
    if (horseRig || rider) {
      float k = clamp(t / 0.9, 0.0, 1.0); k *= k;
      sRot(p, n, vec3(0.0), sRotX((seed > 0.5 ? 1.45 : -1.45) * k));
      p.y += 0.2 * k;
    } else if (gunRig) {
      float k = clamp(t / 0.5, 0.0, 1.0);
      sRot(p, n, vec3(0.0, 0.0, 0.42), sRotX(0.3 * k));
    } else {
      float k = clamp(t / 0.7, 0.0, 1.0); k *= k;
      float dir = (seed - 0.5) * 1.4 + (fract(seed * 7.31) < 0.25 ? 3.1416 : 0.0);
      sRot(p, n, vec3(0.0), sRotY(dir) * sRotZ(1.5 * k) * sRotY(-dir));
      p.y += 0.15 * k;
    }
  }
  pPos = p;
  pNrm = n;
}
`;

export type SoldierUniforms = { uTime: { value: number } };

/** Injects the pose system into a built-in material (Lambert colour pass or depth pass). */
export function patchSoldierShader(material: THREE.Material, uniforms: SoldierUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${soldierHeader}`)
      .replace("#include <color_vertex>", "#include <color_vertex>\n#ifdef USE_COLOR\n  vColor.rgb *= soldierTint();\n#endif")
      .replace("#include <beginnormal_vertex>", "soldierPose();\nvec3 objectNormal = pNrm;\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif")
      .replace("#include <begin_vertex>", "if (!poseReady) soldierPose();\nvec3 transformed = pPos;");
  };
  material.customProgramCacheKey = () => "echelon-soldier-v1";
  return material;
}

export function createSoldierMaterials() {
  const uniforms: SoldierUniforms = { uTime: { value: 0 } };
  const color = patchSoldierShader(new THREE.MeshLambertMaterial({ vertexColors: true }), uniforms) as THREE.MeshLambertMaterial;
  const depth = patchSoldierShader(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uniforms) as THREE.MeshDepthMaterial;
  return { uniforms, color, depth, dispose() { color.dispose(); depth.dispose(); } };
}
