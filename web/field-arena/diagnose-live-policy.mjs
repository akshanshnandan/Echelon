// Diagnostic (Workstream C, M-C2): what does the registered live policy actually do outside its training
// distribution (Bulwark roster, 8 and 15 regiments)? Plays a small fixed set of games through the same
// evaluate.playGame path and records, per decision, the chosen candidate's slot, candidate kind and the
// commanded unit's kind, plus how many legal candidates each slot offered and the logit scale per slot group.
// Seeds are from the already-opened Workstream C pool (90001-90002); this is analysis, not a reported result,
// and nothing here selects or tunes a model. Usage (from web/):
//   node field-arena/diagnose-live-policy.mjs --out ../docs/workstreams/c-ai-diagnosis-mc2.json
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";

const args = process.argv.slice(2);
const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const out = option("--out");
const web = resolve(import.meta.dirname, "..");
const root = resolve(web, "..");
const kinds = ["objective", "engage", "support", "hold", "withdraw", "formation", "assault", "flank"];

const server = await createServer({ root: web, configFile: false, logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const evaluate = await server.ssrLoadModule("/src/live-ai/evaluate.ts");
  const { PolicyCommander } = await server.ssrLoadModule("/src/live-ai/commander.ts");
  const { observeCandidates } = await server.ssrLoadModule("/src/live-ai/observation.ts");
  const { createOnnxNetwork } = await server.ssrLoadModule("/src/live-ai/network.ts");
  const { findPolicy } = await server.ssrLoadModule("/src/live-ai/registry.ts");
  const entry = findPolicy("field-candidates-shaped-100k");
  const model = await readFile(resolve(root, entry.onnx.path));
  if (createHash("sha256").update(model).digest("hex") !== entry.onnx.sha256) throw Error("Model hash does not match the registry");
  const ortDist = resolve(web, "node_modules/onnxruntime-web/dist") + "/";
  const inner = await createOnnxNetwork(new Uint8Array(model), { wasmPaths: pathToFileURL(ortDist).href });
  let lastLogits = null;
  const network = { logits: async observation => (lastLogits = await inner.logits(observation)) };

  // Record every decision without changing it.
  let log = [];
  const decide = PolicyCommander.prototype.decide;
  PolicyCommander.prototype.decide = async function (frame) {
    const decision = await decide.call(this, frame);
    const { mask } = observeCandidates(frame, this.context);
    const own = frame.units.filter(unit => unit.side === this.context.side);
    const legalBySlot = Array.from({ length: 15 }, (_, slot) => mask.slice(1 + slot * 8, 9 + slot * 8).filter(Boolean).length);
    const groupMax = (from, to) => { let best = -Infinity; for (let i = from; i < to; i++) best = Math.max(best, lastLogits[i]); return best; };
    log.push({ index: decision.index, slot: decision.index ? Math.floor((decision.index - 1) / 8) : null,
      kind: decision.index ? kinds[(decision.index - 1) % 8] : "pass",
      unit: decision.index ? own[Math.floor((decision.index - 1) / 8)]?.kind : null, legalBySlot,
      logit: { pass: lastLogits[0], slots0to3: groupMax(1, 33), slots4plus: groupMax(33, 121) } });
    return decision;
  };

  const configs = [
    { name: "4 Vanguard (trained roster)", size: 4, roster: "Vanguard" },
    { name: "4 Bulwark", size: 4, roster: "Bulwark" },
    { name: "8 Vanguard", size: 8, roster: "Vanguard" },
    { name: "15 Vanguard", size: 15, roster: "Vanguard" },
  ];
  const terrains = [{ seed: 90001, map: "crossroads" }, { seed: 90001, map: "plains" }];
  const report = [];
  for (const config of configs) {
    const games = [];
    const decisions = [];
    for (const { seed, map } of terrains) for (const side of ["blue", "red"]) {
      log = [];
      const spec = { kind: "scripted", seed, size: config.size, map, side, doctrine: "balanced", roster: config.roster, opponentRoster: config.roster };
      const result = await evaluate.playGame(spec, network);
      games.push({ seed, map, side, won: result.won, winner: result.winner, reason: result.reason, ticks: result.ticks,
        decisions: result.decisions, commands: result.commands });
      decisions.push(...log);
    }
    const count = pick => decisions.reduce((table, decision) => { const key = String(pick(decision)); table[key] = (table[key] ?? 0) + 1; return table; }, {});
    const commanded = decisions.filter(decision => decision.slot !== null);
    const withHighLegal = decisions.filter(decision => decision.legalBySlot.slice(4).some(Boolean));
    const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    report.push({ ...config, games, decisions: decisions.length, passes: decisions.length - commanded.length,
      bySlot: count(decision => decision.slot ?? "pass"), byCandidate: count(decision => decision.kind),
      byUnitAndCandidate: count(decision => decision.slot === null ? "pass" : `${decision.unit}:${decision.kind}`),
      legalPerDecision: { slots0to3: mean(decisions.map(d => d.legalBySlot.slice(0, 4).reduce((a, b) => a + b, 0))),
        slots4plus: mean(decisions.map(d => d.legalBySlot.slice(4).reduce((a, b) => a + b, 0))) },
      decisionsWithLegalSlot4plus: withHighLegal.length,
      chosenSlot4plusWhenLegal: withHighLegal.filter(decision => decision.slot !== null && decision.slot >= 4).length,
      meanMaxLogit: { pass: mean(decisions.map(d => d.logit.pass)), slots0to3: mean(decisions.map(d => d.logit.slots0to3)),
        slots4plus: mean(decisions.map(d => d.logit.slots4plus)) } });
    console.error(`${config.name}: ${games.filter(game => game.won).length}/${games.length} won`);
  }
  const text = JSON.stringify({ policy: entry.id, onnxSha256: entry.onnx.sha256, command: "cd web; node field-arena/diagnose-live-policy.mjs --out ../docs/workstreams/c-ai-diagnosis-mc2.json",
    note: "Diagnostic only (opened seeds 90001; scripted opponent, balanced doctrine, both seats). Not a reported win rate.", report }, null, 2);
  if (out) await writeFile(resolve(process.cwd(), out), text + "\n"); else console.log(text);
  await inner.dispose?.();
} finally {
  await server.close();
}
