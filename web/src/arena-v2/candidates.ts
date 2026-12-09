import { mounted } from "../gameplay/catalog";
import { distance, type Side } from "../gameplay/field";
import { groundAt, patches, type Patch } from "../gameplay/terrain";
import { candidateCount, candidateKinds, candidateVersion, heuristicIndex, menu, type CandidateView } from "./candidate-menu";
import type { General } from "./general";
import { observationSize, ResearchMatch, type ResearchScenario } from "./learning";

// The menu lives in candidate-menu.ts (browser-safe) and is re-exported here unchanged.
export { candidateCount, candidateKinds, candidateVersion };
const stride = candidateKinds.length;
export const candidateObservationSize = observationSize + 30 * 7;
type View = CandidateView;

export class CandidateMatch extends ResearchMatch {
  private readonly ground: Patch[];
  private cached?: { tick: number; choices: ReturnType<typeof menu> };
  private readonly choiceCounts: Record<string, number> = {};
  private replacements = 0;
  private lastAction = 0;
  readonly rewardTotals = { terminal: 0, objective: 0, strength: 0 };

  constructor(scenario: ResearchScenario, readonly shaping = false, reference?: "uniform" | "heuristic" | "legacy") {
    super(scenario);
    const { map, generated } = this.match.field.setup;
    this.ground = patches(scenario.size, map ?? "crossroads", generated);
    if (reference) {
      const side = scenario.side === "blue" ? "red" : "blue";
      let state = scenario.seed ^ 0x77eb133d;
      const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
      const general: General = {
        decide: (view) => {
          if (reference === "legacy") {
            const entries = this.legacyChoices(side, view);
            return entries[Math.floor(random() * entries.length)];
          }
          const entries = menu(view, this.ground);
          if (reference === "heuristic") return entries[heuristicIndex(entries)]?.command ?? null;
          const legal = [null, ...entries.flatMap(entry => entry ? [entry.command] : [])];
          return legal[Math.floor(random() * legal.length)];
        },
      };
      this.agents[side] = general;
    }
  }

  // Reuse the original candidate generator for the archived uniform masked comparator.
  private legacyChoices(side: Side, view: View) {
    return [null, ...this.legacyOptions(side, view.frame).filter(command => command !== null)];
  }

  private choices() {
    if (this.cached?.tick !== this.frame.tick) {
      this.cached = { tick: this.frame.tick, choices: menu({ frame: this.frame, side: this.scenario.side,
        points: this.points, ...this.bounds }, this.ground) };
    }
    return this.cached.choices;
  }

  protected override options() { return this.choices().map(entry => entry?.command ?? null); }

  override observe() {
    const { observation, mask } = super.observe();
    const side = this.scenario.side;
    const { width, height } = this.bounds;
    const direction = side === "blue" ? 1 : -1;
    for (const seat of [side, side === "blue" ? "red" : "blue"] as const) {
      const units = this.units(seat);
      for (let i = 0; i < 15; i++) {
        const unit = units[i];
        if (!unit) { observation.push(0, 0, 0, 0, 0, 0, 0); continue; }
        const order = seat === side ? unit.orders[0] : undefined;
        const terrain = groundAt(this.ground, unit);
        observation.push(Math.cos(unit.facing) * direction, Math.sin(unit.facing),
          terrain === "woods" ? 1 : terrain === "marsh" ? -1 : 0,
          order ? (order.point.x - unit.x) * direction / width : 0, order ? (order.point.y - unit.y) / height : 0,
          Number(mounted(unit.kind) && unit.chargeReady <= this.frame.tick && unit.energy >= 35),
          Number(unit.ready <= this.frame.tick));
      }
    }
    // The V1 vector exposes internal order and ability flags for both seats. Retain those only for allies.
    for (let i = 15; i < 30; i++) {
      observation[10 + i * 12 + 9] = 0;
      observation[10 + i * 12 + 11] = 0;
      observation[observationSize + i * 7 + 5] = 0;
      observation[observationSize + i * 7 + 6] = 0;
    }
    return { protocol: candidateVersion, observation, mask, heuristic: heuristicIndex(this.choices()) };
  }

  override advance(action: unknown = 0) {
    const side = this.scenario.side;
    const candidate = typeof action === "number" ? this.choices()[action] : null;
    const before = this.metrics.accepted[side];
    const unit = candidate && this.match.field.unit(candidate.command.ids[0]);
    const replaced = !!unit?.orders[0] && distance(unit, unit.orders[0].point) > 3 &&
      candidate?.command.type !== "formation";
    const material = () => this.frame.units.reduce((sum, member) =>
      sum + (member.side === side ? 1 : -1) * member.alive, 0) / (this.scenario.size * 120);
    const previous = this.shaping ? material() : 0;
    const transition = super.advance(action);
    if (candidate && this.metrics.accepted[side] > before) {
      const key = candidateKinds[((action as number) - 1) % stride];
      this.choiceCounts[key] = (this.choiceCounts[key] ?? 0) + 1;
      if (replaced) this.replacements++;
    }
    if (action === 0) this.choiceCounts.pass = (this.choiceCounts.pass ?? 0) + 1;
    this.lastAction = typeof action === "number" ? action : -1;
    const strength = this.shaping ? .35 * (material() - previous) : 0;
    this.rewardTotals.strength += strength;
    this.rewardTotals.terminal += transition.terminal;
    this.rewardTotals.objective += transition.objective;
    return { ...transition, reward: transition.reward + strength, strength };
  }

  override summary(verify = false) {
    return { ...super.summary(verify), candidateChoices: this.choiceCounts, replacements: this.replacements,
      rewardComponents: this.rewardTotals, lastAction: this.lastAction };
  }
}
