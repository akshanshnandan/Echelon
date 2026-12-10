// Instanced meshes for the small ground scenery placed by scatter.ts (original procedural
// geometry from three.js primitives; no downloaded assets). One draw call per kind.
import * as THREE from "three";
import { mergeParts, transform, type Part } from "./geometry";
import { mulberry } from "./noise";
import { flowerColours, scatterHeight, type ScatterItem, type ScatterKind } from "./scatter";

/** Unit geometry per kind, with its base height equal to scatterHeight[kind]. */
export function scatterGeometry(kind: ScatterKind): THREE.BufferGeometry {
  const parts: Part[] = [];
  const random = mulberry(kind.length * 977);
  if (kind === "tussock") {
    // A clump of leaning blades: thin four-sided cones, darker at the base, straw at the tips.
    const blade = (y: number) => new THREE.Color("#3e5226").lerp(new THREE.Color("#a7a35e"), Math.min(1, Math.max(0, y / scatterHeight.tussock)));
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + random() * .5, lean = .25 + random() * .35, h = scatterHeight.tussock * (.7 + random() * .3);
      // Open-ended: the base cap sits in the turf and is never seen (halves the triangles).
      parts.push({ geometry: new THREE.ConeGeometry(.022, h, 4, 1, true), color: blade,
        matrix: transform(Math.cos(a) * .03, h / 2 * Math.cos(lean), Math.sin(a) * .03, Math.sin(a) * lean, 0, -Math.cos(a) * lean) });
    }
  } else if (kind === "flowers") {
    // Green stems with white heads; the instance colour gives the heads their hue (stems just darken).
    // Stems are open-ended (their caps are hidden by the head and the turf).
    for (let i = 0; i < 5; i++) {
      const a = random() * Math.PI * 2, d = .025 + random() * .06, h = (scatterHeight.flowers - .01) * (.65 + random() * .35);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      parts.push({ geometry: new THREE.CylinderGeometry(.004, .006, h, 3, 1, true), color: "#4d6a2c", matrix: transform(x, h / 2, z) });
      parts.push({ geometry: new THREE.OctahedronGeometry(.016, 0), color: "#ffffff", matrix: transform(x, h, z, 0, a, 0, 1, .6, 1) });
    }
    parts.push({ geometry: new THREE.ConeGeometry(.05, .035, 5, 1, true), color: "#4f6b2e", matrix: transform(0, .017, 0) });
  } else if (kind === "stone") {
    parts.push({ geometry: new THREE.DodecahedronGeometry(.1, 0), color: "#ffffff", matrix: transform(0, .025, 0, .3, .7, .1, 1.25, .7, 1) });
  } else {
    // Shrub / bramble: two or three lumpy masses, dark inside, lighter on top.
    const leaves = (y: number) => new THREE.Color("#22361d").lerp(new THREE.Color("#5f7a3c"), Math.min(1, Math.max(0, y / scatterHeight.shrub)));
    for (const [x, y, z, r] of [[0, .17, 0, .19], [.13, .12, .06, .13], [-.11, .11, -.07, .14]] as const) {
      const g = new THREE.IcosahedronGeometry(r, 0);
      const p = g.getAttribute("position");
      // Same offset for every copy of a corner (the geometry is unindexed), so the mass stays closed.
      const offsets = new Map<string, number>();
      for (let i = 0; i < p.count; i++) {
        const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
        let k = offsets.get(key);
        if (k === undefined) { k = .8 + random() * .35; offsets.set(key, k); }
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .85, p.getZ(i) * k);
      }
      parts.push({ geometry: g, color: leaves, matrix: transform(x, y, z) });
    }
  }
  return mergeParts(parts);
}

const stoneTint = new THREE.Color("#a29a8a"), mossTint = new THREE.Color("#7f8466");
const flowerTints = flowerColours.map(c => new THREE.Color(c));
const shrubTints = [new THREE.Color(1, 1, 1), new THREE.Color(.92, .78, .62)];

/** One instanced mesh per kind present. Items sit on `heightAt` (slightly sunk so none float). */
export function scatterMeshes(items: readonly ScatterItem[], heightAt: (x: number, y: number) => number, shadows: boolean) {
  const byKind = new Map<ScatterKind, ScatterItem[]>();
  for (const item of items) { const list = byKind.get(item.kind) ?? []; list.push(item); byKind.set(item.kind, list); }
  const meshes: THREE.InstancedMesh[] = [];
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
  const position = new THREE.Vector3(), scale = new THREE.Vector3();
  for (const [kind, list] of byKind) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === "stone" ? .85 : .95, metalness: 0, flatShading: true });
    const mesh = new THREE.InstancedMesh(scatterGeometry(kind), material, list.length);
    list.forEach((item, i) => {
      position.set(item.x, heightAt(item.x, item.y) - (kind === "stone" ? .02 : .01), item.y);
      matrix.compose(position, q.setFromAxisAngle(up, item.rotation), scale.setScalar(item.scale));
      mesh.setMatrixAt(i, matrix);
      if (kind === "flowers") color.copy(flowerTints[item.hue] ?? flowerTints[0]);
      else if (kind === "stone") color.copy(stoneTint).lerp(mossTint, (item.tint - .82) / .36 * .5);
      else if (kind === "shrub") color.copy(shrubTints[item.hue] ?? shrubTints[0]);
      else color.setRGB(1, 1, 1);
      mesh.setColorAt(i, color.multiplyScalar(item.tint));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // Only the shrubs are tall enough for their shadows to matter.
    mesh.castShadow = shadows && kind === "shrub";
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    mesh.name = `scatter-${kind}`;
    meshes.push(mesh);
  }
  return meshes;
}
