// Battle HUD wiring guard: the live battle screen consumes the Imperial HUD kit (imperial/hud) and battle.css
// stays layout-only for the kit shell. Paint (background, border, shadow) on the shared shell classes must be
// scoped away from the kit classes so the kit's materials are never overridden by import order.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { orderKeys } from "./hudControls";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "battle.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const battle = readFileSync(join(here, "Battle.tsx"), "utf8");

/** Every top-level and media-nested rule as [selector, body]. */
function rules(source: string): [string, string][] {
  const found: [string, string][] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (let match = pattern.exec(source); match; match = pattern.exec(source))
    found.push([match[1].replace(/@media[^{]*$/, "").trim(), match[2]]);
  return found;
}

const paint = /(^|;|\s)(background|border(-top|-bottom)?|box-shadow)\s*:/;
const shell: [string, string][] = [
  [".field-hud", ".imp-hud-top"],
  [".field-dock", ".imp-hud-deck"],
  [".battle-minimap-frame", ".imp-hud-minimap"],
  [".battle-minimap-toggle", ".imp-hud-minimap__toggle"],
];

describe("battle HUD wiring", () => {
  it("renders the shell, objective, time controls, orders and minimap from the kit", () => {
    for (const part of ["HudBrand", "HudObjective", "HudTimeControls", "LeaveBattleDialog", "MinimapFrame", "UnitDetailsPanel",
      "CommandBar", "CommandButton", "CommandMenu"])
      expect(battle).toMatch(new RegExp(`<${part}[\\s>]`));
    expect(battle).toContain(`className="field-hud imp-hud-top"`);
    expect(battle).toContain(`className="field-dock battle-command-deck imp-hud-deck"`);
    // One speed control only: scripts and tests address it by its label.
    expect(battle.match(/aria-label="Battle speed"/g) ?? []).toHaveLength(0);
  });

  it("gives every order menu an icon and only advertises key caps the keydown handler honours", () => {
    const menus = battle.match(/<CommandMenu [^>]*>/g) ?? [];
    expect(menus.length).toBeGreaterThanOrEqual(3);
    for (const menu of menus) expect(menu).toMatch(/ icon="[a-z]+"/);
    const keys = [...battle.matchAll(/<CommandButton [^>]*?keys="([^"]+)"/g)].map(match => match[1]);
    expect(new Set(keys)).toEqual(new Set(["O", "C", "R", "B"]));
    // aria-keyshortcuts must be honest: each advertised key arms the same order as clicking its plate.
    const plates = [...battle.matchAll(/<CommandButton [^;]*?keys="([A-Z])"[^;]*?selectOrder\("([a-z]+)"\)/g)];
    expect(plates.map(match => match[1]).sort()).toEqual([...keys].sort());
    for (const [, key, order] of plates) expect(orderKeys[key.toLowerCase()], `plate ${key}`).toBe(order);
    // The keydown handler routes through hotkeyOrder (tested in hudControls.test.ts), not ad-hoc key checks.
    expect(battle).toMatch(/hotkeyOrder\(event, \{/);
    expect(battle).toMatch(/selectOrder\(hotkey\)/);
  });

  it("keeps legacy paint off the kit shell", () => {
    for (const [selector, body] of rules(css)) {
      if (!paint.test(body)) continue;
      for (const part of selector.split(",")) {
        // Only rules whose subject (last compound) is a shell element matter; descendants are not the shell.
        const subject = part.trim().split(/\s+|>/).filter(Boolean).pop() ?? "";
        for (const [legacy, kit] of shell)
          if (new RegExp(`${legacy.replace(".", "\\.")}(?![\\w-])`).test(subject))
            expect(subject, `${part.trim()} paints ${legacy} without excluding ${kit}`).toContain(`:not(${kit})`);
      }
    }
  });

  it("keeps the clock visible on landscape phones and fixes band heights per breakpoint", () => {
    expect(css).not.toMatch(/\.field-control\s*\{\s*display:\s*none/);
    expect(css).toMatch(/max-height: 460px\)[\s\S]*--battle-bar: 40px; --battle-deck: 60px;/);
    expect(css).toMatch(/max-width: 620px\)[\s\S]*--battle-bar: 78px; --battle-deck: 140px;/);
  });

  it("cues both edges of the sideways tray and roster and settles swipes on whole plates (#585.3)", () => {
    // A swipe left "ET" of Tactics cut hard at the left edge with nothing to say more lay beyond it.
    const strips = ".field-battle :is(.field-orderbar, .field-roster)";
    const block = (pseudo: string) => css.match(new RegExp(`${strips.replace(/[.()|:]/g, "\\$&")}${pseudo} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(block("::before")).toMatch(/position: sticky; left: 0;/);
    expect(block("::after")).toMatch(/position: sticky; right: 0;/);
    expect(block("::before")).toMatch(/opacity: 0;/);
    expect(css).toMatch(/@supports \(animation-timeline: scroll\(\)\)[\s\S]*?::before \{ animation: hud-edge-fade-in[^}]*animation-timeline: scroll\(x nearest\)/);
    expect(css).toMatch(/\(pointer: coarse\)[^{]*\{[^@]*scroll-snap-type: x mandatory; scroll-padding-inline: var\(--edge-fade\)/);
    expect(css).toMatch(/:is\(\.field-orderbar \.imp-hud-commands, \.field-roster\) > \* \{ scroll-snap-align: start; \}/);
    // The kit's command row scrolls on its own elsewhere (hud.css); inside the order bar it must not be a
    // scroll container, or its plates snap against it and the bar never settles (#593.1).
    expect(readFileSync(join(here, "../imperial/hud/hud.css"), "utf8")).toMatch(/\.imp-hud-commands \{[^}]*overflow-x: auto/);
    expect(css).toMatch(/max-height: 460px\) \{[^@]*\.field-battle \.field-orderbar > \.imp-hud-commands \{ overflow: visible; \}/);
    // No mask on the strips: a mask would clip the fixed Tactics sheet that opens from the tray.
    expect(css).not.toMatch(/\.field-(orderbar|roster)[^{]*\{[^}]*mask-image/);
  });
});
