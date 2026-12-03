// Exploratory development matchups. No reserved research seeds or trained models.
import { createServer } from "vite";
import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";

const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
try {
  const [{ FieldV3 }, { FieldV5 }, { commandV3 }, { commandV5 }, { advance }, catalog, factions] = await Promise.all([
    "field-v3", "field-v5", "commander-v3", "commander-v5", "recording", "catalog", "factions",
  ].map(name => server.ssrLoadModule(`/src/gameplay/${name}.ts`)));
  const { draft, budgetFor } = catalog;
  const { automaticSpecial } = factions;
  const sizes = [4, 8, 15, 25], seeds = [17, 29], doctrines = ["aggressive", "balanced", "defensive"];
  const mapCases = [{ name: "crossroads", setup: { map: "crossroads" } },
    { name: "generated-forest", setup: { map: "crossroads", generated: { seed: 87, archetype: "forest" } } }];
  const factionPairs = [["france", "britain"], ["prussia", "france"]];
  const rows = [];
  function run(size, seed, mapCase, mirror, doctrine, version) {
    const first = draft("Vanguard", size), second = draft("Bulwark", size);
    const blue = mirror ? second : first, red = mirror ? first : second;
    const pair = factionPairs[seeds.indexOf(seed)];
    const blueFaction = mirror ? pair[1] : pair[0], redFaction = mirror ? pair[0] : pair[1];
    const setup = { size, budget: budgetFor(size), blue, red, difficulty: "Officer", map: "crossroads",
      ...(version === "v5" ? { ...mapCase.setup, mode: "classic", doctrine: mirror ? doctrine : "balanced",
        blueFaction, redFaction, blueSpecial: automaticSpecial(blue, blueFaction, budgetFor(size)),
        redSpecial: automaticSpecial(red, redFaction, budgetFor(size)) } : {}) };
    const field = version === "v5" ? new FieldV5(setup) : new FieldV3(setup);
    field.dispatch({ type: "begin" });
    const begin = performance.now();
    while (field.frame.phase === "battle") {
      if (version === "v5") commandV5(field, "blue", mirror ? "balanced" : doctrine);
      else commandV3(field, "blue");
      advance(field);
    }
    const elapsedMs = performance.now() - begin;
    const variantSide = mirror ? "red" : "blue";
    return { version, size, seed, map: mapCase.name, mirror, doctrine, factions: version === "v5" ? [blueFaction, redFaction] : null,
      winner: field.frame.result?.winner ?? null, reason: field.frame.result?.reason,
      score: field.frame.result?.winner === null ? .5 : field.frame.result?.winner === variantSide ? 1 : 0,
      ticks: field.frame.tick, elapsedMs: +elapsedMs.toFixed(2), msPerTick: +(elapsedMs / field.frame.tick).toFixed(5) };
  }
  for (const size of sizes) for (const seed of seeds) for (const mapCase of mapCases) for (const mirror of [false, true]) {
    if (size !== 25 && mapCase.name === "crossroads") rows.push(run(size, seed, mapCase, mirror, "baseline", "v3"));
    for (const doctrine of doctrines) rows.push(run(size, seed, mapCase, mirror, doctrine, "v5"));
  }
  const groups = Object.fromEntries(sizes.flatMap(size => ["baseline", ...doctrines].map(doctrine => {
    const subset = rows.filter(row => row.size === size && row.doctrine === doctrine);
    return [`${size}:${doctrine}`, { battles: subset.length,
      meanMsPerTick: subset.length ? +(subset.reduce((sum, row) => sum + row.msPerTick, 0) / subset.length).toFixed(5) : null,
      score: subset.length ? +(subset.reduce((sum, row) => sum + row.score, 0) / subset.length).toFixed(3) : null,
      timeLimits: subset.filter(row => row.reason === "Time limit").length }];
  })));
  const result = { schemaVersion: 1, method: "development mirrored roster and faction pairs; 25v25 simulation only",
    sizes, seeds, doctrines, maps: mapCases.map(item => item.name), groups, rows };
  await writeFile("../docs/field-v5-benchmark.json", JSON.stringify(result, null, 2) + "\n");
  process.stdout.write(JSON.stringify(groups, null, 2) + "\n");
} finally { await server.close(); }
