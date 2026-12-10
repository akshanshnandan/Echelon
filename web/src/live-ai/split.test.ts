import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// vitest runs from web/.
const root = resolve(process.cwd(), "src");

/** Static value imports of a module (type-only imports and dynamic import() are not followed). */
function staticImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const found: string[] = [];
  for (const match of source.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm))
    found.push(match[1]);
  return found;
}

function resolveModule(from: string, specifier: string): string | null {
  if (!specifier.startsWith(".")) return specifier;
  const base = resolve(dirname(from), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, resolve(base, "index.ts")])
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  return null;
}

/** Every module reachable through static imports from the given entry files. */
function staticGraph(entries: string[]) {
  const seen = new Set<string>();
  const queue = entries.map(entry => resolve(root, entry));
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(ts|tsx)$/.test(file)) continue;
    for (const specifier of staticImports(file)) {
      const next = resolveModule(file, specifier);
      if (next) queue.push(next);
    }
  }
  return [...seen].map(file => file.startsWith(root) ? file.slice(root.length + 1).replaceAll("\\", "/") : file);
}

describe("live-ai code splitting", () => {
  it("keeps the encoder, commander and onnxruntime out of the Play page's static imports", () => {
    const graph = staticGraph(["gameplay/Game.tsx"]);
    expect(graph).toContain("live-ai/play.ts");
    expect(graph).toContain("live-ai/session.ts");
    for (const lazy of ["live-ai/runtime.ts", "live-ai/commander.ts", "live-ai/observation.ts", "live-ai/network.ts",
      "live-ai/browser.ts", "live-ai/registry-check.ts", "arena-v2/candidate-menu.ts", "onnxruntime-web"])
      expect(graph).not.toContain(lazy);
  });

  it("finds the lazy modules behind the dynamic imports", () => {
    expect(readFileSync(resolve(root, "live-ai/session.ts"), "utf8")).toMatch(/import\("\.\/runtime"\)/);
    expect(readFileSync(resolve(root, "live-ai/play.ts"), "utf8")).toMatch(/import\("\.\/browser"\)/);
    expect(staticGraph(["live-ai/runtime.ts"])).toContain("live-ai/observation.ts");
  });
});
