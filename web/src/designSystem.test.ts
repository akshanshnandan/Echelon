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
    expect([...families].sort()).toEqual(["Cormorant Garamond", "Source Sans 3"]);
    for (const font of ["cormorant-garamond-variable-latin.woff2", "source-sans-3-variable-latin.woff2",
      "OFL-CormorantGaramond.txt", "OFL-SourceSans3.txt"]) expect(existsSync(join(web, "public/fonts", font))).toBe(true);
  });

  it("loads no third-party font services and canvas text uses the same families", () => {
    for (const page of ["index.html", "field-command.html", "multiplayer.html", "experimental/battlefield/index.html"])
      expect(read(join(web, page))).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    const scripts = [...files(src, /\.(ts|tsx)$/).filter(path => !/\.test\.tsx?$/.test(path)), join(web, "experimental/battlefield/main.js")];
    const canvasFonts = scripts.flatMap(path => [...read(path).matchAll(/\.font\s*=\s*([^;]+)/g)].map(match => match[1]));
    expect(canvasFonts.length).toBeGreaterThan(0);
    for (const font of canvasFonts) expect(font).toMatch(/Cormorant Garamond|Source Sans 3/);
  });

  it("gives parchment buttons hover, press, selected, disabled, focus, primary and secondary states", () => {
    const css = read(join(src, "command-ui.css"));
    for (const state of [".parchment-button:hover", ".parchment-button:active", "[aria-pressed=\"true\"]", "[aria-current=\"step\"]",
      ".parchment-button:disabled", ":focus-visible", ".parchment-button-primary", ".parchment-button-secondary",
      "prefers-reduced-motion", "forced-colors"]) expect(css).toContain(state);
    expect(css).toMatch(/clip-path:\s*var\(--paper-edge\)/);
  });

  it("keeps the documented colour tokens", () => {
    const css = read(join(src, "command-ui.css")).toLowerCase();
    for (const color of ["#28221c", "#191b1b", "#d6bf91", "#e7d4ac", "#b6a17d", "#382c21", "#9b8153", "#763d35"])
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

  it("styles the site header and historical dialog in exactly one place", () => {
    for (const selector of [/\.site-header\s*\{/, /\.war-dialog\s*\{/]) {
      const owners = files(src, /\.css$/).filter(path => selector.test(read(path)));
      expect(owners.map(path => relative(src, path))).toEqual(["headquarters.css"]);
    }
  });

  it("leaves research tab buttons to the shared parchment button", () => {
    // M7: three conflicting route rule sets once made the unselected "Recorded battles" tab ink on charcoal.
    const restyled = /\.(?:research-tabs|arena-mode-tabs)[^{]*\bbutton\b[^{]*\{/;
    expect(files(src, /\.css$/).filter(path => restyled.test(read(path))).map(path => relative(src, path))).toEqual([]);
  });
});
