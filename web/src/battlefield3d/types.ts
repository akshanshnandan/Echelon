// Shared contracts for the 3D battlefield presentation layer.
//
// The 3D renderer is presentation only. It consumes the same authoritative inputs as the 2D
// tactical canvas (map.ts paint): a sampled Frame, the current fractional tick, the recent
// authoritative Event window and the UI Overlay. It never runs combat and never writes to the
// simulation. Coordinates: three.js X = field x, three.js Z = field y, three.js Y = visual
// height. One three.js unit is one field unit. A field facing angle θ (radians, atan2 in field
// x/y) maps to a rotation of -θ about +Y for a model whose forward axis is +X.
import type * as THREE from "three";
import type { GeneratedBattlefield } from "../gameplay/battlefield-generator";
import type { Size, UnitKind } from "../gameplay/catalog";
import type { Event, Frame, Point, Side } from "../gameplay/field";
import type { FactionId } from "../gameplay/factions";
import type { Overlay } from "../gameplay/map";
import type { MapId } from "../gameplay/terrain";

export type Quality = "low" | "medium" | "high";
export type GraphicsMode = "2d" | `3d-${Quality}`;

/** Everything static about a battle that the renderer may use to build its scene. */
export type BattlefieldSetup = {
  size: Size;
  /** undefined = legacy v1 open field without terrain patches. */
  map?: MapId;
  generated?: GeneratedBattlefield;
  blue: readonly UnitKind[];
  red: readonly UnitKind[];
  blueFaction?: FactionId;
  redFaction?: FactionId;
  /**
   * The local player's side (presentation only: the opening camera frames this army). Default blue.
   * "neutral" (spectators) opens on both armies side-on, favouring neither.
   */
  player?: Side | "neutral";
};

export type QualitySettings = {
  quality: Quality;
  /** Max device pixel ratio for the WebGL canvas. */
  pixelRatio: number;
  antialias: boolean;
  /** Shadow map size; 0 disables shadows. */
  shadowMap: 0 | 1024 | 2048 | 4096;
  /** Multiplier on soldier figures per regiment (1 = full). */
  figureScale: number;
  /** Multiplier on decorative tree/reed/scatter density inside authoritative patches. */
  foliage: number;
  /** Whether the landscape beyond the battlefield boundary is built. */
  surround: boolean;
  /** Effect particle budgets (hard caps). */
  smokeBudget: number;
  sparkBudget: number;
  dustBudget: number;
};

export const qualityPresets: Record<Quality, QualitySettings> = {
  low: { quality: "low", pixelRatio: 1, antialias: false, shadowMap: 0, figureScale: .5, foliage: .45, surround: false,
    smokeBudget: 90, sparkBudget: 40, dustBudget: 40 },
  medium: { quality: "medium", pixelRatio: 1.5, antialias: true, shadowMap: 2048, figureScale: .75, foliage: .75, surround: true,
    smokeBudget: 260, sparkBudget: 90, dustBudget: 120 },
  high: { quality: "high", pixelRatio: 2, antialias: true, shadowMap: 4096, figureScale: 1, foliage: 1, surround: true,
    smokeBudget: 600, sparkBudget: 180, dustBudget: 260 },
};

/** Visual ground height in field units. Elevation is presentation only; it never affects play. */
export type HeightSampler = (x: number, y: number) => number;

/** Per-frame inputs every layer receives. */
export type FrameInput = {
  frame: Frame;
  tick: number;
  recent: readonly Event[];
  overlay: Overlay;
  /** Wall-clock seconds since the view was created (for idle sway, water, flutter). */
  time: number;
  /** Wall-clock seconds since the previous render, clamped to [0, 0.1]. */
  dt: number;
  camera: THREE.PerspectiveCamera;
};

export interface TerrainLayer {
  readonly object: THREE.Object3D;
  /** Visual ground height at field point (x, y), including outside the boundary. */
  heightAt: HeightSampler;
  /**
   * How far the modelled ground reaches beyond the field boundary on every side (field units).
   * The camera keeps its eye inside it so the edge of the landscape is never seen from outside.
   */
  readonly extent?: number;
  /**
   * Optional per-frame animation (water shimmer, foliage sway) and view-dependent effects
   * (camera cut-away). focus is the ground point the camera orbits, in field coordinates.
   */
  update?(time: number, camera?: THREE.PerspectiveCamera, focus?: Point): void;
  stats(): Record<string, number>;
  dispose(): void;
}

export interface ArmyLayer {
  readonly object: THREE.Object3D;
  update(input: FrameInput): void;
  /** Rendered figure counts etc. for benchmarks. */
  stats(): Record<string, number>;
  dispose(): void;
}

export interface EffectsLayer {
  readonly object: THREE.Object3D;
  update(input: FrameInput): void;
  stats(): Record<string, number>;
  /** Optional: light smoke from the scene's sun (warm cast, forward-scattered glow). */
  setLighting?(sunDirection: THREE.Vector3, sunColor: THREE.ColorRepresentation): void;
  dispose(): void;
}

export type LayerContext = { setup: BattlefieldSetup; settings: QualitySettings; heightAt: HeightSampler };

export type CameraPreset = "overhead" | "angled" | "ground" | "fit" | "reset";
/** Orbit pose: the camera looks at target from distance, yaw around +Y, pitch above horizon. */
export type CameraPose = { target: Point; distance: number; yaw: number; pitch: number };
