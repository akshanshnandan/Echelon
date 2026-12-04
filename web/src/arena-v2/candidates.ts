import { artillery, catalog, mounted } from "../gameplay/catalog";
import { active, clamp, distance, type Frame, type Point, type Side } from "../gameplay/field";
import { infantryFormation } from "../gameplay/rules-v4";
import type { UnitV5 } from "../gameplay/rules-v5";
import { groundAt, patches, type Patch } from "../gameplay/terrain";
import type { Command } from "../multiplayer/protocol";
import { blocked, type General } from "./general";
import { observationSize, ResearchMatch, type ResearchScenario } from "./learning";

export const candidateVersion = "field-v5-candidates-v1";
export const candidateKinds = ["objective", "engage", "support", "hold", "withdraw", "formation", "assault", "flank"] as const;
const stride = candidateKinds.length;
export const candidateCount = 1 + 15 * stride;
export const candidateObservationSize = observationSize + 30 * 7;
type Candidate = { command: Command; score: number };
type View = { frame: Frame; side: Side; width: number; height: number; points: readonly Point[] };

function menu({ frame, side, width, height, points }: View, ground: readonly Patch[]) {
  const result = Array<Candidate | null>(candidateCount).fill(null);
  if (frame.result) return result;
  const units = frame.units as UnitV5[];
  const own = units.filter(unit => unit.side === side);
  const enemies = units.filter(unit => unit.side !== side && active(unit));
  const direction = side === "blue" ? 1 : -1;
  const clampPoint = (x: number, y: number) => ({ x: clamp(x, 2, width - 2), y: clamp(y, 2, height - 2) });
  for (const [slot, unit] of own.entries()) {
    if (!active(unit) || blocked(unit, frame.tick)) continue;
    const base = 1 + slot * stride;
    const ids = [unit.id];
    const add = (id: number, command: Command, score: number) => { result[base + id] = { command, score }; };
    const objective = points.reduce((best, point) => distance(unit, point) < distance(unit, best) ? point : best);
    const objectiveGap = distance(unit, objective);
    const ranged = unit.ammo > 0;
    const gun = artillery(unit.kind);
    const horse = mounted(unit.kind);
    const order = unit.orders[0];
    const traveling = !!order && distance(unit, order.point) > 3;
    const mobility = unit.formation !== "square" && !unit.pendingFormation;
    const near = enemies.reduce<UnitV5 | undefined>((best, enemy) =>
      !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, undefined);
    const gap = near ? distance(unit, near) : Infinity;
    const range = ranged ? catalog[unit.kind].range : 3;
    const lane = (slot % 5 - 2) * 2.8;
    const anchor = clampPoint(objective.x - direction * (gun ? 16 : 2), objective.y + lane);
    const move = (id: number, goal: Point, score: number) => {
      if (distance(unit, goal) > 3 && (!order || distance(order.point, goal) > 4))
        add(id, { type: "order", ids, point: goal }, score);
    };
    if (mobility && !traveling) {
      move(0, anchor, 25 + (gun ? -2 : 0) - objectiveGap * .06);
      const ally = own.filter(other => other.id !== unit.id && active(other) && distance(other, objective) < objectiveGap - 4)
        .reduce<UnitV5 | undefined>((best, other) => !best || distance(unit, other) < distance(unit, best) ? other : best, undefined);
      if (ally) {
        const support = clampPoint(ally.x - direction * (gun ? 12 : 4), ally.y + (lane < 0 ? -5 : 5));
        if (distance(support, anchor) > 4) move(2, support, 16);
      }
      if (horse && objectiveGap > 9) move(7, clampPoint(objective.x + direction * 4,
        objective.y + (unit.y <= objective.y ? -13 : 13)), 20);
    }
    if (near && mobility && order?.target !== near.id && gap < Math.max(18, range + 5) &&
        (!traveling || gap < Math.max(10, range + 2)) && (!gun || (ranged && gap >= 9))) {
      if (ranged) {
        const dx = unit.x - near.x, dy = unit.y - near.y;
        if (gap > range * .86)
          move(1, clampPoint(near.x + dx / gap * range * .75, near.y + dy / gap * range * .75), 31);
      } else {
        add(1, { type: "order", ids, point: clampPoint(near.x, near.y), target: near.id }, 35);
      }
    }
    if (traveling && (objectiveGap < 9 || (ranged && gap < range * .9)))
      add(3, { type: "hold", ids }, ranged && gap < range * .9 ? 36 : 8);
    if (mobility && near && gap < 13 && (unit.morale < 55 || gun || unit.energy < 25)) {
      const retreat = clampPoint(unit.x - direction * 10, unit.y);
      if (distance(unit, retreat) > 3) add(4, { type: "withdraw", ids, point: retreat }, gun && gap < 8 ? 53 : 13);
    }
    if (infantryFormation(unit) && !unit.pendingFormation) {
      if (unit.formation !== "square" && enemies.some(enemy => mounted(enemy.kind) && distance(unit, enemy) < 9))
        add(5, { type: "formation", ids, formation: "square" }, 61);
      else if (unit.formation !== "line" && (unit.formation === "square" || gap < 16))
        add(5, { type: "formation", ids, formation: "line" }, 49);
      else if (unit.formation === "line" && gap > 24 && objectiveGap > 24 && traveling)
        add(5, { type: "formation", ids, formation: "column" }, 18);
    }
    if (horse && frame.tick >= unit.chargeReady && unit.energy >= 35 &&
        !["woods", "marsh"].includes(groundAt(ground, unit))) {
      const target = enemies.filter(enemy => enemy.kind !== "pike" && enemy.formation !== "square" && distance(unit, enemy) < 18)
        .reduce<UnitV5 | undefined>((best, enemy) => !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, undefined);
      if (target) add(6, { type: "charge", ids, target: target.id }, 58 - distance(unit, target) * .3);
    } else if (near && mobility && infantryFormation(unit) && frame.tick >= unit.bayonetReady &&
        unit.energy >= 45 && gap < 12 && !mounted(near.kind) && near.kind !== "pike" && near.formation !== "square") {
      add(6, { type: "bayonet", ids, target: near.id }, 52 - gap * .2);
    }
  }
  return result;
}

function heuristicIndex(candidates: readonly (Candidate | null)[]) {
  let best = 0;
  for (let i = 1; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (candidate && candidate.score > (candidates[best]?.score ?? 0)) best = i;
  }
  return best;
}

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
