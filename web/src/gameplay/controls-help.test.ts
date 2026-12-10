// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { controlsHelp, type ControlsContext } from "./controls-help";
import { hotkeyOrder } from "./hudControls";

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

  it("lists no order or division bindings in single-player replays (M-B3)", () => {
    const replay = keys({ replay: true, tactical: true, bayonet: true });
    expect(replay).toEqual(expect.arrayContaining(["Left-click", "Left-drag", "Escape", "Space", "W A S D", "Mouse wheel"]));
    for (const absent of ["O", "1–9", "Ctrl or Shift + 1–9", "Right-click ground", "Right-click enemy", "Right-drag",
      "Shift + right-click", "Alt + hover", "C", "R", "B", "Shift + left-click"]) expect(replay).not.toContain(absent);
    expect(controlsHelp({ replay: true }).map(section => section.title)).not.toContain("Orders");
    expect(keys({ replay: true, threeD: true })).toEqual(expect.arrayContaining(["Q / E", "F"]));
  });

  it("never repeats a binding within a section", () => {
    for (const context of [{}, { online: true }, { tactical: true, bayonet: true, threeD: true }, { replay: true, threeD: true }])
      for (const section of controlsHelp(context))
        expect(new Set(section.entries.map(entry => entry.keys)).size).toBe(section.entries.length);
  });
});

// #357 note 1: the list above only checks itself. These pins tie each listed binding to the handler
// code that implements it, so removing a binding from a battle screen without updating the help fails.
describe("help entries are backed by real handlers (M-B3)", () => {
  const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  const battle = source("./Battle.tsx");
  const online = source("../multiplayer/OnlineBattle.tsx");
  const orders = source("../multiplayer/orders.ts");

  it("single-player bindings exist in Battle.tsx, with the replay guards the replay help relies on", () => {
    expect(battle).toContain('"wasdqezx"');
    expect(battle).toContain('event.code === "Space"');
    // O/C/R/B arm orders through hudControls.hotkeyOrder (M-A4 #541), which Battle.tsx feeds the replay flag.
    expect(battle).toContain("hotkeyOrder(event, { replay: !!replay, tactical, experimental, selected: selected.current.length })");
    const live = { replay: false, tactical: true, experimental: true, selected: 1 };
    expect(["o", "c", "r", "b"].map(key => hotkeyOrder({ key }, live))).toEqual(["move", "charge", "withdraw", "bayonet"]);
    expect(hotkeyOrder({ key: "b" }, { ...live, experimental: false })).toBeUndefined();
    expect(battle).toContain('key === "f"');
    expect(battle).toContain("/^(Digit|Numpad)([1-9])$/");
    expect(battle).toContain("event.ctrlKey || event.shiftKey");
    expect(battle).toContain("onWheel");
    // Replays: no O, no divisions, no right-click; left-click inspects.
    expect(hotkeyOrder({ key: "o" }, { ...live, replay: true })).toBeUndefined();
    expect(battle).toContain("!replay && group");
    expect(battle).toContain("replay && event.button !== 0");
    expect(battle).toMatch(/unit\?\.side === "red" \|\| replay\) \{ choose\(\[\]\); inspect/);
    expect(battle).toContain("<ControlsHelp replay={replay}");
  });

  it("multiplayer bindings exist in OnlineBattle.tsx and orders.ts, and nothing single-player only is wired there", () => {
    expect(online).toContain('event.key !== "Escape"');
    expect(online).toContain("onWheel");
    expect(online).toContain("pointer.button === 2");
    expect(online).toContain("event.button === 1");
    expect(online).toContain("event.shiftKey");
    expect(online).toContain("controlGroupKey");
    expect(orders).toContain("/^(Digit|Numpad)([1-9])$/");
    for (const absent of ['event.code === "Space"', '"wasdqezx"', 'key === "o"']) expect(online).not.toContain(absent);
  });
});
