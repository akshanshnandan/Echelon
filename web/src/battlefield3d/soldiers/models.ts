// Procedural soldier, horse and gun models for the 3D army layer.
//
// Provenance: every model here is original, generated in code from three.js primitives (boxes,
// cylinders, spheres) and merged into one indexed BufferGeometry per model. No downloaded
// meshes, textures or third-party art. Each vertex carries its colour and an `aPart` attribute
// (pivot xyz, part id) that the vertex shader in materials.ts uses to animate limbs, weapons,
// flags, horses and gun recoil without bones.
//
// Model space: +X forward, +Y up, +Z the figure's right. A man is 1.75 units tall; the layer
// scales figures by `figureScale` (presentation.ts). Horses and riders share one model so a
// cavalry trooper is a single instance; the rider's parts are offset by +20 in the part id.
import * as THREE from "three";
import type { FactionId } from "../../gameplay/factions";
import type { Side } from "../../gameplay/field";
import { lookFor, riflesGreen, type Device, type Headgear, type Look } from "./palette";
import { gunWheelRadius, type ModelId } from "./presentation";

type V3 = readonly [number, number, number];

/** Part ids shared with the vertex shader. Rider parts are the infantry ids + `RIDER`. */
export const PART = {
  root: 0, torso: 1, head: 2, legL: 3, legR: 4, armL: 5, armR: 6, weapon: 7, flag: 8,
  horse: 10, legFL: 11, legFR: 12, legHL: 13, legHR: 14, neck: 15, tail: 16, barrel: 17, carriage: 18, wheel: 19,
  shinFL: 31, shinFR: 32, shinHL: 33, shinHR: 34,
} as const;
/** Horse hip/shoulder height: each lower leg also swings about (knee x, hipY, knee z). */
export const horseHipY = 1.02;
/** Horse knee (front) / hock (hind) height: the lower leg folds about this. */
export const horseKneeY = 0.6;
export const RIDER = 20;
/** Added to the part id of vertices that take the per-horse coat colour. */
export const TINT = 100;
/** Rider seat offset: a rider's hip sits this far above a standing man's hip. */
export const riderLift = 0.65;
export const riderShift = -0.08;

const piv = {
  root: [0, 0, 0], torso: [0, 0.95, 0], head: [0, 1.5, 0], legL: [0, 0.95, -0.1], legR: [0, 0.95, 0.1],
  armL: [0, 1.43, -0.25], armR: [0, 1.43, 0.25], weapon: [0.06, 1.0, 0.3],
  horse: [0, 1.22, 0], legFL: [0.48, 1.02, -0.14], legFR: [0.48, 1.02, 0.14], legHL: [-0.5, 1.02, -0.14], legHR: [-0.5, 1.02, 0.14],
  neck: [0.6, 1.36, 0], tail: [-0.74, 1.32, 0], barrel: [0, 0.68 + gunWheelRadius - 0.45, 0], carriage: [0, 0, 0], wheel: [0, gunWheelRadius, 0],
} satisfies Record<string, V3>;
export const pivots = piv;

const euler = new THREE.Euler(), quat = new THREE.Quaternion(), mat = new THREE.Matrix4();
const vPos = new THREE.Vector3(), vScale = new THREE.Vector3(), colour = new THREE.Color();

export class Builder {
  positions: number[] = []; normals: number[] = []; colors: number[] = []; parts: number[] = []; indices: number[] = [];
  private part = 0; private pivot: V3 = [0, 0, 0]; private tint = false;
  private offset: V3 = [0, 0, 0]; private rider = false;
  constructor(readonly hi: boolean) {}

  seg(n: number) { return this.hi ? n : Math.max(4, Math.round(n * 0.5)); }
  /** Subsequent primitives belong to `part`, rotating about `pivot` (infantry space). */
  set(part: number, pivot: V3, tint = false) { this.part = part; this.pivot = pivot; this.tint = tint; return this; }
  /** Rider mode: offsets geometry and pivots onto the saddle and shifts part ids by RIDER. */
  mount(on: boolean) { this.rider = on; this.offset = on ? [riderShift, riderLift, 0] : [0, 0, 0]; return this; }

  add(geo: THREE.BufferGeometry, color: number, at: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    euler.set(rot[0], rot[1], rot[2]); quat.setFromEuler(euler);
    mat.compose(vPos.set(at[0] + this.offset[0], at[1] + this.offset[1], at[2] + this.offset[2]), quat, vScale.set(scale[0], scale[1], scale[2]));
    geo.applyMatrix4(mat);
    const pos = geo.getAttribute("position"), nrm = geo.getAttribute("normal");
    const base = this.positions.length / 3;
    colour.setHex(color);
    const id = this.part + (this.rider && this.part > 0 && this.part < 10 ? RIDER : 0) + (this.tint ? TINT : 0);
    const px = this.pivot[0] + this.offset[0], py = this.pivot[1] + this.offset[1], pz = this.pivot[2] + this.offset[2];
    for (let i = 0; i < pos.count; i++) {
      this.positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      this.normals.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      this.colors.push(colour.r, colour.g, colour.b);
      this.parts.push(px, py, pz, id);
    }
    const index = geo.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.indices.push(base + index.getX(i));
    else for (let i = 0; i < pos.count; i++) this.indices.push(base + i);
    geo.dispose();
    return this;
  }

  box(size: V3, color: number, at: V3, rot?: V3, taper?: readonly [number, number], segX = 1) {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2], segX, 1, 1);
    if (taper) {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * taper[0]); p.setZ(i, p.getZ(i) * taper[1]); }
    }
    return this.add(g, color, at, rot);
  }
  /** Vertical cylinder (axis +Y) of height h centred at `at`; rotate with `rot`. */
  cyl(rTop: number, rBottom: number, h: number, color: number, at: V3, rot?: V3, seg = 8, scale?: V3, open = false) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, this.seg(seg), 1, open), color, at, rot, scale);
  }
  ball(r: number, color: number, at: V3, scale?: V3, seg = 8, rot?: V3) {
    return this.add(new THREE.SphereGeometry(r, this.seg(seg), Math.max(3, Math.round(this.seg(seg) * 0.6))), color, at, rot, scale);
  }
  /** A thin rod between two points. */
  rod(a: V3, b: V3, r: number, color: number, seg = 5) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    const g = new THREE.CylinderGeometry(r, r, len, this.seg(seg), 1, false);
    // Orient +Y along (dx, dy, dz).
    quat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    euler.setFromQuaternion(quat);
    return this.add(g, color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [euler.x, euler.y, euler.z]);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute("aPart", new THREE.Float32BufferAttribute(this.parts, 4));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- people

type ManOptions = {
  look: Look; coat: number; facing: number; trousers: number; belts: number; headgear: Headgear; plume?: number | null;
  knapsack?: boolean; crossbelts?: 0 | 1 | 2; epaulettes?: number; sash?: number; breastplate?: boolean; cuirass?: boolean;
  braid?: number; boots?: boolean; mounted?: boolean; tails?: boolean;
};

function legs(b: Builder, o: ManOptions) {
  const { look } = o;
  if (o.mounted) {
    // Seated: thighs forward along the horse's flanks, boots down past the girth. Riders do not
    // swing their legs; they ride with the horse.
    for (const [part, side] of [[PART.legL, -1], [PART.legR, 1]] as const) {
      b.set(part, side < 0 ? piv.legL : piv.legR);
      const z = side * 0.28;
      b.box([0.42, 0.15, 0.15], o.trousers, [0.14, 0.92, z], [0, 0, -0.35]);
      b.box([0.14, 0.5, 0.13], look.boots, [0.31, 0.6, z * 1.06], [0, 0, 0.12], [1.1, 1.1]);
      b.box([0.18, 0.06, 0.1], look.boots, [0.35, 0.36, z * 1.06]);
    }
    return;
  }
  for (const [part, side] of [[PART.legL, -1], [PART.legR, 1]] as const) {
    b.set(part, side < 0 ? piv.legL : piv.legR);
    const z = side * 0.1;
    b.box([0.12, 0.88, 0.125], o.trousers, [0, 0.51, z], undefined, [1.25, 1.2]);
    b.box([0.13, o.boots ? 0.48 : 0.3, 0.135], look.boots, [0.005, o.boots ? 0.3 : 0.2, z]);
    b.box([0.21, 0.06, 0.11], look.boots, [0.04, 0.03, z]);
  }
}

function upper(b: Builder, o: ManOptions) {
  const { look } = o;
  b.set(PART.torso, piv.torso);
  b.box([0.24, 0.6, 0.33], o.coat, [0, 1.19, 0], undefined, [1.12, 1.33]);
  b.box([0.25, 0.1, 0.35], o.coat, [0, 0.86, 0]);
  // Collar and lapels in the facing colour.
  b.box([0.2, 0.07, 0.25], o.facing, [0.01, 1.5, 0]);
  if (!o.cuirass && !o.breastplate) b.box([0.03, 0.34, 0.17], o.facing, [0.135, 1.28, 0], undefined, [1, 1.3]);
  if (o.tails !== false) {
    b.box([0.035, 0.42, 0.24], o.coat, [-0.14, 0.72, 0], [0, 0, -0.1]);
    b.box([0.04, 0.12, 0.24], o.facing, [-0.162, 0.55, 0], [0, 0, -0.1]);
  }
  if (o.braid !== undefined && b.hi) for (let i = 0; i < 4; i++) b.box([0.02, 0.025, 0.24 + i * 0.012], o.braid, [0.135, 1.08 + i * 0.09, 0]);
  if (o.cuirass) {
    b.box([0.29, 0.44, 0.37], look.metal, [0, 1.23, 0], undefined, [1.08, 1.18]);
    b.box([0.3, 0.04, 0.38], look.brass, [0, 1.0, 0]);
  } else if (o.breastplate) {
    b.box([0.28, 0.42, 0.36], look.metal, [0.01, 1.24, 0], undefined, [1.08, 1.2]);
  }
  b.box([0.255, 0.055, 0.345], o.sash ?? o.belts, [0, 0.94, 0]);
  if (o.crossbelts && !o.cuirass) {
    b.box([0.02, 0.66, 0.055], o.belts, [0.142, 1.2, 0], [0.62, 0, 0]);
    if (o.crossbelts === 2) b.box([0.02, 0.66, 0.055], o.belts, [0.147, 1.2, 0], [-0.62, 0, 0]);
    b.box([0.02, 0.66, 0.055], o.belts, [-0.142, 1.2, 0], [0.62, 0, 0]);
    if (o.crossbelts === 2) b.box([0.02, 0.66, 0.055], o.belts, [-0.147, 1.2, 0], [-0.62, 0, 0]);
  }
  if (o.knapsack) {
    b.box([0.13, 0.28, 0.31], 0x4a3524, [-0.19, 1.22, 0]);
    b.cyl(0.05, 0.05, 0.33, 0x8a8172, [-0.19, 1.39, 0], [Math.PI / 2, 0, 0], 6);
    if (b.hi) b.box([0.08, 0.12, 0.16], 0x1e1b19, [-0.16, 0.98, 0.1]);
  }
  if (o.epaulettes !== undefined) for (const z of [-0.2, 0.2]) b.box([0.12, 0.05, 0.11], o.epaulettes, [0, 1.47, z], [z > 0 ? 0.15 : -0.15, 0, 0]);
  b.cyl(0.05, 0.055, 0.1, look.skin, [0.01, 1.52, 0], undefined, 6);
}

function arms(b: Builder, o: ManOptions) {
  const { look } = o;
  for (const [part, side] of [[PART.armL, -1], [PART.armR, 1]] as const) {
    b.set(part, side < 0 ? piv.armL : piv.armR);
    const z = side * 0.25;
    b.cyl(0.05, 0.06, 0.5, o.coat, [0, 1.2, z], undefined, 6);
    b.cyl(0.054, 0.054, 0.06, o.facing, [0, 0.98, z], undefined, 6);
    b.ball(0.045, look.skin, [0, 0.91, z], undefined, 6);
    if (o.epaulettes !== undefined) b.ball(0.07, o.epaulettes, [0, 1.42, z * 1.02], [1, 0.6, 1], 6);
    else b.ball(0.065, o.coat, [0, 1.42, z], [1, 0.8, 1], 6);
  }
}

function plume(b: Builder, color: number, at: V3, h = 0.16, r = 0.03) {
  b.cyl(r, r * 0.6, h, color, at, undefined, 6);
}

function headgear(b: Builder, o: ManOptions) {
  const { look } = o;
  b.set(PART.head, piv.head);
  b.ball(0.105, look.skin, [0.01, 1.62, 0], [1, 1.1, 0.95], 8);
  const hat = look.hat, top = 1.7, hi = b.hi;
  const peak = () => b.box([0.12, 0.018, 0.2], hat, [0.11, top - 0.02, 0], [0, 0, -0.25]);
  switch (o.headgear) {
    case "shako": case "riflesShako": {
      b.cyl(0.125, 0.11, 0.22, hat, [0, top + 0.09, 0], undefined, 10);
      peak();
      if (o.headgear === "shako") {
        if (hi) b.box([0.012, 0.08, 0.08], look.brass, [0.12, top + 0.08, 0]);
        if (look.pompom !== null) b.ball(0.04, look.pompom, [0.06, top + 0.22, 0], undefined, 6);
        else plume(b, o.plume ?? look.plume, [0.05, top + 0.28, 0]);
      } else b.ball(0.04, riflesGreen, [0.08, top + 0.22, 0], undefined, 6);
      break;
    }
    case "belgic": {
      b.cyl(0.115, 0.11, 0.18, hat, [0, top + 0.07, 0], undefined, 10);
      b.box([0.02, 0.29, 0.22], hat, [0.1, top + 0.13, 0], undefined, [1, 0.8]);
      peak();
      if (hi) b.box([0.012, 0.08, 0.08], look.brass, [0.115, top + 0.08, 0]);
      plume(b, o.plume ?? look.plume, [0.06, top + 0.26, -0.1], 0.15);
      break;
    }
    case "bearskin": {
      b.cyl(0.15, 0.125, 0.36, 0x1d1714, [0, top + 0.15, 0], undefined, 10);
      b.ball(0.15, 0x1d1714, [0, top + 0.33, 0], [1, 0.45, 1], 10);
      if (hi) b.box([0.012, 0.09, 0.1], look.brass, [0.125, top + 0.05, 0]);
      plume(b, o.plume ?? look.plume, [0, top + 0.32, -0.13], 0.2);
      break;
    }
    case "tallShako": {
      b.cyl(0.13, 0.11, 0.3, hat, [0, top + 0.13, 0], undefined, 10);
      peak();
      b.box([0.012, 0.11, 0.1], look.brass, [0.125, top + 0.12, 0]);
      plume(b, 0x1e1e22, [0.03, top + 0.42, 0], 0.26, 0.04);
      break;
    }
    case "morion": {
      b.ball(0.13, look.metal, [0, top - 0.01, 0], [1, 0.8, 1], 10);
      b.cyl(0.21, 0.21, 0.02, look.metal, [0, top - 0.04, 0], undefined, 12, [1.2, 1, 0.9]);
      b.box([0.26, 0.08, 0.02], look.metal, [0, top + 0.1, 0], undefined, [0.5, 1]);
      break;
    }
    case "archerHat": {
      b.cyl(0.21, 0.21, 0.02, 0x4a3a28, [0, top - 0.02, 0], undefined, 12);
      b.cyl(0.1, 0.115, 0.15, 0x4a3a28, [0, top + 0.06, 0], undefined, 10);
      plume(b, look.facing, [-0.04, top + 0.17, 0.08], 0.2, 0.02);
      break;
    }
    case "cap": {
      b.cyl(0.13, 0.115, 0.09, 0x23283a, [0, top + 0.02, 0], undefined, 10);
      b.cyl(0.118, 0.118, 0.035, o.facing, [0, top - 0.01, 0], undefined, 10);
      peak();
      break;
    }
    case "bicorne": {
      // Worn athwart: a half-disc seen from the front, horns over the shoulders.
      b.add(new THREE.CylinderGeometry(0.21, 0.21, 0.1, b.seg(12), 1, false, 0, Math.PI), hat, [0, top - 0.04, 0],
        [0, 0, Math.PI / 2], [0.8, 1, 1]);
      if (hi) b.ball(0.035, 0xf2eee2, [0.055, top + 0.08, 0], undefined, 6);
      plume(b, o.plume ?? look.plume, [0, top + 0.17, 0], 0.12, 0.03);
      break;
    }
    case "busby": {
      b.cyl(0.13, 0.12, 0.25, 0x2a1d14, [0, top + 0.1, 0], undefined, 10);
      b.box([0.06, 0.18, 0.04], o.facing, [-0.02, top + 0.12, 0.13], [0, 0, 0.2]);
      plume(b, o.plume ?? look.plume, [0.02, top + 0.32, 0], 0.22, 0.035);
      break;
    }
    case "helmet": {
      b.ball(0.13, look.metal, [0, top, 0], [1.05, 0.9, 1], 10);
      b.cyl(0.14, 0.14, 0.03, look.brass, [0, top - 0.05, 0], undefined, 10);
      b.box([0.3, 0.1, 0.03], look.brass, [-0.02, top + 0.13, 0], undefined, [0.6, 1]);
      b.box([0.05, 0.38, 0.05], 0x141210, [-0.15, top - 0.05, 0], [0, 0, 0.25]);
      plume(b, o.plume ?? look.plume, [0.03, top + 0.2, -0.12], 0.18);
      peak();
      break;
    }
  }
}

function man(b: Builder, o: ManOptions) {
  b.mount(!!o.mounted);
  legs(b, o); upper(b, o); arms(b, o); headgear(b, o);
}

// ---------------------------------------------------------------- weapons (part 7 unless noted)

const W = piv.weapon;

function musket(b: Builder, look: Look, length = 1.5, bayonet = true) {
  b.set(PART.weapon, W);
  const butt = 0.83, x = W[0], z = W[2];
  if (b.hi) {
    b.box([0.085, 0.5, 0.05], look.wood, [x, butt + 0.25, z], undefined, [0.55, 1]);
    b.box([0.04, length - 0.55, 0.04], look.wood, [x, butt + 0.5 + (length - 0.55) / 2, z]);
    b.cyl(0.016, 0.016, length - 0.4, 0x5a5d61, [x + 0.022, butt + 0.4 + (length - 0.4) / 2, z], undefined, 5);
  } else b.box([0.06, length, 0.05], look.wood, [x, butt + length / 2, z]);
  if (bayonet) b.box([0.025, 0.42, 0.018], look.metal, [x + 0.03, butt + length + 0.2, z], undefined, [0.25, 0.4]);
}

function pike(b: Builder, look: Look) {
  b.set(PART.weapon, W);
  b.cyl(0.026, 0.03, 3.5, look.wood, [W[0], 1.75, W[2]], undefined, 5);
  b.cyl(0.0, 0.05, 0.28, look.metal, [W[0], 3.64, W[2]], undefined, 5);
}

function bow(b: Builder, look: Look) {
  b.set(PART.weapon, W);
  const x = W[0] + 0.05, z = W[2];
  b.box([0.035, 0.78, 0.035], look.wood, [x + 0.04, 1.37, z], [0, 0, -0.14], [0.5, 0.5]);
  b.box([0.035, 0.78, 0.035], look.wood, [x + 0.04, 0.63, z], [0, 0, 0.14], [2, 2]);
  b.box([0.04, 0.1, 0.04], 0x2a1d14, [x, 1.0, z]);
  b.box([0.008, 1.5, 0.008], 0xe8e2d0, [x - 0.02, 1.0, z]);
}

function quiver(b: Builder) {
  b.set(PART.torso, piv.torso);
  b.cyl(0.065, 0.055, 0.5, 0x5a3a22, [-0.19, 1.22, 0.1], [0.35, 0, 0.12], 6);
  b.box([0.1, 0.08, 0.1], 0xe8e2d0, [-0.22, 1.5, 0.19], [0.35, 0, 0.12]);
}

function sword(b: Builder, look: Look, curved: boolean) {
  b.set(PART.weapon, W);
  const x = W[0] + 0.02, z = W[2];
  b.box([0.035, 0.8, 0.014], look.metal, [x + (curved ? 0.03 : 0), 1.45, z], [0, 0, curved ? -0.08 : 0], [0.6, 1]);
  b.box([0.05, 0.025, 0.12], look.brass, [x, 1.04, z]);
  b.box([0.03, 0.1, 0.03], 0x2a1d14, [x, 0.98, z]);
}

function rammer(b: Builder, look: Look) {
  b.set(PART.weapon, W);
  b.cyl(0.02, 0.02, 2.1, look.wood, [W[0], 1.2, W[2]], undefined, 5);
  b.cyl(0.055, 0.055, 0.16, 0x2b2622, [W[0], 2.3, W[2]], undefined, 6);
}

function device(b: Builder, kind: Device, look: Look, cx: number, cy: number, z: number, size: number) {
  const d = 0.006;
  // Device pieces are subdivided along x like the cloth so they bend with the shader wave
  // instead of cutting through it as straight chords.
  const sx = b.hi ? 8 : 4;
  if (kind === "diamond") {
    b.add(new THREE.BoxGeometry(size * 0.62, size * 0.62, d, sx, sx, 1), look.flagDevice, [cx, cy, z], [0, 0, Math.PI / 4]);
    b.box([size * 0.2, size * 0.2, d * 1.6], look.gold, [cx, cy, z], undefined, undefined, 2);
  } else if (kind === "cross") {
    b.box([size * 1.25, size * 0.07, d], look.flagDevice, [cx, cy, z], [0, 0, 0.62], undefined, sx);
    b.box([size * 1.25, size * 0.07, d], look.flagDevice, [cx, cy, z], [0, 0, -0.62], undefined, sx);
    b.box([size * 1.3, size * 0.16, d * 1.4], look.flagDevice, [cx, cy, z], undefined, undefined, sx);
    b.box([size * 0.16, size * 0.95, d * 1.4], look.flagDevice, [cx, cy, z]);
  } else {
    b.ball(size * 0.34, look.flagDevice, [cx, cy, z], [1, 1, d / (size * 0.34)], b.hi ? 12 : 8);
    b.box([size * 0.12, size * 0.32, d * 1.6], 0x161616, [cx, cy - size * 0.02, z]);
    b.box([size * 0.45, size * 0.1, d * 1.6], 0x161616, [cx, cy + size * 0.06, z], undefined, undefined, 3);
    b.ball(size * 0.06, 0x161616, [cx, cy + size * 0.2, z], undefined, 6);
  }
}

function standard(b: Builder, look: Look, w: number, h: number, poleTop: number) {
  b.set(PART.weapon, W);
  const x = W[0], z = W[2];
  b.cyl(0.022, 0.024, poleTop - 0.62, look.wood, [x, (poleTop + 0.62) / 2, z], undefined, 6);
  b.ball(0.05, look.gold, [x, poleTop + 0.04, z], [1, 1.4, 1], 6);
  // Cloth (part 8): flies behind the pole and waves in the shader. Sized so the colours read as
  // the regiment's mark from angled and close views (M-A2), not as a handkerchief.
  b.set(PART.flag, W);
  const cx = x - 0.03 - w / 2, cy = poleTop - 0.1 - h / 2;
  b.add(new THREE.BoxGeometry(w, h, 0.02, b.hi ? 12 : 6, 1, 1), look.flag, [cx, cy, z]);
  for (const s of [-1, 1]) device(b, look.device, look, cx, cy, z + s * 0.013, Math.min(w, h));
}

function drum(b: Builder, look: Look) {
  b.set(PART.torso, piv.torso);
  b.cyl(0.15, 0.15, 0.2, look.brass, [0.12, 0.9, -0.18], [0.25, 0, 0.35], 10);
  b.cyl(0.155, 0.155, 0.035, look.belts, [0.12 + 0.03, 0.98, -0.16], [0.25, 0, 0.35], 10);
  b.cyl(0.155, 0.155, 0.035, look.facing, [0.12 - 0.03, 0.82, -0.2], [0.25, 0, 0.35], 10);
  for (const [part, side] of [[PART.armL, -1], [PART.armR, 1]] as const) {
    b.set(part, side < 0 ? piv.armL : piv.armR);
    b.box([0.26, 0.018, 0.018], look.wood, [0.11, 0.91, side * 0.25]);
  }
}

// ---------------------------------------------------------------- horse

function horse(b: Builder, look: Look, saddle: number, heavy: boolean) {
  b.mount(false);
  const coat = 0x4a3020, dark = 0x1a1310;
  const k = heavy ? 1.06 : 1;
  b.set(PART.horse, piv.horse, true);
  b.ball(1, coat, [0, 1.22, 0], [0.78 * k, 0.33 * k, 0.27 * k], 12);
  b.ball(0.3 * k, coat, [0.48, 1.24, 0], [1, 1.05, 0.9], 8);
  b.ball(0.29 * k, coat, [-0.5, 1.25, 0], [1, 1.05, 0.95], 8);
  b.set(PART.horse, piv.horse);
  b.box([0.5, 0.3, 0.6 * k], saddle, [-0.04, 1.38, 0], undefined, [0.9, 0.95]);
  b.box([0.26, 0.08, 0.3], 0x2a1d14, [-0.02, 1.58, 0]);
  if (b.hi) b.box([0.5, 0.04, 0.62 * k], look.gold, [-0.04, 1.23, 0]);
  for (const [part, shin, x, z] of [[PART.legFL, PART.shinFL, 0.48, -0.14], [PART.legFR, PART.shinFR, 0.48, 0.14],
    [PART.legHL, PART.shinHL, -0.5, -0.14], [PART.legHR, PART.shinHR, -0.5, 0.14]] as const) {
    const p = part === PART.legFL ? piv.legFL : part === PART.legFR ? piv.legFR : part === PART.legHL ? piv.legHL : piv.legHR;
    const hind = x < 0;
    // Two segments (knee joints, after the trailer renderer's horse in trailers/engine, b5fabbe):
    // forearm/gaskin swings from the shoulder/hip; cannon and hoof fold at the knee/hock.
    // The far model's legs are thicker so four legs still read as a horse at mid zoom.
    const w = b.hi ? 1 : 1.45;
    b.set(part, p, true);
    b.box([(hind ? 0.17 : 0.14) * w, 0.46, 0.11 * w], coat, [x + (hind ? -0.02 : 0), 0.83, z], undefined, [1.3, 1.2]);
    const knee: V3 = [p[0], horseKneeY, p[2]];
    b.set(shin, knee, true);
    if (b.hi) b.ball(0.05, coat, [x + (hind ? -0.01 : 0), horseKneeY, z], [1, 1.2, 1], 6);
    b.box([0.075 * w, 0.5, 0.075 * w], coat, [x + (hind ? 0.02 : 0), 0.36, z]);
    b.set(shin, knee);
    b.box([0.1 * w, 0.09, 0.1 * w], dark, [x + (hind ? 0.02 : 0.01), 0.045, z]);
  }
  b.set(PART.neck, piv.neck, true);
  b.box([0.42, 0.22, 0.17 * k], coat, [0.74, 1.55, 0], [0, 0, 0.95], [0.7, 0.9]);
  b.box([0.4, 0.15, 0.14], coat, [0.98, 1.68, 0], [0, 0, -0.75], [0.75, 0.8]);
  b.set(PART.neck, piv.neck);
  b.box([0.4, 0.05, 0.05], dark, [0.7, 1.68, 0], [0, 0, 0.95]);
  b.box([0.05, 0.08, 0.03], dark, [0.86, 1.86, -0.04]);
  b.box([0.05, 0.08, 0.03], dark, [0.86, 1.86, 0.04]);
  if (b.hi) b.box([0.02, 0.02, 0.15], 0x2a1d14, [1.07, 1.57, 0]);
  b.set(PART.tail, piv.tail);
  b.box([0.08, 0.6, 0.07], dark, [-0.8, 1.04, 0], [0, 0, -0.25], [1.6, 1.6]);
}

// ---------------------------------------------------------------- gun

function gun(b: Builder, look: Look) {
  b.mount(false);
  const iron = 0x2c2a28, wood = look.carriage, bronze = 0xa8803a;
  // Spokes a shade lighter than the felloes, against the dark iron tyre, so the wheel reads as
  // spoked (not a disc) at mid zoom; real carriages were painted one colour, weathered unevenly.
  const spokeWood = new THREE.Color(wood).lerp(new THREE.Color(0xd8c8a0), 0.28).getHex();
  // Everything is laid out from the wheel radius (gunWheelRadius, the presentation's rolling
  // radius): a 6-pounder's wheel stood about 0.8 of a man's height, so the wheels read at range.
  const R = gunWheelRadius, lift = R - 0.45;
  b.set(PART.carriage, piv.carriage);
  b.box([0.1, 0.1, 0.92], iron, [0, R, 0]);
  for (const z of [-0.15, 0.15]) b.box([1.15, 0.24, 0.06], wood, [-0.2, 0.6 + lift, z], [0, 0, 0.12]);
  b.box([1.6, 0.17, 0.26], wood, [-1.0, 0.33 + lift * 0.4, 0], [0, 0, 0.24 + lift * 0.6], [1, 0.75]);
  b.box([0.18, 0.08, 0.14], iron, [-1.75, 0.07, 0]);
  // Spoked wheels (idea from the trailer renderer, trailers/engine, b5fabbe): their own part so
  // the shader can roll them with the recoil and when the piece is moved. The far model keeps
  // fewer, much thicker spokes and a heavier rim: it is what is drawn at the default zoom.
  b.set(PART.wheel, piv.wheel);
  const spokes = b.hi ? 12 : 8, spokeW = b.hi ? 0.05 : 0.085, felloe = b.hi ? 0.05 : 0.07;
  const rimR = R - 0.012 - felloe, hub = 0.1;
  for (const z of [-0.42, 0.42]) {
    b.add(new THREE.TorusGeometry(rimR, felloe, 4, b.seg(18)), wood, [0, R, z]);
    b.add(new THREE.TorusGeometry(R - 0.012, 0.024, 4, b.seg(18)), iron, [0, R, z]);
    b.cyl(hub, hub, 0.17, wood, [0, R, z], [Math.PI / 2, 0, 0], 8);
    b.cyl(0.055, 0.055, 0.21, iron, [0, R, z], [Math.PI / 2, 0, 0], 6);
    const length = rimR - hub, mid = (rimR + hub) / 2;
    for (let i = 0; i < spokes; i++) {
      const a = i / spokes * Math.PI * 2;
      b.box([spokeW, length, spokeW * 0.8], spokeWood, [-Math.sin(a) * mid, R + Math.cos(a) * mid, z], [0, 0, a]);
    }
  }
  b.set(PART.barrel, piv.barrel);
  const y = 0.72 + lift;
  b.cyl(0.095, 0.135, 1.9, bronze, [0.32, y, 0], [0, 0, -Math.PI / 2], 12);
  b.cyl(0.115, 0.115, 0.1, bronze, [1.2, y, 0], [0, 0, -Math.PI / 2], 12);
  b.ball(0.07, bronze, [-0.68, y, 0], undefined, 8);
  b.cyl(0.04, 0.04, 0.4, bronze, [0, y, 0], [Math.PI / 2, 0, 0], 6);
  if (b.hi) b.cyl(0.14, 0.14, 0.06, bronze, [-0.45, y, 0], [0, 0, -Math.PI / 2], 12);
}

// ---------------------------------------------------------------- model catalogue

function infantry(look: Look, extra: Partial<ManOptions> = {}): ManOptions {
  return { look, coat: look.coat, facing: look.facing, trousers: look.trousers, belts: look.belts, headgear: look.headgear.line,
    knapsack: true, crossbelts: 2, ...extra };
}

/** Builds the geometry for one model in one side/faction uniform. `hi` adds detail and segments. */
export function buildModel(model: ModelId, side: Side, faction: FactionId, hi: boolean): THREE.BufferGeometry {
  const look = lookFor(side, faction);
  const b = new Builder(hi);
  const blue = side === "blue";
  const officerTrim = 0xd8b04a;
  switch (model) {
    case "line": man(b, infantry(look)); musket(b, look); break;
    case "landwehr": man(b, infantry(look, { headgear: "cap", knapsack: false, crossbelts: 1, trousers: 0x5f6066 })); musket(b, look); break;
    case "elite": man(b, infantry(look, { headgear: look.headgear.elite, epaulettes: look.facing })); musket(b, look); break;
    case "pike": man(b, infantry(look, { headgear: "morion", breastplate: true, knapsack: false, crossbelts: 0 })); pike(b, look); break;
    case "archer": man(b, infantry(look, { headgear: "archerHat", knapsack: false, crossbelts: 1, tails: false })); bow(b, look); quiver(b); break;
    case "rifle": man(b, infantry(look, { coat: riflesGreen, facing: look.coat, belts: 0x1b1a1a, trousers: 0x2b3a30,
      headgear: "riflesShako" })); musket(b, look, 1.22, false); break;
    case "officer": man(b, infantry(look, { headgear: "bicorne", knapsack: false, crossbelts: 0, epaulettes: officerTrim,
      sash: blue ? officerTrim : 0xc9a44a, boots: true })); sword(b, look, false); break;
    case "drummer": man(b, infantry(look, { knapsack: false, crossbelts: 1, epaulettes: look.facing })); drum(b, look); break;
    case "standard": man(b, infantry(look, { knapsack: false, crossbelts: 1, epaulettes: look.facing })); standard(b, look, 1.25, 0.95, 3.7); break;
    case "light": case "lightStandard": {
      horse(b, look, look.saddle, false);
      man(b, { look, coat: look.coat, facing: look.facing, trousers: 0xe4dfd0, belts: look.belts, headgear: look.headgear.light,
        braid: look.facing, mounted: true, tails: false, crossbelts: 1 });
      b.mount(true);
      if (model === "light") sword(b, look, true); else standard(b, look, 0.95, 0.72, 3.3);
      break;
    }
    case "heavy": case "heavyStandard": {
      horse(b, look, look.saddle, true);
      man(b, { look, coat: look.coat, facing: look.facing, trousers: 0xe4dfd0, belts: look.belts, headgear: "helmet",
        cuirass: true, mounted: true, boots: true, tails: true });
      b.mount(true);
      if (model === "heavy") sword(b, look, false); else standard(b, look, 0.95, 0.72, 3.3);
      break;
    }
    case "gun": gun(b, look); break;
    case "crew": man(b, infantry(look, { headgear: look.headgear.crew, knapsack: false, crossbelts: 1 })); rammer(b, look); break;
  }
  return b.build();
}
