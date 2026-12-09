// Landscape ring scenery: low-poly farm buildings, hedgerows and boundary stakes.
// Original procedural geometry built from three.js primitives (no downloaded models).
import * as THREE from "three";
import type { Relief } from "./heightfield";
import { mergeParts, transform, type Part } from "./geometry";
import { mulberry } from "./noise";
import type { Building, Hedge } from "./placement";

/** Gable roof prism along local x: `length` long, `width` across, `rise` high, base at y. */
function roof(parts: Part[], color: string, cx: number, y: number, cz: number, rotation: number, length: number, width: number, rise: number) {
  const m = transform(0, 0, 0, -Math.PI / 2, 0, -Math.PI / 2, width / 1.732, length, rise / 1.5);
  const place = new THREE.Matrix4().makeRotationY(rotation).premultiply(new THREE.Matrix4().makeTranslation(cx, y + rise / 3, cz));
  parts.push({ geometry: new THREE.CylinderGeometry(1, 1, 1, 3, 1), color, matrix: place.multiply(m) });
}

function box(parts: Part[], color: string, cx: number, y: number, cz: number, rotation: number, sx: number, sy: number, sz: number, ox = 0, oz = 0) {
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  // Offset (ox, oz) is in the building's local frame (x along the ridge).
  const x = cx + ox * cos + oz * sin, z = cz - ox * sin + oz * cos;
  parts.push({ geometry: new THREE.BoxGeometry(sx, sy, sz), color, matrix: transform(x, y + sy / 2, z, 0, rotation, 0) });
  return { x, z };
}

export function buildingGeometry(buildings: readonly Building[], relief: Relief) {
  if (!buildings.length) return undefined;
  const parts: Part[] = [];
  const random = mulberry(2027);
  const roofs = ["#8e4a32", "#9c8456", "#5d6168", "#7d4630"];
  for (const b of buildings) {
    const s = b.scale, r = -b.rotation;
    const footprint = [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5], [0, 0]].map(([dx, dz]) => relief.ground(b.x + dx * s, b.y + dz * s));
    const y = Math.min(...footprint) - .15;
    if (b.kind === "farmhouse") {
      const wall = random() < .5 ? "#d8cdb4" : "#c4b496";
      box(parts, wall, b.x, y, b.y, r, 3.2 * s, 1.55 * s + .15, 2 * s);
      roof(parts, roofs[Math.floor(random() * roofs.length)], b.x, y + 1.55 * s + .15, b.y, r, 3.5 * s, 2.3 * s, 1.15 * s);
      box(parts, "#7d6a58", b.x, y + 1.9 * s, b.y, r, .3 * s, .9 * s, .3 * s, 1.1 * s, .2 * s);
    } else if (b.kind === "barn") {
      box(parts, "#7a5a3e", b.x, y, b.y, r, 4 * s, 1.6 * s + .15, 2.4 * s);
      roof(parts, random() < .5 ? "#9c8456" : "#5b4636", b.x, y + 1.6 * s + .15, b.y, r, 4.2 * s, 2.7 * s, 1.3 * s);
    } else if (b.kind === "church") {
      const stone = "#c9bfa8", slate = "#5d6168";
      box(parts, stone, b.x, y, b.y, r, 6 * s, 2.6 * s + .15, 2.8 * s);
      roof(parts, slate, b.x, y + 2.6 * s + .15, b.y, r, 6.2 * s, 3.1 * s, 1.6 * s);
      const tower = box(parts, stone, b.x, y, b.y, r, 1.9 * s, 5.8 * s, 1.9 * s, -3.6 * s, 0);
      parts.push({ geometry: new THREE.ConeGeometry(1.45 * s, 3.2 * s, 4), color: slate,
        matrix: transform(tower.x, y + 5.8 * s + 1.6 * s, tower.z, 0, r + Math.PI / 4, 0) });
      box(parts, stone, b.x, y, b.y, r, 1.4 * s, 2.2 * s, 1.4 * s, 3.4 * s, 0);
    } else {
      const white = "#d9d2bf";
      parts.push({ geometry: new THREE.CylinderGeometry(.85, 1.3, 4.3, 8), color: white, matrix: transform(b.x, y + 2.15, b.y) });
      parts.push({ geometry: new THREE.ConeGeometry(1.15, 1.3, 8), color: "#5b4636", matrix: transform(b.x, y + 4.3 + .65, b.y) });
      const cos = Math.cos(r), sin = Math.sin(r);
      const hubX = b.x + 1.1 * cos, hubZ = b.y - 1.1 * sin, hubY = y + 4.1;
      // Four sails in the plane perpendicular to the mill's facing (local x).
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + .35;
        const lateral = Math.cos(a) * 2.05, up = Math.sin(a) * 2.05;
        const matrix = new THREE.Matrix4().makeRotationY(r).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - a));
        matrix.setPosition(hubX + sin * lateral, hubY + up, hubZ + cos * lateral);
        parts.push({ geometry: new THREE.BoxGeometry(.06, 4.1, .55), color: k % 2 ? "#e2dccb" : "#cfc6b0", matrix });
      }
      parts.push({ geometry: new THREE.BoxGeometry(.3, .3, .3), color: "#5b4636", matrix: transform(hubX, hubY, hubZ, 0, r, 0) });
    }
  }
  return mergeParts(parts);
}

export function hedgeGeometry() {
  const geometry = new THREE.BoxGeometry(1, 1, 1, 10, 2, 2);
  geometry.translate(0, .5, 0);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const bump = Math.sin(x * 37.1 + z * 11.3) * .5 + Math.sin(x * 71.7) * .5;
    if (y > .9) position.setY(i, y + bump * .12);
    else if (y > .1) position.setZ(i, z * (1 + bump * .12));
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function hedgeMesh(hedges: readonly Hedge[], relief: Relief, shadows: boolean) {
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, flatShading: true });
  const mesh = new THREE.InstancedMesh(hedgeGeometry(), material, hedges.length);
  const random = mulberry(3301), matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
  const base = new THREE.Color("#3e5530");
  hedges.forEach((h, i) => {
    matrix.compose(new THREE.Vector3(h.x, relief.ground(h.x, h.y) - .1, h.y), q.setFromAxisAngle(up, h.vertical ? Math.PI / 2 : 0),
      new THREE.Vector3(h.length, h.height + .1, .75));
    mesh.setMatrixAt(i, matrix);
    const k = .8 + random() * .35;
    mesh.setColorAt(i, color.copy(base).multiplyScalar(k));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  mesh.computeBoundingSphere();
  mesh.name = "hedges";
  return mesh;
}

export function stakeMesh(stakes: readonly { x: number; y: number; height: number; corner: boolean }[], relief: Relief, shadows: boolean) {
  const geometry = mergeParts([
    { geometry: new THREE.BoxGeometry(.07, 1, .07), color: "#8a7458", matrix: transform(0, .5, 0) },
    { geometry: new THREE.BoxGeometry(.075, .14, .075), color: "#e6dfcc", matrix: transform(0, .93, 0) },
  ]);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
  const mesh = new THREE.InstancedMesh(geometry, material, stakes.length);
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion();
  stakes.forEach((s, i) => {
    const w = s.corner ? 1.8 : 1;
    matrix.compose(new THREE.Vector3(s.x, relief.ground(s.x, s.y) - .03, s.y), q, new THREE.Vector3(w, s.height, w));
    mesh.setMatrixAt(i, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.computeBoundingSphere();
  mesh.name = "boundary-stakes";
  return mesh;
}
