import { budgetFor, catalog, draft, sizes, type Size } from "../gameplay/catalog";
import { archetypes, type Archetype } from "../gameplay/battlefield-generator";
import { active, battleLimitSeconds, clamp, dimensions, distance, holdSeconds, stepSeconds, type Frame, type Point, type Side } from "../gameplay/field";
import { stableMovement, type BattleMode, type UnitV5 } from "../gameplay/rules-v5";
import { OnlineMatch, verifyOnline } from "../multiplayer/match";
import type { Command } from "../multiplayer/protocol";
import { agentProtocol, blocked, createGeneral, policyIds, type General, type PolicyId } from "./general";

export const learningVersion = "field-v5-learning-v1";
const sides = ["blue", "red"] as const;
export const rosterNames = ["Vanguard", "Bulwark", "Outriders"] as const;
const kinds = Object.keys(catalog);
const slotCount = 15;
const stride = 6;
export const actionCount = 1 + slotCount * stride;
export const observationSize = 10 + slotCount * 2 * 12;
const opposite = (side: Side): Side => side === "blue" ? "red" : "blue";

export type ResearchScenario = {
  seed: number; size: Size; map: "crossroads" | "orchard" | Archetype;
  mode: BattleMode; cadence: number; side: Side;
  roster: typeof rosterNames[number]; opponentRoster: typeof rosterNames[number]; opponent: PolicyId;
};

export class ResearchMatch {
  readonly match: OnlineMatch;
  readonly points: Point[];
  readonly bounds: ReturnType<typeof dimensions>;
  readonly agents: Partial<Record<Side, General>>;
  readonly maxTicks: number;
  readonly objectiveGoal: number;
  readonly metrics = { decisions: 0, masked: 0,
    accepted: { blue: 0, red: 0 }, rejected: { blue: 0, red: 0 }, policyMs: { blue: 0, red: 0 } };
  private readonly commandsByType: Record<string, number> = {};

  constructor(readonly scenario: ResearchScenario, general?: PolicyId | General) {
    const { seed, size, map, mode, cadence, side, roster, opponentRoster, opponent } = scenario;
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0x7fffffff || !sizes.includes(size) ||
        !["crossroads", "orchard", ...archetypes].includes(map) ||
        !["classic", "multiple", "elimination"].includes(mode) || !sides.includes(side) ||
        !Number.isInteger(cadence) || cadence < 5 || cadence > 30 ||
        !rosterNames.includes(roster) || !rosterNames.includes(opponentRoster) ||
        !policyIds.includes(opponent) || (typeof general === "string" && !policyIds.includes(general)))
      throw Error("Unsupported research scenario");
    const own = draft(roster, size), enemy = draft(opponentRoster, size);
    this.match = new OnlineMatch({ size, budget: budgetFor(size), difficulty: "Officer", movement: stableMovement,
      map: map === "orchard" ? "orchard" : "crossroads", mode,
      ...(map === "crossroads" || map === "orchard" ? {} : { generated: { seed, archetype: map } }),
      blue: side === "blue" ? own : enemy, red: side === "red" ? own : enemy });
    this.bounds = dimensions(size);
    this.maxTicks = battleLimitSeconds(size) / stepSeconds;
    this.objectiveGoal = holdSeconds(size) * (mode === "multiple" ? 2 : 1) / stepSeconds;
    this.points = (mode === "multiple" ? [.28, .5, .72] : [.5])
      .map(fraction => ({ x: this.bounds.width / 2, y: this.bounds.height * fraction }));
    this.agents = { [opposite(side)]: createGeneral(opponent, seed * 2 + 1) };
    if (general) this.agents[side] = typeof general === "string" ? createGeneral(general, seed * 2) : general;
  }

  protected get frame() { return this.match.field.frame; }
  protected units(side: Side) { return (this.frame.units as UnitV5[]).filter(unit => unit.side === side); }
  private controlDiff() {
    return (this.frame.control[this.scenario.side] - this.frame.control[opposite(this.scenario.side)]) / this.objectiveGoal;
  }

  protected options() { return this.legacyOptions(this.scenario.side, this.frame); }

  protected legacyOptions(side: Side, frame: Frame) {
    const choices = Array<Command | null>(actionCount).fill(null);
    if (frame.result) return choices;
    const units = frame.units as UnitV5[];
    const enemies = units.filter(unit => unit.side !== side && active(unit));
    const { width, height } = this.bounds;
    const direction = side === "blue" ? 1 : -1;
    for (const [slot, unit] of units.filter(unit => unit.side === side).entries()) {
      if (!active(unit) || blocked(unit, frame.tick)) continue;
      const base = 1 + slot * stride;
      const ids = [unit.id];
      const point = (x: number, y: number) => ({ x: clamp(x, 2, width - 2), y: clamp(y, 2, height - 2) });
      for (let lane = 0; lane < 3; lane++) {
        const center = this.points.length === 3 ? this.points[lane] : this.points[0];
        const goal = point(center.x - direction * 2, center.y + (this.points.length === 1 ? (lane - 1) * 7 : 0));
        if (distance(unit, goal) > 2 && (!unit.orders[0] || distance(unit.orders[0].point, goal) > 2))
          choices[base + lane] = { type: "order", ids, point: goal };
      }
      const near = enemies.reduce<UnitV5 | undefined>((best, enemy) =>
        !best || distance(unit, enemy) < distance(unit, best) ? enemy : best, undefined);
      if (near && near.id !== unit.orders[0]?.target)
        choices[base + 3] = { type: "order", ids, point: point(near.x, near.y), target: near.id };
      if (!unit.orders[0] || distance(unit.orders[0].point, unit) < 8)
        choices[base + 4] = { type: "order", ids, point: point(unit.x - direction * 12, unit.y) };
      if (unit.orders.length) choices[base + 5] = { type: "hold", ids };
    }
    return choices;
  }

  observe() {
    const side = this.scenario.side;
    const enemy = opposite(side);
    const { width, height } = this.bounds;
    const owners = this.frame.objectives ?? [this.frame.objective];
    const observation = [this.frame.tick / this.maxTicks, this.frame.control[side] / this.objectiveGoal,
      this.frame.control[enemy] / this.objectiveGoal, this.scenario.size / slotCount,
      Number(this.scenario.mode === "multiple"), Number(this.scenario.mode === "elimination"),
      ...Array.from({ length: 3 }, (_, i) => owners[i] === side ? 1 : owners[i] === enemy ? -1 : 0),
      this.scenario.cadence / 30];
    for (const seat of [side, enemy]) {
      const units = this.units(seat);
      for (let i = 0; i < slotCount; i++) {
        const unit = units[i];
        observation.push(...(unit ? [
          1, (kinds.indexOf(unit.kind) + 1) / kinds.length, side === "blue" ? unit.x / width : 1 - unit.x / width,
          unit.y / height, unit.alive / catalog[unit.kind].people, unit.morale / 120, unit.energy / 100,
          unit.ammo / Math.max(1, catalog[unit.kind].ammo), Number(unit.routing), Number(unit.orders.length > 0),
          unit.formation === "square" ? 1 : unit.formation === "column" ? -1 : 0,
          Number(Boolean(blocked(unit, this.frame.tick))),
        ] : Array<number>(12).fill(0)));
      }
    }
    return { protocol: learningVersion, observation, mask: this.options().map((command, index) => index === 0 || command !== null) };
  }

  advance(actionId: unknown = 0) {
    if (this.frame.result) throw Error("Reset before taking another action");
    const priorControl = this.controlDiff();
    const { side, cadence, size } = this.scenario;
    const enemy = opposite(side);
    let selected: Command | null = null;
    if (!this.agents[side]) {
      const options = this.options();
      if (typeof actionId !== "number" || !Number.isInteger(actionId) ||
          (actionId !== 0 && !options[actionId])) this.metrics.masked++;
      else selected = options[actionId];
    }
    const seatOrder = [side, enemy];
    const commands = seatOrder.map(seat => {
      const general = this.agents[seat];
      if (!general) return selected;
      const input = { protocol: agentProtocol, side: seat, size, ...this.bounds,
        points: structuredClone(this.points), frame: structuredClone(this.frame) } as const;
      const start = performance.now();
      const command = general.decide(input);
      const elapsed = performance.now() - start;
      if (elapsed > 2000) throw Error("Trusted general exceeded decision watchdog");
      this.metrics.policyMs[seat] += elapsed;
      return command;
    });
    for (const [index, seat] of seatOrder.entries()) {
      const command = commands[index];
      if (!command) continue;
      if (this.match.submit(seat, command)) {
        this.metrics.accepted[seat]++;
        const key = seat + ":" + command.type;
        this.commandsByType[key] = (this.commandsByType[key] ?? 0) + 1;
      } else this.metrics.rejected[seat]++;
    }
    this.metrics.decisions++;
    for (let i = 0; i < cadence && !this.frame.result; i++) {
      this.match.step();
      if (this.frame.tick >= this.maxTicks && !this.frame.result) throw Error("Authoritative time limit failed");
    }
    const result = this.currentResult();
    const terminal = result?.winner ? (result.winner === side ? 1 : -1) : 0;
    const objective = .15 * (this.controlDiff() - priorControl);
    return { terminated: !!result, reward: terminal + objective, terminal, objective };
  }

  private currentResult() { return this.frame.result; }

  summary(verify = false) {
    const recording = this.match.recording();
    if (verify) verifyOnline(recording);
    const sideStats = (side: Side) => {
      const units = this.units(side);
      return { activeFormations: units.filter(active).length,
        casualties: units.reduce((sum, unit) => sum + unit.killed + unit.wounded, 0),
        meanMorale: units.reduce((sum, unit) => sum + unit.morale, 0) / units.length };
    };
    return { scenario: this.scenario, ...this.metrics, commandsByType: this.commandsByType,
      tick: this.frame.tick, control: this.frame.control, result: this.frame.result,
      blue: sideStats("blue"), red: sideStats("red"),
      eventsByType: this.match.field.events.reduce<Record<string, number>>((counts, event) => {
        counts[event.type] = (counts[event.type] ?? 0) + 1;
        return counts;
      }, {}), digest: recording.digest };
  }
}
