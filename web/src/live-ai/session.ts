import type { Action, Setup } from "../gameplay/field";
import type { FieldV5 } from "../gameplay/field-v5";
import { snapshot } from "../gameplay/recording";
import { version5 } from "../gameplay/rules-v5";
import { Session } from "../gameplay/session";
import { stepSeconds } from "../gameplay/field";
import { PolicyBattle } from "./battle";
import type { PolicyNetwork } from "./network";
import { policyRecordingVersion, type PolicyRecording } from "./recording";
import type { PolicyEntry } from "./registry";

export type PolicyStatus = "loading" | "ready" | "fallback";

/**
 * Single-player session whose red side is a learned general. It is a drop-in `Session` for Battle.tsx:
 * stepping pauses briefly at decision ticks until the asynchronous ONNX decision resolves. If the model
 * fails to load, errors, or times out, red falls back to the scripted coordinated commander.
 */
export class PolicySession extends Session {
  readonly battle: PolicyBattle;
  status: PolicyStatus = "loading";
  private pending: Promise<void> | null = null;
  private readonly ready: Promise<void>;

  constructor(setup: Setup, readonly entry: PolicyEntry, loadNetwork: () => Promise<PolicyNetwork>,
    readonly loadTimeoutMs = 20_000) {
    super(setup, version5);
    this.battle = new PolicyBattle(this.field as FieldV5, "red");
    // The commander and observation encoder are a separate chunk, fetched only for learned opponents.
    this.ready = Promise.all([loadNetwork(), import("./runtime")]).then(([network, runtime]) => {
      this.battle.commander = runtime.createPolicyCommander(network, setup, "red");
      if (!this.battle.fallen) this.status = "ready";
    }, () => { this.status = "fallback"; });
  }

  override issue(action: Action) {
    const accepted = this.battle.dispatch(action, "blue");
    if (accepted) this.frames[this.field.frame.tick] = snapshot(this.field.frame);
    return accepted;
  }

  override update(seconds: number, speed: number) {
    this.remainder += Math.min(seconds, 0.1) * speed;
    while (this.remainder >= stepSeconds && this.field.frame.phase === "battle") {
      if (this.battle.decisionDue) {
        this.pending ??= this.decide();
        // Hold at most one tick of time while the decision is in flight.
        this.remainder = Math.min(this.remainder, stepSeconds);
        return;
      }
      this.remainder -= stepSeconds;
      this.battle.step();
      this.frames.push(snapshot(this.field.frame));
    }
  }

  private async decide() {
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([this.ready, new Promise<void>(resolve => { timer = setTimeout(resolve, this.loadTimeoutMs); })]);
      clearTimeout(timer);
      await this.battle.decide();
      if (this.battle.fallen) this.status = "fallback";
      this.frames[this.field.frame.tick] = snapshot(this.field.frame);
    } finally {
      this.pending = null;
    }
  }

  /** Model-free verifiable replay (`field-v5-policy-v1`). */
  get policyRecording(): PolicyRecording {
    return { version: policyRecordingVersion,
      policy: { id: this.entry.id, encoding: this.entry.encoding, side: "red", modelSha256: this.entry.onnx.sha256 },
      setup: this.field.setup, commands: this.battle.commands, fallbackFromTick: this.battle.fallbackFromTick,
      frames: this.frames, events: this.field.events };
  }

  get stats() { return this.battle.commander?.stats ?? null; }
}
