// @vitest-environment node
import { describe, expect, it } from "vitest";
import { controlsHelp, type ControlsContext } from "./controls-help";

const keys = (context: ControlsContext) => controlsHelp(context).flatMap(section => section.entries.map(entry => entry.keys));

describe("keyboard and mouse help (M-B2)", () => {
  it("lists only bindings multiplayer has: no pause, tactical hotkeys or keyboard camera", () => {
    const online = keys({ online: true, tactical: true, bayonet: true, threeD: true });
    expect(online).toEqual(expect.arrayContaining(["Left-drag", "1–9", "Ctrl or Shift + 1–9", "Escape", "Right-drag",
      "Shift + right-click", "Mouse wheel", "Middle-drag"]));
    for (const absent of ["Space", "C", "R", "B", "O", "W A S D", "Q / E", "F", "Alt + hover"]) expect(online).not.toContain(absent);
  });

  it("adds tactical, bayonet and 3D camera bindings only when the battle has them", () => {
    const basic = keys({});
    expect(basic).toEqual(expect.arrayContaining(["Space", "W A S D", "O", "Alt + hover"]));
    for (const absent of ["C", "R", "B", "Q / E", "Z / X", "F"]) expect(basic).not.toContain(absent);
    expect(keys({ tactical: true })).toEqual(expect.arrayContaining(["C", "R"]));
    expect(keys({ tactical: true })).not.toContain("B");
    expect(keys({ tactical: true, bayonet: true })).toContain("B");
    expect(keys({ threeD: true })).toEqual(expect.arrayContaining(["Q / E", "Z / X", "F"]));
  });

  it("never repeats a binding within a section", () => {
    for (const context of [{}, { online: true }, { tactical: true, bayonet: true, threeD: true }])
      for (const section of controlsHelp(context))
        expect(new Set(section.entries.map(entry => entry.keys)).size).toBe(section.entries.length);
  });
});
