// Graphics setting: 2D tactical canvas or 3D battlefield at a quality preset. Stored locally;
// `?renderer=2d|3d|3d-low|3d-medium|3d-high` overrides it for a session (benchmarks, captures).
// 3D falls back to 2D automatically when WebGL is unavailable.
import type { GraphicsMode, Quality } from "./types";

export const graphicsKey = "echelon-graphics";
export const graphicsModes: { value: GraphicsMode; label: string }[] = [
  { value: "2d", label: "2D tactical" },
  { value: "3d-low", label: "3D · Low" },
  { value: "3d-medium", label: "3D · Medium" },
  { value: "3d-high", label: "3D · High" },
];

export function parseGraphicsMode(value: string | null | undefined): GraphicsMode | undefined {
  if (!value) return undefined;
  const v = value.toLowerCase();
  if (v === "2d") return "2d";
  if (v === "3d") return "3d-medium";
  return v === "3d-low" || v === "3d-medium" || v === "3d-high" ? v : undefined;
}

export function readGraphicsMode(search: string, storage: Pick<Storage, "getItem"> | undefined, webgl: () => boolean): GraphicsMode {
  const requested = parseGraphicsMode(new URLSearchParams(search).get("renderer")) ?? parseGraphicsMode(storage?.getItem(graphicsKey)) ?? "2d";
  return requested !== "2d" && !webgl() ? "2d" : requested;
}

/** True when the browser can create a WebGL2 (or WebGL1) context. Kept three.js-free on purpose. */
export function webglAvailable() {
  try {
    const probe = document.createElement("canvas");
    return !!(probe.getContext("webgl2") ?? probe.getContext("webgl"));
  } catch { return false; }
}

export const qualityOf = (mode: GraphicsMode): Quality | undefined => mode === "2d" ? undefined : mode.slice(3) as Quality;
