import { afterEach, describe, expect, it } from "vitest";
import { closeCommandMenus, exclusiveCommandMenus, hotkeyOrder, orderKeys } from "./hudControls";

const live = { replay: false, tactical: true, experimental: true, selected: 2 };

describe("battle hotkeys", () => {
  it("maps O/C/R/B to move, charge, withdraw and bayonet in either case", () => {
    expect(orderKeys).toEqual({ o: "move", c: "charge", r: "withdraw", b: "bayonet" });
    for (const [key, order] of Object.entries(orderKeys)) {
      expect(hotkeyOrder({ key }, live)).toBe(order);
      expect(hotkeyOrder({ key: key.toUpperCase() }, live)).toBe(order);
    }
  });

  it("ignores modified keys, other keys and named keys", () => {
    for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const) expect(hotkeyOrder({ key: "o", [modifier]: true }, live)).toBeUndefined();
    for (const key of ["a", "f", "g", "1", " ", "Escape", "Backspace"]) expect(hotkeyOrder({ key }, live)).toBeUndefined();
  });

  it("only arms orders the ruleset and situation allow", () => {
    expect(hotkeyOrder({ key: "o" }, { ...live, selected: 0 })).toBeUndefined();
    expect(hotkeyOrder({ key: "o" }, { ...live, replay: true })).toBeUndefined();
    const classic = { ...live, tactical: false, experimental: false };
    expect(hotkeyOrder({ key: "o" }, classic)).toBe("move");
    for (const key of ["c", "r", "b"]) expect(hotkeyOrder({ key }, classic)).toBeUndefined();
    const v3 = { ...live, experimental: false };
    expect(hotkeyOrder({ key: "c" }, v3)).toBe("charge");
    expect(hotkeyOrder({ key: "r" }, v3)).toBe("withdraw");
    expect(hotkeyOrder({ key: "b" }, v3)).toBeUndefined();
  });
});

describe("order menus", () => {
  let dispose: (() => void) | undefined;
  afterEach(() => { dispose?.(); dispose = undefined; document.body.innerHTML = ""; });

  function menus() {
    document.body.innerHTML = `<div class="bar">
      <details class="imp-hud-command-menu" id="tactics"><summary>Tactics</summary><button>Advance</button></details>
      <details class="imp-hud-command-menu" id="formation"><summary>Formation</summary><button>Column</button></details>
      <details class="imp-hud-command-menu" id="more"><summary>More orders</summary><button>Queue</button></details>
      <details class="field-camera" id="camera"><summary>View</summary></details></div>`;
    return ["tactics", "formation", "more", "camera"].map(id => document.getElementById(id) as HTMLDetailsElement);
  }

  it("closes every open order menu, leaves other disclosures alone and reports the count", () => {
    const [tactics, formation, more, camera] = menus();
    tactics.open = true; formation.open = true; camera.open = true;
    expect(closeCommandMenus(document)).toBe(2);
    expect([tactics.open, formation.open, more.open, camera.open]).toEqual([false, false, false, true]);
    expect(closeCommandMenus(document)).toBe(0);
  });

  it("keeps the given menu and its ancestors open", () => {
    const [tactics, formation] = menus();
    tactics.open = true; formation.open = true;
    expect(closeCommandMenus(document, formation)).toBe(1);
    expect([tactics.open, formation.open]).toEqual([false, true]);
  });

  it("opening one menu closes the others", () => {
    const [tactics, formation, more] = menus();
    dispose = exclusiveCommandMenus(document);
    tactics.open = true;
    tactics.dispatchEvent(new Event("toggle"));
    formation.open = true;
    formation.dispatchEvent(new Event("toggle"));
    expect([tactics.open, formation.open, more.open]).toEqual([false, true, false]);
    // A closing toggle closes nothing else.
    formation.open = false;
    formation.dispatchEvent(new Event("toggle"));
    more.open = true;
    expect(more.open).toBe(true);
    dispose();
    dispose = undefined;
    tactics.open = true;
    tactics.dispatchEvent(new Event("toggle"));
    expect(more.open).toBe(true);
  });
});
