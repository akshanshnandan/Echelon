// Terrain layer for the 3D battlefield (presentation only).
//
// Builds the ground heightfield with a baked texture, forests, marsh water and reeds, the river
// with bridges, boundary stakes and fence, and the landscape ring beyond the field (a pasture
// margin continuing the field's grass, then farmland), all from the
// authoritative terrain patches (gameplay/terrain.ts). Every in-field feature lies inside the
// ellipse whose ground effect it suggests; nothing outside the boundary implies play.
//
// Provenance: all geometry, textures and shaders in this directory are original procedural code
// written for Echelon (three.js primitives + canvas painting). No downloaded models or images.
import * as THREE from "three";
import type { BattlefieldSetup, QualitySettings, TerrainLayer } from "../types";
import { createCutawayUniforms, setCutaway, sightTarget } from "./cutaway";
import { fieldMesh, paintField, paintMask, paintRing, ringMesh } from "./ground";
import { disposeTree, triangles } from "./geometry";
import { buildRelief } from "./heightfield";
import { boundaryFence } from "./meadow";
import { mulberry } from "./noise";
import { boundaryStakes, placeFieldTrees, placePuddles, placeReeds, planSurround } from "./placement";
import { planTerrain } from "./plan";
import { defaultSunDirection } from "./sky";
import { buildingGeometry, fenceMesh, hedgeMesh, stakeMesh } from "./surround";
import { createTreeMeshes } from "./trees";
import { bridgeGeometry, reedMesh, waterGeometry, waterMaterial } from "./water";
import { placeOpenScatter, placeUndergrowth } from "./scatter";
import { scatterMeshes } from "./clutter";

export { createSky } from "./sky";
export { makeHeightField } from "./heightfield";

export function createTerrain(ctx: { setup: BattlefieldSetup; settings: QualitySettings }): TerrainLayer {
  const started = typeof performance !== "undefined" ? performance.now() : 0;
  const now = () => typeof performance !== "undefined" ? performance.now() : 0;
  const phases: Record<string, number> = {};
  let mark = started;
  /** Records the time since the previous lap under `ms_<name>` (build profiling). */
  const lap = (name: string) => { const t = now(); phases[`ms_${name}`] = Math.round(t - mark); mark = t; };
  const { setup, settings } = ctx;
  const quality = settings.quality;
  const shadows = settings.shadowMap > 0;
  const plan = planTerrain(setup);
  const relief = buildRelief(plan);
  const root = new THREE.Group();
  root.name = "terrain";

  const puddles = placePuddles(plan);
  lap("plan");
  const fieldTexture = paintField(plan, puddles, quality);
  lap("paintField");
  const roadMask = paintMask(plan, quality);
  lap("paintMask");
  root.add(fieldMesh(plan, relief, fieldTexture, quality, roadMask));
  lap("fieldMesh");

  const surround = settings.surround ? planSurround(plan, relief, settings.foliage) : undefined;
  lap("planSurround");
  const ringTexture = paintRing(plan, surround?.cells ?? [], quality);
  lap("paintRing");
  root.add(ringMesh(plan, relief, ringTexture, quality));
  lap("ringMesh");

  const fieldTrees = placeFieldTrees(plan, settings.foliage);
  const cutaway = createCutawayUniforms();
  const trees = createTreeMeshes([...fieldTrees, ...(surround?.trees ?? [])], relief.ground, shadows, cutaway);
  for (const mesh of trees.meshes) root.add(mesh);
  lap("trees");

  const reeds = placeReeds(plan, puddles, settings.foliage);
  if (reeds.length) {
    const mesh = reedMesh(reeds, relief.ground);
    mesh.castShadow = quality === "high" && shadows;
    mesh.receiveShadow = shadows;
    root.add(mesh);
  }

  // Small ground scenery (visual only): tussocks, wildflowers and stones on open ground, and
  // undergrowth along the woods' edges. One instanced draw call per kind.
  const scatter = [...placeOpenScatter(plan, settings.foliage), ...placeUndergrowth(plan, settings.foliage)];
  for (const mesh of scatterMeshes(scatter, relief.ground, shadows)) root.add(mesh);
  lap("scatter");

  const sunDirection = defaultSunDirection();
  const water = waterGeometry(plan, relief, puddles);
  let waterMat: THREE.ShaderMaterial | undefined;
  if (water) {
    waterMat = waterMaterial(sunDirection);
    const mesh = new THREE.Mesh(water, waterMat);
    mesh.name = "water";
    mesh.renderOrder = 1;
    root.add(mesh);
  }
  const bridge = bridgeGeometry(relief.bridges, relief);
  if (bridge) {
    const mesh = new THREE.Mesh(bridge, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, flatShading: true }));
    mesh.castShadow = mesh.receiveShadow = shadows;
    mesh.name = "bridges";
    root.add(mesh);
  }

  root.add(stakeMesh(boundaryStakes(plan), relief, shadows));
  // Broken post-and-rail fence just outside the boundary (with the landscape ring only).
  const fences = settings.surround ? boundaryFence(plan, mulberry(plan.seed ^ 0xfe7c)) : [];
  if (fences.length) root.add(fenceMesh(fences, relief, shadows));
  if (surround) {
    if (surround.hedges.length) root.add(hedgeMesh(surround.hedges, relief, shadows));
    const buildings = buildingGeometry(surround.buildings, relief);
    if (buildings) {
      const mesh = new THREE.Mesh(buildings, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, flatShading: true }));
      mesh.castShadow = mesh.receiveShadow = shadows;
      mesh.name = "buildings";
      root.add(mesh);
    }
  }
  root.updateMatrixWorld(true);
  lap("rest");
  const buildMs = typeof performance !== "undefined" ? performance.now() - started : 0;

  const toLocal = new THREE.Matrix4(), scratch = new THREE.Vector3(), direction = new THREE.Vector3();
  let triangleCount = 0, drawCalls = 0;
  root.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    triangleCount += triangles(mesh);
    drawCalls++;
  });
  return {
    object: root,
    heightAt: relief.standing,
    extent: plan.ext,
    update(time, camera?: THREE.Camera, focus?: { x: number; y: number }) {
      trees.update(time);
      if (waterMat) waterMat.uniforms.uTime.value = time;
      if (camera) {
        // Tree cut-away around the camera->focus sight line, in terrain-local coordinates.
        camera.updateMatrixWorld();
        toLocal.copy(root.matrixWorld).invert();
        const eye = scratch.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toLocal);
        const target = focus ? { x: focus.x, y: relief.standing(focus.x, focus.y), z: focus.y }
          : sightTarget(eye, camera.getWorldDirection(direction).transformDirection(toLocal), relief.ground);
        setCutaway(cutaway, eye, target);
      }
    },
    stats: () => ({ triangles: Math.round(triangleCount), trees: trees.count, fieldTrees: fieldTrees.length, reeds: reeds.length,
      scatter: scatter.length,
      puddles: puddles.length, bridges: relief.bridges.length, buildings: surround?.buildings.length ?? 0, fences: fences.length, drawCalls,
      buildMs: Math.round(buildMs), cutaway: Math.round(cutaway.uCutParams.value.w * 100) / 100, ...phases }),
    dispose() { disposeTree(root); },
  };
}
