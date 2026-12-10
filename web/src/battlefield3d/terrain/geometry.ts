// Small geometry helpers for the procedural terrain scenery (original code).
import * as THREE from "three";

export type Part = { geometry: THREE.BufferGeometry; color: THREE.ColorRepresentation | ((y: number) => THREE.Color); matrix?: THREE.Matrix4 };

/** Merge parts into one non-indexed geometry with per-vertex colours (flat-shaded look). */
export function mergeParts(parts: readonly Part[], flat = true): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [];
  const tmp = new THREE.Color();
  for (const part of parts) {
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (part.matrix) geometry.applyMatrix4(part.matrix);
    if (flat) { geometry.deleteAttribute("normal"); geometry.computeVertexNormals(); }
    const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      const c = typeof part.color === "function" ? part.color(position.getY(i)) : tmp.set(part.color);
      colors.push(c.r, c.g, c.b);
    }
    geometry.dispose();
    part.geometry.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), euler = new THREE.Euler();
/** Compose a transform from translation, rotation (Euler XYZ) and scale. */
export function transform(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  quaternion.setFromEuler(euler.set(rx, ry, rz));
  return matrix.clone().compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(sx, sy, sz));
}

/** Triangle count of a mesh, counting instances. */
export function triangles(mesh: THREE.Mesh) {
  const g = mesh.geometry;
  const count = (g.index ? g.index.count : g.getAttribute("position").count) / 3;
  return count * ((mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1);
}

/** Dispose every geometry, material and texture under an object. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of [...Object.values(material), ...Object.values(material.userData)]) if (value instanceof THREE.Texture) value.dispose();
      const uniforms = (material as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
      material.dispose();
    }
    (mesh as THREE.InstancedMesh).dispose?.();
  });
}
