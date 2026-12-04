import { Field, stepSeconds, version, type Action, type Setup } from "./field";
import { advance, sample, snapshot, type Recording } from "./recording";
import { FieldV2 } from "./field-v2";
import { version2 } from "./rules-v2";
import { version3 } from "./rules-v3";
import { FieldV3 } from "./field-v3";
import { FieldV4 } from "./field-v4";
import { version4 } from "./rules-v4";
import { FieldV5 } from "./field-v5";
import { version5 } from "./rules-v5";

export class Session {
  field: Field;
  frames;
  remainder = 0;

  constructor(setup: Setup, private ruleset: Recording["version"] = version) {
    this.field = ruleset === version5 ? new FieldV5(setup) : ruleset === version4 ? new FieldV4(setup) : ruleset === version3 ? new FieldV3(setup)
      : ruleset === version2 ? new FieldV2(setup) : new Field(setup);
    this.frames = [snapshot(this.field.frame)];
  }

  issue(action: Action) {
    const accepted = this.field.dispatch(action);
    if (accepted) this.frames[this.field.frame.tick] = snapshot(this.field.frame);
    return accepted;
  }

  update(seconds: number, speed: number) {
    this.remainder += Math.min(seconds, 0.1) * speed;
    while (this.remainder >= stepSeconds && this.field.frame.phase === "battle") {
      this.remainder -= stepSeconds;
      advance(this.field);
      this.frames.push(snapshot(this.field.frame));
    }
  }

  get tick() {
    const { tick, phase } = this.field.frame;
    return phase === "battle" ? Math.max(0, tick - 1 + this.remainder / stepSeconds) : tick;
  }

  get view() { return sample(this.frames, this.tick); }

  get recording(): Recording {
    return { version: this.ruleset, setup: this.field.setup, frames: this.frames, events: this.field.events, actions: this.field.actions };
  }
}
