import { mounted } from "../gameplay/catalog";
import type { Action, Side } from "../gameplay/field";
import type { FieldV5 } from "../gameplay/field-v5";
import { commandV5 } from "../gameplay/commander-v5";
import type { PolicyCommander } from "./commander";

export const policyCadence = 10;
export type LoggedCommand = { tick: number; side: Side; action: Action };
export type FallbackReason = "load-failed" | "decision-failed" | "decision-timeout";

/**
 * Tick driver for a FieldV5 battle in which one side is a learned commander. It reproduces the
 * single-player `advance()` (cavalry hoof event, then `field.step()`) but replaces the scripted red
 * commander with policy decisions every `policyCadence` ticks. If the policy cannot decide, the side
 * falls back to the scripted `commandV5` from that tick on; the fallback tick is recorded so replays
 * can be verified without the model.
 */
export class PolicyBattle {
  readonly commands: LoggedCommand[] = [];
  fallbackFromTick: number | null = null;
  fallbackReason: FallbackReason | null = null;
  private startTick: number | null = null;
  private decidedTick = -1;

  constructor(readonly field: FieldV5, readonly side: Side = "red", public commander: PolicyCommander | null = null,
    readonly timeoutMs = 2000) {}

  get fallen() { return this.fallbackFromTick !== null; }

  /** True when the policy owes a decision before the next step. */
  get decisionDue() {
    const { phase, tick } = this.field.frame;
    if (phase !== "battle" || this.fallen) return false;
    const start = this.startTick ?? tick;
    return (tick - start) % policyCadence === 0 && this.decidedTick !== tick;
  }

  fallBack(reason: FallbackReason) {
    if (this.fallen || this.field.frame.phase === "result") return;
    this.fallbackFromTick = this.field.frame.tick;
    this.fallbackReason = reason;
  }

  /** Dispatch a command for either side and log it with its side (Field.actions omits the side). */
  dispatch(action: Action, side: Side) {
    const accepted = this.field.dispatch(action, side);
    if (accepted) this.commands.push({ tick: this.field.frame.tick, side, action: structuredClone(action) });
    return accepted;
  }

  /** Runs the due decision. Never throws: failures switch the side to the scripted commander. */
  async decide() {
    if (!this.decisionDue) return;
    const tick = this.field.frame.tick;
    this.startTick ??= tick;
    if (!this.commander) { this.fallBack("load-failed"); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const decision = await Promise.race([this.commander.decide(this.field.frame),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error("timeout")), this.timeoutMs); })]);
      if (this.field.frame.tick !== tick || this.fallen) return;
      if (decision.command && !this.dispatch(decision.command as Action, this.side)) this.commander.noteRejected();
      this.decidedTick = tick;
    } catch (error) {
      this.fallBack(error instanceof Error && error.message === "timeout" ? "decision-timeout" : "decision-failed");
    } finally {
      clearTimeout(timer);
    }
  }

  /** One engine tick. Call only when `decisionDue` is false. */
  step() {
    const field = this.field;
    if (field.frame.phase !== "battle") return;
    if (this.decisionDue) throw Error("Policy decision is due before stepping");
    stepWithoutRedCommander(field, this.fallen ? this.side : null);
  }
}

/** `recording.advance` with a selectable scripted side (or none). Kept here so recording.ts is untouched. */
export function stepWithoutRedCommander(field: FieldV5, scripted: Side | null) {
  const cavalry = (field.frame.tick + 1) % 8 === 0 ? field.frame.units
    .filter(unit => mounted(unit.kind) && unit.alive && !unit.routing)
    .map(unit => ({ unit, x: unit.x, y: unit.y })) : [];
  if (scripted) commandV5(field, scripted);
  field.step();
  const moving = cavalry.find(({ unit, x, y }) => Math.hypot(unit.x - x, unit.y - y) > 0.1);
  if (moving) field.emit("hoof", moving.unit);
}
