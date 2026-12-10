// Contact shadows: a soft dark ellipse on the ground under every standing figure, horse and gun.
// It grounds the ranks visually (ambient occlusion where boots and hooves meet the grass), most
// visibly on the Low preset where there is no shadow map. One instanced draw call; presentation
// only. Original code.
import * as THREE from "three";
import type { ModelId } from "./presentation";

/** Shadow footprint (length along facing, width across) in model units, multiplied by figure scale. */
export function contactSize(model: ModelId): [number, number] {
  if (model === "gun") return [3.4, 2.6];
  if (model === "light" || model === "heavy" || model === "lightStandard" || model === "heavyStandard") return [3.3, 1.55];
  return [1.35, 1.15];
}

/** Soft radial falloff (alpha) as a tiny data texture: works without a 2D canvas (tests, workers). */
export function contactTexture(size = 32) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + .5) / size * 2 - 1, y = (j + .5) / size * 2 - 1;
    const r = Math.min(1, Math.hypot(x, y));
    const a = Math.pow(1 - r, 1.6);
    const o = (j * size + i) * 4;
    data[o] = data[o + 1] = data[o + 2] = 255;
    data[o + 3] = Math.round(a * 255);
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class ContactShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly matrices: Float32Array;
  private readonly texture = contactTexture();
  count = 0;

  constructor(readonly cap: number, opacity: number) {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({ color: "#1d140a", map: this.texture, transparent: true, opacity,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, cap));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    this.mesh.name = "army:contact-shadows";
    this.matrices = this.mesh.instanceMatrix.array as Float32Array;
  }

  begin() { this.count = 0; }

  /** Adds an ellipse under a figure at (x, ground y, z) facing `facing` (field radians). */
  add(model: ModelId, x: number, y: number, z: number, facing: number, scale: number) {
    if (this.count >= this.cap) return;
    const [length, width] = contactSize(model);
    const sl = length * scale, sw = width * scale, c = Math.cos(facing), s = Math.sin(facing);
    const m = this.matrices, o = this.count * 16;
    m[o] = c * sl; m[o + 1] = 0; m[o + 2] = s * sl; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = -s * sw; m[o + 9] = 0; m[o + 10] = c * sw; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y + .015; m[o + 14] = z; m[o + 15] = 1;
    this.count++;
  }

  end() {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return 0;
    const im = this.mesh.instanceMatrix;
    im.clearUpdateRanges(); im.addUpdateRange(0, this.count * 16); im.needsUpdate = true;
    return 1;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.texture.dispose();
    this.mesh.dispose();
  }
}
