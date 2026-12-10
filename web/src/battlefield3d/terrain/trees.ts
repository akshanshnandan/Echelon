// Procedural low-poly trees for the 3D battlefield, drawn as one InstancedMesh per silhouette.
// Original geometry built from three.js primitives; no downloaded models or textures.
import * as THREE from "three";
import { cutawayFragment, cutawayFragmentHead, cutawayVertex, cutawayVertexHead, type CutawayUniforms } from "./cutaway";
import { mergeParts, transform, type Part } from "./geometry";
import { mulberry } from "./noise";
import type { Species, TreeInstance } from "./placement";

const bark = "#5a4632", birch = "#c9c3b4";
const leaf = (low: string, high: string, from: number, to: number) => {
  const a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  return (y: number) => c.copy(a).lerp(b, Math.min(1, Math.max(0, (y - from) / (to - from))));
};

/** Lumpy icosahedron so crowns read as foliage masses rather than balls. */
function lump(radius: number, detail: number, seed: number) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const random = mulberry(seed);
  const position = geometry.getAttribute("position");
  const offsets = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(3)},${position.getY(i).toFixed(3)},${position.getZ(i).toFixed(3)}`;
    let k = offsets.get(key);
    if (k === undefined) { k = .82 + random() * .3; offsets.set(key, k); }
    position.setXYZ(i, position.getX(i) * k, position.getY(i) * k * .92, position.getZ(i) * k);
  }
  return geometry;
}

/** Unit-height geometry (y from 0 to ~1) for each silhouette. */
export function treeGeometry(species: Species): THREE.BufferGeometry {
  const parts: Part[] = [];
  if (species === "deciduous" || species === "fruit") {
    const fruit = species === "fruit";
    const trunkTop = fruit ? .42 : .5;
    parts.push({ geometry: new THREE.CylinderGeometry(.035, .06, trunkTop, 6), color: bark, matrix: transform(0, trunkTop / 2, 0) });
    parts.push({ geometry: new THREE.CylinderGeometry(.015, .025, .22, 4), color: bark, matrix: transform(.07, trunkTop + .02, 0, 0, 0, -.7) });
    const crown = fruit ? leaf("#3d5a2a", "#7d9450", .35, .95) : leaf("#2f4a26", "#7a9150", .4, 1);
    const lobes: [number, number, number, number, number][] = fruit
      ? [[0, .66, 0, .3, 1], [.17, .6, .08, .2, 0], [-.15, .62, -.1, .2, 0], [.02, .78, -.12, .18, 0]]
      : [[0, .66, 0, .29, 1], [.17, .58, .1, .2, 0], [-.16, .6, -.08, .21, 0], [.06, .82, -.06, .19, 0], [-.08, .55, .17, .17, 0]];
    lobes.forEach(([x, y, z, r, detail], i) => parts.push({ geometry: lump(r, detail, 11 + i * 7), color: crown, matrix: transform(x, y, z) }));
  } else if (species === "conifer") {
    parts.push({ geometry: new THREE.CylinderGeometry(.025, .045, .3, 5), color: bark, matrix: transform(0, .15, 0) });
    const crown = leaf("#1f3a28", "#4f6e44", .15, 1);
    for (const [r, h, base] of [[.27, .48, .14], [.21, .4, .38], [.14, .32, .62]] as const)
      parts.push({ geometry: new THREE.ConeGeometry(r, h, 7), color: crown, matrix: transform(0, base + h / 2, 0, 0, base * 3, 0) });
  } else {
    parts.push({ geometry: new THREE.CylinderGeometry(.022, .035, .3, 5), color: birch, matrix: transform(0, .15, 0) });
    const crown = leaf("#3a5a2c", "#8fa25a", .2, 1);
    parts.push({ geometry: lump(.5, 1, 91), color: crown, matrix: transform(0, .6, 0, 0, 0, 0, .27, .88, .27) });
    parts.push({ geometry: lump(.3, 0, 93), color: crown, matrix: transform(.04, .42, .03, 0, 0, 0, .3, .5, .3) });
  }
  return mergeParts(parts);
}

/**
 * Wind sway in the vertex shader (crowns lean with a slow per-tree phase; trunks stay put) and the
 * camera cut-away dither in the fragment shader. The shadow depth pass uses three's default depth
 * material, so cut trees still cast their shadows.
 */
function addSway(material: THREE.Material, uniforms: { uTime: { value: number } } & CutawayUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCutCamera = uniforms.uCutCamera;
    shader.uniforms.uCutTarget = uniforms.uCutTarget;
    shader.uniforms.uCutParams = uniforms.uCutParams;
    shader.uniforms.uCutWiden = uniforms.uCutWiden;
    shader.vertexShader = "uniform float uTime;\n" + cutawayVertexHead + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float swayPhase = instanceMatrix[3].x * .37 + instanceMatrix[3].z * .23;
        float swayAmount = max(0., position.y - .35) * .035;
        transformed.x += sin(uTime * 1.3 + swayPhase) * swayAmount;
        transformed.z += cos(uTime * 1.1 + swayPhase * 1.3) * swayAmount * .6;
      #endif
      ${cutawayVertex}`);
    shader.fragmentShader = cutawayFragmentHead + shader.fragmentShader.replace("#include <clipping_planes_fragment>",
      `${cutawayFragment}\n  #include <clipping_planes_fragment>`);
  };
  material.customProgramCacheKey = () => "echelon-tree-cutaway";
}

export type TreeMeshes = { meshes: THREE.InstancedMesh[]; update(time: number): void; count: number };

export function createTreeMeshes(trees: readonly TreeInstance[], heightAt: (x: number, y: number) => number, shadows: boolean,
  cutaway: CutawayUniforms): TreeMeshes {
  const uniforms = { uTime: { value: 0 }, ...cutaway };
  const groups: Record<Species, TreeInstance[]> = { deciduous: [], conifer: [], poplar: [], fruit: [] };
  for (const tree of trees) groups[tree.species].push(tree);
  const meshes: THREE.InstancedMesh[] = [];
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
  for (const species of ["deciduous", "conifer", "poplar", "fruit"] as const) {
    const list = groups[species];
    if (!list.length) continue;
    const geometry = treeGeometry(species);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0, flatShading: true });
    addSway(material, uniforms);
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((tree, i) => {
      const w = tree.height * tree.widthScale;
      matrix.compose(new THREE.Vector3(tree.x, heightAt(tree.x, tree.y) - .05, tree.y), q.setFromAxisAngle(up, tree.rotation),
        new THREE.Vector3(w, tree.height, w));
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setRGB(tree.tint[0], tree.tint[1], tree.tint[2]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    mesh.name = `trees-${species}`;
    meshes.push(mesh);
  }
  return { meshes, count: trees.length, update(time) { uniforms.uTime.value = time; } };
}
