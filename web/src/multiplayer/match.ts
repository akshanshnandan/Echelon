import { createHash } from "node:crypto";
import { FieldV5 } from "../gameplay/field-v5";
import { FieldV6 } from "../gameplay/field-v6";
import { battleLimitSeconds, dimensions, stepSeconds, type Setup, type Side } from "../gameplay/field";
import { stableMovement } from "../gameplay/rules-v5";
import { onlineRulesets, type Command, type MatchRecording, type OnlineRuleset } from "./protocol";
import { orderFeedback, type BattleCommand, type OrderFeedback } from "../gameplay/order-feedback";

const feedbackTypes: BattleCommand["type"][] = ["order", "advance", "defend", "withdraw", "hold", "skirmish",
  "entrench", "rally", "cancel", "formation", "charge", "bayonet"];

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown): value is number => Number.isSafeInteger(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** The same actor boundary is used by network seats and offline replay verification. */
export class OnlineMatch {
  readonly field: FieldV5;
  private readonly commands: MatchRecording["commands"] = [];

  /** `ruleset` v6 is the experimental field-command-v6 (opt-in); v5 stays the default. */
  constructor(setup: Setup, readonly ruleset: OnlineRuleset = "v5") {
    if (setup.movement !== stableMovement || ![4, 8, 15].includes(setup.size)) throw Error("Unsupported online rules");
    if (!Object.hasOwn(onlineRulesets, ruleset)) throw Error("Unsupported online rules");
    this.field = ruleset === "v6" ? new FieldV6(setup) : new FieldV5(setup);
    this.field.dispatch({ type: "begin" });
  }

  submit(side: Side, input: unknown) {
    const action = this.decode(side, input);
    if (!action || this.commands.length >= 4000 || !this.field.dispatch(action, side)) return false;
    this.commands.push({ tick: this.field.frame.tick, side, action });
    return true;
  }

  private decode(side: Side, input: unknown): Command | null {
    if (!object(input) || (side !== "blue" && side !== "red")) return null;
    const { type, ids } = input;
    const field = this.field;
    if (!Array.isArray(ids) || !ids.length || ids.length > field.setup.size ||
        new Set(ids).size !== ids.length || ids.some(id => !integer(id) || field.unit(id)?.side !== side)) return null;
    if (type === "rally" || type === "cancel" || type === "hold" || type === "skirmish" || type === "entrench")
      return { type, ids: [...ids] };
    if (type === "formation") {
      const { formation } = input;
      return formation === "line" || formation === "column" || formation === "square" ? { type, ids: [...ids], formation } : null;
    }
    const { target } = input;
    if (target !== undefined && (!integer(target) || field.unit(target)?.side !== (side === "blue" ? "red" : "blue"))) return null;
    if (type === "charge" || type === "bayonet") return integer(target) ? { type, ids: [...ids], target } : null;
    if (type !== "order" && type !== "advance" && type !== "defend" && type !== "withdraw") return null;
    const { point, facing, queue } = input;
    const { width, height } = dimensions(field.setup.size);
    if (!object(point) || !finite(point.x) || !finite(point.y) || point.x < 2 || point.x > width - 2 || point.y < 2 || point.y > height - 2)
      return null;
    const base = { ids: [...ids], point: { x: point.x, y: point.y } };
    if (type !== "order") return { ...base, type };
    if ((facing !== undefined && (!finite(facing) || Math.abs(facing) > Math.PI * 2)) ||
        (queue !== undefined && typeof queue !== "boolean")) return null;
    return { ...base, type, ...(integer(target) ? { target } : {}), ...(finite(facing) ? { facing } : {}),
      ...(typeof queue === "boolean" ? { queue } : {}) };
  }

  step() { this.field.step(); }

  /**
   * Explains a command for this seat without changing the battle: which regiments obey and why the
   * others do not. Read-only, so recordings and digests are unaffected.
   */
  explain(side: Side, input: unknown): OrderFeedback | null {
    if (!object(input) || !feedbackTypes.includes(input.type as BattleCommand["type"]) || !Array.isArray(input.ids) ||
        input.ids.length > this.field.setup.size || input.ids.some(id => !integer(id))) return null;
    return orderFeedback(input as BattleCommand, { frame: this.field.frame, side, size: this.field.setup.size, ground: this.field.ground });
  }

  get commandCount() { return this.commands.length; }

  /** [B, M-B3] The accepted commands so far, by tick, for the delayed spectator replay (read-only). */
  get commandLog(): readonly MatchRecording["commands"][number][] { return this.commands; }

  recording(): MatchRecording {
    if (!this.field.frame.result) throw Error("Match is still running");
    const body = { version: onlineRulesets[this.ruleset], setup: this.field.setup, commands: this.commands,
      final: this.field.frame };
    const digest = createHash("sha256").update(JSON.stringify({ ...body, events: this.field.events })).digest("hex");
    return structuredClone({ ...body, digest });
  }
}

export function verifyOnline(recording: MatchRecording) {
  const ruleset = (Object.keys(onlineRulesets) as OnlineRuleset[]).find(key => onlineRulesets[key] === recording.version);
  if (!ruleset || !Array.isArray(recording.commands) || recording.commands.length > 4000)
    throw Error("Unsupported online recording");
  const match = new OnlineMatch(recording.setup, ruleset);
  let index = 0;
  const max = battleLimitSeconds(recording.setup.size) / stepSeconds;
  while (match.field.frame.phase === "battle" && match.field.frame.tick < max) {
    while (recording.commands[index]?.tick === match.field.frame.tick) {
      const { side, action } = recording.commands[index++];
      if (!match.submit(side, action)) throw Error("Recorded command rejected");
    }
    match.step();
  }
  const actual = match.recording();
  if (index !== recording.commands.length || actual.digest !== recording.digest ||
      JSON.stringify(actual.final) !== JSON.stringify(recording.final)) throw Error("Online replay mismatch");
  return actual;
}
