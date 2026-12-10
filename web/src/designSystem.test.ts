import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Guards the Echelon design system: two typefaces, one token source, complete parchment button states.
const src = dirname(fileURLToPath(import.meta.url));
const web = join(src, "..");

function files(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, pattern);
    return pattern.test(name) ? [path] : [];
  });
}

const stylesheets = [...files(src, /\.css$/), join(web, "experimental/battlefield/style.css")];
const read = (path: string) => readFileSync(path, "utf8");

// Remove the only places allowed to name a family literally: @font-face rules and the two token definitions.
const withoutDefinitions = (css: string) => css
  .replace(/@font-face\s*\{[^}]*\}/g, "")
  .replace(/--font-(display|body)\s*:[^;}]*/g, "");

describe("design system", () => {
  it("names font families only through the two typography tokens", () => {
    const literal = /(?<![\w-])font(?:-family)?\s*:[^;}]*(["']|\b(?:serif|sans-serif|monospace|system-ui|Georgia|Arial|Segoe)\b)/g;
    const offenders = stylesheets.flatMap(path =>
      [...withoutDefinitions(read(path)).matchAll(literal)].map(match => `${relative(web, path)}: ${match[0].trim()}`));
    expect(offenders).toEqual([]);
  });

  it("defines exactly two self-hosted families", () => {
    const families = new Set(stylesheets.flatMap(path =>
      [...read(path).matchAll(/@font-face\s*\{[^}]*font-family:\s*"([^"]+)"/g)].map(match => match[1])));
    expect([...families].sort()).toEqual(["Cinzel", "EB Garamond"]);
    for (const font of ["cinzel-variable-latin.woff2", "eb-garamond-variable-latin.woff2",
      "OFL-Cinzel.txt", "OFL-EBGaramond.txt"]) expect(existsSync(join(web, "public/fonts", font))).toBe(true);
  });

  it("loads no third-party font services and canvas text uses the same families", () => {
    for (const page of ["index.html", "field-command.html", "multiplayer.html", "experimental/battlefield/index.html"])
      expect(read(join(web, page))).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    const scripts = [...files(src, /\.(ts|tsx)$/).filter(path => !/\.test\.tsx?$/.test(path)), join(web, "experimental/battlefield/main.js")];
    const canvasFonts = scripts.flatMap(path => [...read(path).matchAll(/\.font\s*=\s*([^;]+)/g)].map(match => match[1]));
    expect(canvasFonts.length).toBeGreaterThan(0);
    for (const font of canvasFonts) expect(font).toMatch(/Cinzel|EB Garamond/);
    for (const page of ["index.html", "field-command.html", "multiplayer.html"]) {
      const preloads = [...read(join(web, page)).matchAll(/rel="preload" href="\/fonts\/([^"]+)"/g)].map(match => match[1]);
      expect(preloads.sort()).toEqual(["cinzel-variable-latin.woff2", "eb-garamond-variable-latin.woff2"]);
    }
  });

  it("gives parchment buttons hover, press, selected, disabled, focus, primary and secondary states", () => {
    const css = read(join(src, "command-ui.css"));
    for (const state of [".parchment-button:hover", ".parchment-button:active", "[aria-pressed=\"true\"]", "[aria-current=\"step\"]",
      ".parchment-button:disabled", ":focus-visible", ".parchment-button-primary", ".parchment-button-secondary",
      "prefers-reduced-motion", "forced-colors"]) expect(css).toContain(state);
    expect(css).toMatch(/clip-path:\s*var\(--paper-edge\)/);
  });

  it("keeps the documented Imperial colour tokens", () => {
    const css = read(join(src, "command-ui.css")).toLowerCase();
    // Wood, charcoal, crimson, dark crimson, gold, brass, parchment, light parchment, ink.
    for (const color of ["#21150f", "#171310", "#701d18", "#45120f", "#c8a05c", "#a68143", "#d8bc88", "#ead4ab", "#39271b"])
      expect(css).toContain(color);
  });

  it("defines each shared token once, so no route stylesheet silently re-themes the product", () => {
    const counts = new Map<string, string[]>();
    for (const path of files(src, /\.css$/))
      for (const match of read(path).matchAll(/(--(?:command|hq|font)-[\w-]+)\s*:/g))
        counts.set(match[1], [...(counts.get(match[1]) ?? []), relative(web, path)]);
    const duplicated = [...counts].filter(([, where]) => where.length > 1).map(([token, where]) => `${token}: ${where.join(", ")}`);
    expect(duplicated).toEqual([]);
  });

  it("styles the global header and historical dialog in exactly one place", () => {
    const owners = (selector: RegExp) => files(src, /\.css$/).filter(path => selector.test(read(path)))
      .map(path => relative(src, path).replace(/\\/g, "/"));
    expect(owners(/\.imp-header\s*\{/)).toEqual(["imperial/imperial.css"]);
    expect(owners(/\.war-dialog\s*\{/)).toEqual(["headquarters.css"]);
    // The retired per-route headers must not come back as parallel navigation styles.
    expect(owners(/\.(?:site-header|recruit-navigation|online-mast)\b/)).toEqual([]);
  });

  it("leaves research tab buttons to the shared parchment button", () => {
    // M7: three conflicting route rule sets once made the unselected "Recorded battles" tab ink on charcoal.
    const restyled = /\.(?:research-tabs|arena-mode-tabs)[^{]*\bbutton\b[^{]*\{/;
    expect(files(src, /\.css$/).filter(path => restyled.test(read(path))).map(path => relative(src, path))).toEqual([]);
  });

  it("never lets the legacy gold .field-primary paint over the crimson parchment-button-primary plate", () => {
    // Quick Battle carries both classes; an unguarded `.field-paper .field-primary { background }` made it gold.
    const unguarded = /(?<!:not\()\.field-primary(?![\w-])(?!:not\(\.parchment-button\))[^{,]*\{[^}]*background/;
    const offenders = files(src, /\.css$/).flatMap(path => read(path).split("}")
      .filter(rule => unguarded.test(`${rule}}`)).map(rule => `${relative(src, path)}: ${rule.trim().split("{")[0]}`));
    expect(offenders).toEqual([]);
  });

  it("styles the shared multiplayer room and controls-help hooks", () => {
    const online = read(join(src, "multiplayer/online.css")), battle = read(join(src, "gameplay/battle.css"));
    for (const hook of [".net-indicator[data-quality=offline]", ".room-banner[data-kind=reconnect]", ".rematch-panel",
      ".spectator-chip", ".spectator-count"]) expect(online).toContain(hook);
    for (const hook of [".controls-help", ".controls-help kbd", ".field-ruleset"]) expect(battle).toContain(hook);
  });

  it("gives Select a battle the shared interior scene and gold laurel heading", () => {
    // The Play flow was the one interior page left on a blurred map with a plain parchment title.
    const css = read(join(src, "gameplay/battle-selection.css"));
    const game = read(join(src, "gameplay/Game.tsx"));
    expect(css).toContain("/imperial/hero/owner-1920.webp");
    expect(css).not.toContain("/launch/field-command.jpg");
    expect(css).toMatch(/\.selection-heading \.imp-heading__title\s*\{[^}]*var\(--gold-leaf\)/);
    for (const corner of ["--corner-tl", "--corner-br"]) expect(css).toContain(corner);
    expect(game).toMatch(/<PageHeading laurels eyebrow="Field Command" title="Select a battle"/);
  });

  it("clips the Select a battle heading smoke so phones never scroll sideways", () => {
    // The smoke pool behind the heading reaches 14% past the column; at 390px it widened the page
    // to 430px (#575.2) until the page clipped horizontal overflow.
    const css = read(join(src, "gameplay/battle-selection.css"));
    expect(css).toMatch(/\.selection-heading::before\s*\{[^}]*inset:\s*-[\d.]+rem -14%/);
    expect(css).toMatch(/\.recruitment\.battle-selection\s*\{[^}]*overflow-x:\s*clip/);
  });

  it("scopes the App's element rules so the campaign-dev Field battle does not inherit them", () => {
    // ?campaign-dev=1 loads style.css and phase12.css but renders the Field battle outside .app-shell;
    // bare footer/button/:focus-visible rules underlined its roster tray and outlined its briefing (#569b).
    const selectors = (css: string) => (css.replace(/\/\*[\s\S]*?\*\//g, "").match(/[^{}]+(?=\{)/g) ?? [])
      .flatMap(group => group.split(/,(?![^(]*\))/)).map(selector => selector.trim()).filter(selector => selector && !selector.startsWith("@"));
    for (const sheet of ["style.css", "phase12.css"]) {
      const found = selectors(read(join(src, sheet)));
      expect(found.length, sheet).toBeGreaterThan(50);
      expect(found.filter(selector => /^(footer|button|a|main|input|select)\b(?![-\w])|^:focus-visible/.test(selector)), sheet).toEqual([]);
      expect(found, sheet).toContain(":where(.app-shell) footer");
    }
  });

  it("gives every alert the shared paper notice and every wait the shared compass line", () => {
    // Replays showed a bare pink "Request failed" line and the legacy view a grey "loading" div.
    const imperial = join(src, "imperial/imperial.css");
    const css = read(imperial);
    expect(css).toMatch(/\.imp-notice, \.form-error \{[^}]*var\(--command-burgundy\)/);
    expect(css).toMatch(/\.imp-wait::before \{[^}]*animation: imp-wait-turn/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.imp-wait::before \{ animation: none; \}/);
    for (const sheet of stylesheets.filter(path => path !== imperial)) expect(read(sheet), sheet).not.toMatch(/\.form-error\b|\.loading\s*\{/);
    expect(read(join(src, "App.tsx"))).not.toContain('className="loading"');
    expect(read(join(src, "ResearchLab.tsx"))).toContain('<p className="imp-wait" role="status">');
  });

  it("centres a lone alert under the Arena launch and stacks the wait compass on phones", () => {
    // Verifier #570: the Arena slip sat at the far left under the centred CTA; the 390px compass hung off the left edge.
    const css = read(join(src, "imperial/imperial.css"));
    expect(css).toMatch(/:is\(main, \.research-view\) > \.form-error \{ margin-inline: auto; \}/);
    expect(css).toMatch(/max-width: 560px\) \{[^@]*\.imp-wait \{ flex-direction: column;/);
    // The homepage notice keeps the slip's own type instead of inheriting the shared-result paragraph style.
    expect(css).not.toMatch(/\.imp-home__notice p \{/);
  });

  it("never shrinks the Campaign concept ribbon below 12px", () => {
    const css = read(join(src, "imperial/imperial.css"));
    const sizes = [...css.matchAll(/\.imp-campaign__tag\s*\{[^}]*?font(?:-size)?:[^;]*?([\d.]+)rem/g)].map(match => Number(match[1]));
    expect(sizes.length).toBeGreaterThanOrEqual(2);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(.75);
  });

  it("opens battle order menus above the whole tray, sized to their longest order", () => {
    // verifier-2 #541: a bottom-row menu lay over the roster, and "Earthworks 1" was clipped.
    const battle = read(join(src, "gameplay/battle.css")), hud = read(join(src, "imperial/hud/hud.css"));
    expect(battle).toMatch(/\.battle-command-deck \.imp-hud-commands \{ position: relative; \}/);
    expect(battle).toMatch(/\.battle-command-deck \.imp-hud-command-menu \{ position: static;/);
    expect(battle).toMatch(/\.battle-command-deck \.imp-hud-command-menu__list \{ left: auto; bottom: calc\(100% \+ [.\d]+rem\); \}/);
    expect(hud).toMatch(/\.imp-hud-command-menu__list \{[^}]*width: max-content;/);
  });
});
