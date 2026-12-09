// Public entry point of the 3D battlefield presentation layer (loaded lazily so the 2D game
// does not download three.js). See docs/workstreams/a-3d.md for the presentation contract.
import { Battlefield3DView, type LayerFactories, type View3DOptions } from "./view3d";

export { Battlefield3DView, webglAvailable } from "./view3d";
export type { Overlay3D, ScreenPoint } from "./overlays";
export * from "./types";

// Each layer package exposes its factory from its own index.ts. The glob keeps this file stable
// while the layers are developed side by side (a missing package simply falls back).
type LayerModule = { createTerrain?: LayerFactories["terrain"]; createSky?: LayerFactories["sky"];
  createArmyLayer?: LayerFactories["army"]; createEffectsLayer?: LayerFactories["effects"] };
const modules = Object.values(import.meta.glob<LayerModule>(["./terrain/index.ts", "./soldiers/index.ts", "./effects/index.ts"], { eager: true }));
const pick = <K extends keyof LayerModule>(key: K) => modules.find(m => m[key])?.[key];

/** The real layers. Kept in one place so tests/fallbacks can construct a view without them. */
export const defaultLayers: LayerFactories = {
  terrain: pick("createTerrain"), sky: pick("createSky"), army: pick("createArmyLayer"), effects: pick("createEffectsLayer"),
};

export function createBattlefield3D(canvas: HTMLCanvasElement, options: Omit<View3DOptions, "layers"> & { layers?: LayerFactories }) {
  return new Battlefield3DView(canvas, { ...options, layers: options.layers ?? defaultLayers });
}
