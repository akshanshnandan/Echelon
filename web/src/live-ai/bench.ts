/**
 * In-browser benchmark of the live policy path (used by web/scripts/benchmark-live-policy.mjs, not by the
 * app). It loads the policy through the production loader (Vite asset URL, SHA-256 check, onnxruntime-web
 * wasm) and plays complete headless battles against Play's scripted general on the page's main thread.
 */
import { commandV5 } from "../gameplay/commander-v5";
import type { Side } from "../gameplay/field";
import type { TacticalDoctrine } from "../gameplay/rules-v4";
import { PolicyBattle } from "./battle";
import { loadBrowserPolicy } from "./browser";
import { PolicyCommander, percentile } from "./commander";
import { beginField, playSetup, type Roster } from "./headless";
import { candidateContext } from "./observation";
import { findPolicy } from "./registry";

export type BrowserBattle = { side: Side; doctrine: TacticalDoctrine; roster: Roster; size: 4 | 8 | 15 };

export async function benchmarkLivePolicy(policyId: string, battles: BrowserBattle[]) {
  const entry = findPolicy(policyId);
  if (!entry) throw Error(`Unknown policy ${policyId}`);
  const loadStart = performance.now();
  const network = await loadBrowserPolicy(entry);
  const loadMs = performance.now() - loadStart;
  const rows = [];
  const latencies: number[] = [];
  for (const spec of battles) {
    const enemy: Side = spec.side === "blue" ? "red" : "blue";
    const setup = playSetup({ size: spec.size, map: "crossroads", blue: spec.roster, red: spec.roster, doctrine: spec.doctrine });
    const field = beginField(setup);
    const commander = new PolicyCommander(network, candidateContext(setup, spec.side));
    const battle = new PolicyBattle(field, spec.side, commander);
    const started = performance.now();
    while (field.frame.phase === "battle") {
      if (battle.decisionDue) await battle.decide();
      commandV5(field, enemy);
      battle.step();
    }
    latencies.push(...commander.stats.latenciesMs);
    rows.push({ ...spec, winner: field.frame.result?.winner ?? null, ticks: field.frame.tick, wallMs: performance.now() - started,
      decisions: commander.stats.decisions, commands: commander.stats.commands, illegalSelections: commander.stats.illegalSelections,
      rejected: commander.stats.rejected, fallback: battle.fallbackReason });
  }
  await network.dispose?.();
  return { policy: entry.id, loadMs, decisions: latencies.length,
    latencyMs: { p50: percentile(latencies, .5), p95: percentile(latencies, .95), max: Math.max(...latencies) },
    userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency, rows };
}
