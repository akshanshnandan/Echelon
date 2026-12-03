// Local, bounded development comparison. Never uses research final-test scenarios.
import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { resolve, dirname } from "node:path";

const output = process.argv[2] ?? "../docs/field-v4-benchmark.json";
const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
try {
  const [{ FieldV3 }, { FieldV4 }, { commandV3 }, { commandV4 }, { advance }, catalog] = await Promise.all([
    "field-v3", "field-v4", "commander-v3", "commander-v4", "recording", "catalog",
  ].map(name => server.ssrLoadModule(`/src/gameplay/${name}.ts`)));
  const { draft, budgetFor } = catalog;
  const seeds = [17, 29, 43];
  const maps = ["crossroads", "orchard"];
  const sizes = [4, 8, 15];
  const doctrines = ["aggressive", "balanced", "defensive"];
  const presets = ["Vanguard", "Bulwark", "Outriders"];
  const rows = [];
  function run(size, map, seed, mirror, version, variant) {
    const first = draft(presets[seed % 3], size), second = draft(presets[(seed + 1) % 3], size);
    const blue = mirror ? second : first, red = mirror ? first : second;
    const variantSide = mirror ? "red" : "blue";
    const setup = { size, budget: budgetFor(size), blue, red, map, difficulty: "Officer",
      ...(version === "v4" ? { doctrine: variantSide === "red" ? variant : "balanced" } : {}) };
    const field = version === "v4" ? new FieldV4(setup) : new FieldV3(setup);
    field.dispatch({ type: "begin" });
    const started = performance.now();
    while (field.frame.phase === "battle") {
      if (version === "v4") commandV4(field, "blue", variantSide === "blue" ? variant : "balanced");
      else commandV3(field, "blue");
      advance(field);
    }
    const elapsedMs = performance.now() - started;
    const winner = field.frame.result?.winner ?? null;
    return { size, map, seed, mirror, version, variant, variantSide, winner,
      score: winner === null ? 0.5 : winner === variantSide ? 1 : 0,
      reason: field.frame.result?.reason, ticks: field.frame.tick,
      elapsedMs: Math.round(elapsedMs * 100) / 100,
      routes: field.frame.units.filter(unit => unit.routed > 0).length,
      casualties: field.frame.units.reduce((sum, unit) => sum + unit.killed + unit.wounded, 0) };
  }
  for (const size of sizes) for (const map of maps) for (const seed of seeds) for (const mirror of [false, true]) {
    rows.push(run(size, map, seed, mirror, "v3", "baseline"));
    for (const doctrine of doctrines) rows.push(run(size, map, seed, mirror, "v4", doctrine));
  }
  const groups = Object.fromEntries(sizes.flatMap(size => ["v3", ...doctrines].map(group => {
    const subset = rows.filter(row => row.size === size && (group === "v3" ? row.version === "v3" : row.version === "v4" && row.variant === group));
    return [`${size}:${group}`, { battles: subset.length,
      score: subset.reduce((sum, row) => sum + row.score, 0) / subset.length,
      meanMsPerTick: subset.reduce((sum, row) => sum + row.elapsedMs / row.ticks, 0) / subset.length,
      meanTicks: subset.reduce((sum, row) => sum + row.ticks, 0) / subset.length,
      objectiveWins: subset.filter(row => row.reason?.includes("secured")).length }];
  })));
  const result = { schemaVersion: 1, method: "deterministic scripted mirror; preset index from development scenario seed",
    seeds, maps, sizes, doctrines, groups, rows };
  await mkdir(dirname(resolve(output)), { recursive: true });
  await writeFile(output, JSON.stringify(result, null, 2) + "\n");
  process.stdout.write(JSON.stringify(groups, null, 2) + "\n");
} finally {
  await server.close();
}
