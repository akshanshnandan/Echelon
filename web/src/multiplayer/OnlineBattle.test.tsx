import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { RoomView } from "./protocol";
import { Rooms } from "./rooms";

// The online battle draws the server's frames either on the 2D map (default) or through the shared
// 3D seam. The 3D view needs WebGL, so the lazy renderer and the WebGL probe are replaced here; the
// room view itself comes from the real authoritative room code.
const gl = vi.hoisted(() => ({ created: [] as { setup: Record<string, unknown>; dispose: ReturnType<typeof vi.fn> }[] }));
vi.mock("../battlefield3d/graphics", async (original) => ({ ...(await original<typeof import("../battlefield3d/graphics")>()), webglAvailable: () => true }));
vi.mock("../battlefield3d/index", () => ({
  createBattlefield3D: (_canvas: HTMLCanvasElement, options: { setup: Record<string, unknown> }) => {
    const view = { setup: options.setup, dispose: vi.fn(), render: vi.fn(), preset: vi.fn(), resize: vi.fn() };
    gl.created.push(view);
    return view;
  },
}));

import { OnlineBattle } from "./OnlineBattle";

function startedRoom(): RoomView {
  const rooms = new Rooms(() => 0);
  const blue = rooms.create();
  const red = rooms.join(blue.code);
  rooms.act(blue.code, blue.token, { type: "settings", size: 4, map: "orchard" });
  for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
  rooms.act(blue.code, blue.token, { type: "start" });
  return rooms.view(blue.code, blue.token);
}

function mount(issue = vi.fn(async () => null)) {
  const room = startedRoom();
  render(<OnlineBattle room={room} offline={false} issue={issue} onDownload={vi.fn()} onLobby={vi.fn()} onLeave={vi.fn()} />);
  return { room, issue };
}

describe("online battle graphics seam", () => {
  beforeEach(() => {
    gl.created = [];
    localStorage.clear();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("opens on the 2D map with the 3D camera controls hidden", async () => {
    mount();
    const select = screen.getByLabelText("Graphics") as HTMLSelectElement;
    expect(select.value).toBe("2d");
    expect([...select.options].map(option => option.value)).toEqual(expect.arrayContaining(["2d", "3d-low", "3d-medium", "3d-high"]));
    expect(screen.queryByText("Overhead")).toBeNull();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(gl.created).toHaveLength(0);
  });

  it("builds one 3D view from the room's map, size and server units, and drops it on returning to 2D", async () => {
    const { room } = mount();
    fireEvent.change(screen.getByLabelText("Graphics"), { target: { value: "3d-medium" } });
    await waitFor(() => expect(gl.created).toHaveLength(1));
    const units = room.match!.frame.units;
    expect(gl.created[0].setup).toMatchObject({
      size: 4, map: "orchard",
      blue: units.filter(unit => unit.side === "blue").map(unit => unit.kind),
      red: units.filter(unit => unit.side === "red").map(unit => unit.kind),
    });
    expect(screen.getByText("Overhead")).toBeTruthy();
    expect(screen.getByText("Reset view")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Graphics"), { target: { value: "2d" } });
    expect(gl.created[0].dispose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Overhead")).toBeNull();
  });
});
