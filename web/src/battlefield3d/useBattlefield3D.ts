// React seam for the 3D battlefield, shared by every battle screen (single-player live and replay,
// and later the online battle). It owns the graphics setting, lazy-loads the three.js module only
// when a 3D preset is chosen, falls back to 2D when WebGL fails, and exposes the view for the
// screen's own animation loop to call `render(frame, tick, events, overlay)`. Screens keep their
// own input handling, selection and orders; nothing here touches the simulation.
import { useEffect, useRef, useState, type RefObject } from "react";
import { graphicsKey, parseGraphicsMode, qualityOf, readGraphicsMode, webglAvailable } from "./graphics";
import type { BattlefieldSetup, GraphicsMode } from "./types";
import type { Battlefield3DView } from "./view3d";

export interface Battlefield3DSeam {
  graphics: GraphicsMode;
  /** Persists and applies a graphics choice (from a select); 3D falls back to 2D without WebGL. */
  chooseGraphics(value: string): void;
  /** The live view once loaded (null in 2D or while loading). */
  view: RefObject<Battlefield3DView | null>;
  /** True while a 3D mode is chosen: the canvas must not get a 2D context, even while loading. */
  want3d: RefObject<boolean>;
}

export interface Battlefield3DSeamOptions {
  /** Battlefield description for the view; read once when the view is (re)built. */
  setup: () => BattlefieldSetup;
  multiple?: boolean;
  /** Called when the canvas needs a repaint (resize, view created or disposed). */
  invalidate?: () => void;
  /** Called after an automatic fallback to 2D, with a player-facing message. */
  onFallback?: (message: string) => void;
  /**
   * False while the battle setup is not yet known (a spectator waiting for the first frame): the
   * 3D view is built once it turns true. Default true.
   */
  ready?: boolean;
}

export function useBattlefield3D(canvas: RefObject<HTMLCanvasElement | null>, options: Battlefield3DSeamOptions): Battlefield3DSeam {
  const [graphics, setGraphics] = useState<GraphicsMode>(() => readGraphicsMode(location.search, localStorage, webglAvailable));
  const view = useRef<Battlefield3DView | null>(null);
  const want3d = useRef(false);
  want3d.current = graphics !== "2d";
  const latest = useRef(options);
  latest.current = options;
  const ready = options.ready ?? true;

  useEffect(() => {
    const quality = qualityOf(graphics);
    const element = canvas.current;
    const invalidate = () => latest.current.invalidate?.();
    invalidate();
    // The canvas is re-created when the graphics setting changes; keep repainting it on resize.
    const observer = new ResizeObserver(invalidate);
    if (element) observer.observe(element);
    if (!quality || !element || !ready) return () => observer.disconnect();
    let disposed = false, created: Battlefield3DView | undefined;
    const fail = (error: unknown) => {
      console.warn("3D battlefield unavailable; using the 2D map.", error);
      if (!disposed) { setGraphics("2d"); latest.current.onFallback?.("3D graphics could not start on this device. Showing the 2D map."); }
    };
    import("./index").then(({ createBattlefield3D }) => {
      if (disposed) return;
      try {
        created = createBattlefield3D(element, { quality, multiple: latest.current.multiple, setup: latest.current.setup() });
        view.current = created;
        // Automation (benchmarks, captures) requests a renderer in the URL and may inspect the view.
        if (new URLSearchParams(location.search).has("renderer")) (window as { __echelon3d?: Battlefield3DView }).__echelon3d = created;
      } catch (error) { fail(error); }
    }, fail);
    return () => {
      disposed = true; observer.disconnect(); view.current = null; invalidate();
      const automation = window as { __echelon3d?: Battlefield3DView };
      if (created && automation.__echelon3d === created) delete automation.__echelon3d;
      created?.dispose();
    };
    // The 3D view is rebuilt only when the graphics setting changes (or the setup becomes known).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphics, ready]);

  function chooseGraphics(value: string) {
    const mode = parseGraphicsMode(value) ?? "2d";
    localStorage.setItem(graphicsKey, mode);
    setGraphics(mode !== "2d" && !webglAvailable() ? "2d" : mode);
  }

  return { graphics, chooseGraphics, view, want3d };
}
