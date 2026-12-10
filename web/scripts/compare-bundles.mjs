// Compares two Vite production builds (Workstream C bundle-impact report).
// Usage: node scripts/compare-bundles.mjs <baseline dist> <current dist> [--out report.json]
//          [--baseline-label text] [--current-label text]
// Reports added/removed/changed assets with raw and gzip bytes, and the initial JavaScript each HTML entry
// loads (its entry <script> plus every <link rel="modulepreload">), so lazy chunks are separated from eager ones.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const [baseDir, currentDir] = process.argv.slice(2, 4).filter(arg => !arg.startsWith("--")).map(dir => resolve(dir));
const outIndex = process.argv.indexOf("--out");
const out = outIndex > 0 ? process.argv[outIndex + 1] : undefined;
if (!baseDir || !currentDir) throw Error("usage: compare-bundles.mjs <baseline dist> <current dist> [--out file]");

const files = dir => readdirSync(dir, { recursive: true }).map(String).filter(path => statSync(join(dir, path)).isFile())
  .map(path => path.replaceAll("\\", "/"));
// Strip Vite content hashes so the same module compares across builds: name-HASH.ext -> name.ext
const logical = path => path.replace(/-[A-Za-z0-9_-]{8}(\.[a-z0-9]+)$/, "$1");
const measure = (dir, path) => { const bytes = readFileSync(join(dir, path)); return { path, raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }; };

function index(dir) {
  const map = new Map();
  for (const path of files(dir)) {
    const key = logical(path);
    const entry = measure(dir, path);
    const prior = map.get(key);
    map.set(key, prior ? { path: `${prior.path}+${path}`, raw: prior.raw + entry.raw, gzip: prior.gzip + entry.gzip } : entry);
  }
  return map;
}

function initial(dir) {
  const result = {};
  // Every HTML entry, including nested ones such as experimental/battlefield/index.html (the AI Arena).
  for (const html of files(dir).filter(path => path.endsWith(".html"))) {
    const text = readFileSync(join(dir, html), "utf8");
    const refs = [...text.matchAll(/<(?:script[^>]+src|link[^>]+rel="modulepreload"[^>]+href)="\/?([^"]+\.js)"/g)].map(match => match[1]);
    const unique = [...new Set(refs)];
    const sizes = unique.map(path => measure(dir, path));
    result[html] = { chunks: unique.map(logical), raw: sizes.reduce((a, b) => a + b.raw, 0), gzip: sizes.reduce((a, b) => a + b.gzip, 0) };
  }
  return result;
}

const base = index(baseDir), current = index(currentDir);
const added = [...current].filter(([key]) => !base.has(key)).map(([key, value]) => ({ asset: key, ...value }));
const removed = [...base].filter(([key]) => !current.has(key)).map(([key, value]) => ({ asset: key, ...value }));
const changed = [...current].filter(([key, value]) => base.has(key) && base.get(key).raw !== value.raw)
  .map(([key, value]) => ({ asset: key, rawDelta: value.raw - base.get(key).raw, gzipDelta: value.gzip - base.get(key).gzip, raw: value.raw }))
  .sort((a, b) => Math.abs(b.rawDelta) - Math.abs(a.rawDelta));
const total = map => [...map.values()].reduce((sum, value) => ({ raw: sum.raw + value.raw, gzip: sum.gzip + value.gzip }), { raw: 0, gzip: 0 });
const baseInitial = initial(baseDir), currentInitial = initial(currentDir);
const initialDelta = Object.fromEntries(Object.keys(currentInitial).map(html => [html, {
  baseline: baseInitial[html] && { raw: baseInitial[html].raw, gzip: baseInitial[html].gzip, chunks: baseInitial[html].chunks },
  current: { raw: currentInitial[html].raw, gzip: currentInitial[html].gzip, chunks: currentInitial[html].chunks },
  rawDelta: currentInitial[html].raw - (baseInitial[html]?.raw ?? 0), gzipDelta: currentInitial[html].gzip - (baseInitial[html]?.gzip ?? 0),
}]));
const label = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : fallback; };
const report = { schemaVersion: 1, baseline: label("--baseline-label", relative(process.cwd(), baseDir)),
  current: label("--current-label", relative(process.cwd(), currentDir)),
  totals: { baseline: total(base), current: total(current) }, added, removed, changed, initialJavaScript: initialDelta };
if (out) writeFileSync(out, JSON.stringify(report, null, 1) + "\n");
console.log(JSON.stringify({ totals: report.totals, added, removed, changed: changed.slice(0, 12),
  initialJavaScript: Object.fromEntries(Object.entries(initialDelta).filter(([, value]) => value.rawDelta !== 0)) }, null, 1));
