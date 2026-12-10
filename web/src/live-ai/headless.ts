import { budgetFor, draft, type Size } from "../gameplay/catalog";
import { dimensions, type Action, type Setup, type Side } from "../gameplay/field";
import { FieldV5 } from "../gameplay/field-v5";
import { coordinatedCommander, stableMovement, type BattleMode } from "../gameplay/rules-v5";
import type { TacticalDoctrine } from "../gameplay/rules-v4";
import type { GeneratedBattlefield } from "../gameplay/battlefield-generator";
import { agentProtocol, type General } from "../arena-v2/general";
import type { Command } from "../multiplayer/protocol";
import { policyCadence, PolicyBattle } from "./battle";

export type Roster = "Vanguard" | "Bulwark" | "Outriders";

/** Setup used by single-player Play for V5 battles (coordinated scripted commander, stable movement). */
export function playSetup(options: { size: Size; map: "crossroads" | "orchard"; blue: Roster; red: Roster;
  mode?: BattleMode; doctrine?: TacticalDoctrine; generated?: GeneratedBattlefield; difficulty?: Setup["difficulty"] }): Setup {
  return { size: options.size, budget: budgetFor(options.size), blue: draft(options.blue, options.size),
    red: draft(options.red, options.size), difficulty: options.difficulty ?? "Officer", map: options.map,
    mode: options.mode ?? "classic", doctrine: options.doctrine ?? "balanced", commander: coordinatedCommander,
    movement: stableMovement, ...(options.generated ? { generated: options.generated } : {}) };
}

/** Setup identical to the Phase 38C research match (OnlineMatch rules, no deploy, no scripted commander). */
export function researchSetup(options: { size: Size; map: "crossroads" | "orchard"; blue: Roster; red: Roster; mode?: BattleMode;
  generated?: GeneratedBattlefield }): Setup {
  return { size: options.size, budget: budgetFor(options.size), difficulty: "Officer", movement: stableMovement,
    map: options.map, mode: options.mode ?? "classic", ...(options.generated ? { generated: options.generated } : {}),
    blue: draft(options.blue, options.size), red: draft(options.red, options.size) };
}

export function beginField(setup: Setup) {
  const field = new FieldV5(setup);
  if (!field.dispatch({ type: "begin" })) throw Error("Battle did not begin");
  return field;
}

/** Wraps an Arena general so it commands one side at the policy cadence (research-match protocol). */
export function generalController(general: General, side: Side): Controller {
  return (battle, tick) => {
    if (tick % policyCadence !== 0) return null;
    const { field } = battle;
    const command: Command | null = general.decide({ protocol: agentProtocol, side, size: field.setup.size,
      ...dimensions(field.setup.size), points: pointsOf(field), frame: structuredClone(field.frame) });
    return command ? { side, action: command as unknown as Action } : null;
  };
}

/** Objective points as the Arena generals' observation reports them. */
export function pointsOf(field: FieldV5) {
  const { width, height } = dimensions(field.setup.size);
  return (field.setup.mode === "multiple" ? [.28, .5, .72] : [.5]).map(fraction => ({ x: width / 2, y: height * fraction }));
}

/**
 * A controller for the non-policy side. It sees the frame before the policy's command is applied and
 * returns a command to dispatch after it, matching ResearchMatch (both seats decide on the same frame,
 * the learning seat submits first). It may also act directly on the field (e.g. scripted commandV5).
 */
export type Controller = (battle: PolicyBattle, tickSinceStart: number) => { side: Side; action: Action } | null | void;

/** Plays a begun battle to completion and returns the result. */
export async function playOut(battle: PolicyBattle, control?: Controller) {
  const start = battle.field.frame.tick;
  const rejected = { control: 0 };
  while (battle.field.frame.phase === "battle") {
    const planned = control?.(battle, battle.field.frame.tick - start);
    if (battle.decisionDue) await battle.decide();
    if (planned && !battle.dispatch(planned.action, planned.side)) rejected.control++;
    battle.step();
  }
  return { result: battle.field.frame.result, rejected };
}
