import { stepSeconds } from "../gameplay/field";

/**
 * [B] Wall-clock pacing for online battles. The battle itself is deterministic per tick: a command
 * is recorded with the tick it arrived at, so the pacing policy decides only *when* ticks run, never
 * what they compute. Recordings, digests and replays are identical under every policy.
 *
 * - `legacy` (default, the eb2b527 behaviour): at most 3 ticks per pump; any remaining debt is
 *   dropped and the next tick is scheduled one step from now, so a late pump slows the battle.
 * - `catchup` (opt-in, `ECHELON_MULTIPLAYER_CLOCK=catchup`): a late pump repays its debt over the
 *   next pumps, up to `maxTicksPerPump` per room per pump, as long as the debt stays under
 *   `maxDebtMs`. Debt beyond that (a host stall or suspend) is dropped so the battle degrades to
 *   slower-than-real-time instead of fast-forwarding through seconds of play at once.
 *   `Rooms.pump` also caps the *catch-up* work per pump (`pumpBudgetMs`) and rotates which room
 *   goes first, so one slow pump cannot starve the same rooms every time. The first `guaranteed`
 *   due ticks of a room (as many as `legacy` runs per pump) never wait for the budget, so a
 *   CPU-starved host cannot hold `catchup` battles back below the default clock's pace.
 */
export const tickMs = stepSeconds * 1000;
export type ClockPolicy = "legacy" | "catchup";
export type ClockOptions = { policy: ClockPolicy; maxTicksPerPump: number; maxDebtMs: number };

export const clockDefaults: Record<ClockPolicy, ClockOptions> = {
  legacy: { policy: "legacy", maxTicksPerPump: 3, maxDebtMs: 0 },
  catchup: { policy: "catchup", maxTicksPerPump: 4, maxDebtMs: 2000 },
};

export class TickClock {
  /** Wall time at which the next tick is due. */
  next: number;
  /** Wall time given up (not repaid) because the room fell too far behind. */
  droppedMs = 0;
  constructor(start: number, readonly options: ClockOptions = clockDefaults.legacy) { this.next = start + tickMs; }

  /** How many ticks this room may run in the current pump (0 when none is due). */
  due(now: number) {
    if (this.next > now) return 0;
    return Math.min(this.options.maxTicksPerPump, Math.floor((now - this.next) / tickMs) + 1);
  }

  /**
   * How many due ticks run this pump whatever the budget: as many as `legacy` would run (at most 3).
   * So the budget, which is wall time and runs out early on a CPU-starved host, can never hold a room
   * back to less progress than the default clock gives. Only the 4th tick, which repays debt, waits for it.
   */
  guaranteed(now: number) {
    return Math.min(this.due(now), clockDefaults.legacy.maxTicksPerPump);
  }

  /** Lateness of the tick about to run, then moves the schedule one tick on. */
  advance(now: number) {
    const lag = Math.max(0, now - this.next);
    this.next += tickMs;
    return lag;
  }

  /** After the pump: drops debt the policy will not repay. */
  settle(now: number) {
    if (this.options.policy === "legacy") {
      if (this.next <= now) { this.droppedMs += now + tickMs - this.next; this.next = now + tickMs; }
      return;
    }
    const floor = now - this.options.maxDebtMs;
    if (this.next < floor) { this.droppedMs += floor - this.next; this.next = floor; }
  }

  /** Holds the battle (nobody connected, or a paused room): the next tick is one step after `now`. */
  hold(now: number) { this.next = now + tickMs; }
}

/** Fixed-bucket histogram of tick lateness, cheap enough to update on every tick. */
export class LagHistogram {
  private readonly buckets: number[];
  count = 0;
  max = 0;
  constructor(private readonly bucketMs = 5, private readonly limitMs = 5000) {
    this.buckets = new Array(Math.ceil(limitMs / bucketMs) + 1).fill(0);
  }
  add(lag: number) {
    this.count++;
    if (lag > this.max) this.max = lag;
    this.buckets[Math.min(this.buckets.length - 1, Math.floor(lag / this.bucketMs))]++;
  }
  /** Upper edge of the bucket holding the q-quantile (ms), never above the observed maximum; 0 when empty. */
  quantile(q: number) {
    if (!this.count) return 0;
    const rank = Math.ceil(q * this.count);
    let seen = 0;
    for (let index = 0; index < this.buckets.length; index++) {
      seen += this.buckets[index];
      if (seen >= rank) return Math.min(this.limitMs, Math.ceil(this.max), (index + 1) * this.bucketMs);
    }
    return Math.min(this.limitMs, Math.ceil(this.max));
  }
}
