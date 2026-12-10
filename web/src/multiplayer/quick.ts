import { randomBytes } from "node:crypto";
import { sizes, type Size } from "../gameplay/catalog";
import { RoomError, type Rooms } from "./rooms";
import type { Side } from "../gameplay/field";
import type { QuickStatus } from "./protocol";

/**
 * [M-B4] Quick match (`ECHELON_MULTIPLAYER_MATCHMAKING=1`, docs/multiplayer/MATCHMAKING.md §5).
 * Players without a friend's code queue for a size and are paired first-come, first-served into an
 * ordinary room through `Rooms.create`/`join`, so every room rule still applies. Nothing about battles changes.
 */
export type QuickOptions = { maxWaiting?: number; staleMs?: number; pickupMs?: number };
export type { QuickStatus };

type Ticket = { size: Size; created: number; seen: number; client?: string;
  seat?: { code: string; token: string; side: Side }; matchedAt?: number };

export class QuickMatch {
  private readonly tickets = new Map<string, Ticket>();
  private readonly settings: Required<QuickOptions>;
  private full = false;
  readonly totals = { queued: 0, matched: 0, dropped: 0 };

  constructor(private readonly rooms: Rooms, private readonly now = Date.now, options: QuickOptions = {}) {
    this.settings = { maxWaiting: 64, staleMs: 10_000, pickupMs: 60_000, ...options };
  }

  /** `client` (only when clients can be told apart) limits each client to one waiting ticket. */
  enqueue(size: unknown = 4, client?: string) {
    if (!sizes.includes(size as Size)) throw new RoomError(400, "Invalid army size");
    this.sweep();
    if (client !== undefined) for (const [ticket, entry] of this.tickets)
      if (entry.client === client && !entry.seat) { entry.seen = this.now(); return { ticket }; }
    if (this.waiting().length >= this.settings.maxWaiting) throw new RoomError(503, "The quick-match queue is full; try again shortly");
    const ticket = randomBytes(32).toString("base64url");
    this.tickets.set(ticket, { size: size as Size, created: this.now(), seen: this.now(), ...(client !== undefined ? { client } : {}) });
    this.totals.queued++;
    this.pair();
    return { ticket };
  }

  poll(ticket: string): QuickStatus {
    this.sweep();
    const entry = this.tickets.get(ticket);
    if (!entry) throw new RoomError(404, "This quick-match ticket has expired");
    entry.seen = this.now();
    if (!entry.seat) this.pair();
    if (entry.seat) return { status: "matched", ...entry.seat };
    return { status: "waiting", size: entry.size, waitingMs: this.now() - entry.created, ...(this.full ? { full: true as const } : {}) };
  }

  leave(ticket: string) {
    this.tickets.delete(ticket);
  }

  stats() {
    return { waiting: this.waiting().length, ...this.totals };
  }

  private waiting() {
    return [...this.tickets.entries()].filter(([, entry]) => !entry.seat);
  }

  /** Drops waiting tickets that stopped polling (a closed tab is never paired) and uncollected matches. */
  private sweep() {
    const now = this.now();
    for (const [ticket, entry] of this.tickets) {
      if (!entry.seat && now - entry.seen >= this.settings.staleMs) { this.tickets.delete(ticket); this.totals.dropped++; }
      else if (entry.seat && now - entry.matchedAt! >= this.settings.pickupMs) this.tickets.delete(ticket);
    }
  }

  /** Pairs the two oldest live tickets of each size; the older ticket hosts (blue). */
  private pair() {
    this.full = false;
    for (const size of sizes) {
      const queue = this.waiting().filter(([, entry]) => entry.size === size).sort((a, b) => a[1].created - b[1].created);
      while (queue.length >= 2) {
        const [[, host], [, guest]] = queue;
        let blue: { code: string; token: string };
        // Listed in the public battle list when the server has one (quick-match battles are public).
        try { blue = this.rooms.create(undefined, { listed: true }); }
        catch (error) {
          if (error instanceof RoomError && error.status === 503) { this.full = true; return; }
          throw error;
        }
        if (size !== 4) this.rooms.act(blue.code, blue.token, { type: "settings", size, map: "crossroads" });
        const red = this.rooms.join(blue.code);
        const now = this.now();
        host.seat = { ...blue, side: "blue" }; host.matchedAt = now;
        guest.seat = { ...red, side: "red" }; guest.matchedAt = now;
        this.totals.matched += 2;
        queue.splice(0, 2);
      }
    }
  }
}
