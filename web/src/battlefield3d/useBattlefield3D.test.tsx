import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { graphicsKey } from "./graphics";
import type { BattlefieldSetup } from "./types";

// The seam must not load three.js in 2D, must build exactly one view per 3D choice, and must fall
// back to the 2D map (with a message) when the view cannot start. The real renderer needs WebGL,
// so the lazy module and the WebGL probe are replaced here.
const gl = vi.hoisted(() => ({ available: true, fail: false, created: [] as { dispose: ReturnType<typeof vi.fn>; quality: string }[] }));
vi.mock("./graphics", async (original) => ({ ...(await original<typeof import("./graphics")>()), webglAvailable: () => gl.available }));
vi.mock("./index", () => ({
  createBattlefield3D: (_canvas: HTMLCanvasElement, options: { quality: string }) => {
    if (gl.fail) throw new Error("context lost");
    const view = { dispose: vi.fn(), quality: options.quality };
    gl.created.push(view);
    return view;
  },
}));

import { useBattlefield3D } from "./useBattlefield3D";

const setup = () => ({ width: 1200, height: 800 } as unknown as BattlefieldSetup);

function mount(onFallback = vi.fn(), invalidate = vi.fn()) {
  const canvas = { current: document.createElement("canvas") };
  const hook = renderHook(() => useBattlefield3D(canvas, { setup, onFallback, invalidate }));
  return { ...hook, onFallback, invalidate };
}

describe("useBattlefield3D seam", () => {
  beforeEach(() => {
    gl.available = true; gl.fail = false; gl.created = [];
    localStorage.clear();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("stays on the 2D map by default and never builds a 3D view", async () => {
    const { result, invalidate } = mount();
    expect(result.current.graphics).toBe("2d");
    expect(result.current.want3d.current).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(gl.created).toHaveLength(0);
    expect(result.current.view.current).toBeNull();
    expect(invalidate).toHaveBeenCalled();
  });

  it("persists a 3D choice, builds one view at that quality, and disposes it on switching back", async () => {
    const { result } = mount();
    act(() => result.current.chooseGraphics("3d-high"));
    expect(localStorage.getItem(graphicsKey)).toBe("3d-high");
    expect(result.current.want3d.current).toBe(true);
    await waitFor(() => expect(result.current.view.current).not.toBeNull());
    expect(gl.created).toHaveLength(1);
    expect(gl.created[0].quality).toBe("high");
    act(() => result.current.chooseGraphics("2d"));
    expect(gl.created[0].dispose).toHaveBeenCalledTimes(1);
    expect(result.current.view.current).toBeNull();
    expect(localStorage.getItem(graphicsKey)).toBe("2d");
  });

  it("falls back to 2D with a player-facing message when the view cannot start", async () => {
    gl.fail = true;
    const { result, onFallback } = mount();
    act(() => result.current.chooseGraphics("3d-medium"));
    await waitFor(() => expect(result.current.graphics).toBe("2d"));
    expect(onFallback).toHaveBeenCalledWith(expect.stringContaining("2D map"));
    expect(result.current.view.current).toBeNull();
  });

  it("refuses 3D without WebGL but remembers the preference", () => {
    gl.available = false;
    const { result } = mount();
    act(() => result.current.chooseGraphics("3d-low"));
    expect(result.current.graphics).toBe("2d");
    expect(localStorage.getItem(graphicsKey)).toBe("3d-low");
    expect(gl.created).toHaveLength(0);
  });
});
