// [M-B4] Browser side of quick match and the public battle list (docs/multiplayer/MATCHMAKING.md §5–6).
// Plain logic with an injectable fetch and clock so it is testable; Matchmaking.tsx renders it.
import type { Size } from "../gameplay/catalog";
import { maps } from "../gameplay/terrain";
import type { Credentials, ListedRoom, QuickStatus } from "./protocol";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const base = "/api/multiplayer/";

/**
 * Releases a response whose body we do not need. An unread body keeps the request open in the browser
 * (the page never goes network-idle), so every early return must cancel it.
 */
const release = (response: Response) => { void response.body?.cancel().catch(() => {}); };

/** Matchmaking is enabled when the queue answers a ticketless poll with 403 (404 when the server lacks it). */
export async function quickAvailable(fetcher: Fetch = fetch) {
  try {
    const response = await fetcher(base + "quick", { cache: "no-store" });
    release(response);
    return response.status === 403;
  }
  catch { return false; }
}

/** The public battle list, or null when the server has none (404) or cannot be reached. */
export async function listedRooms(fetcher: Fetch = fetch): Promise<ListedRoom[] | null> {
  try {
    const response = await fetcher(base + "rooms", { cache: "no-store" });
    if (!response.ok) { release(response); return null; }
    const body = await response.json() as { rooms?: ListedRoom[] };
    return Array.isArray(body.rooms) ? body.rooms : null;
  } catch { return null; }
}

export type QuickEvents = {
  /** Still queued: how long, and whether every room on the server is in use. */
  waiting: (status: Extract<QuickStatus, { status: "waiting" }>) => void;
  matched: (seat: Credentials) => void;
  failed: (message: string) => void;
};

/**
 * One trip through the queue: POST for a ticket, poll it every `intervalMs` (the server drops tickets that
 * stop polling for 10 s), hand over the seat when matched. `cancel` leaves the queue.
 */
export class QuickSearch {
  private ticket?: string;
  private timer?: ReturnType<typeof setTimeout>;
  private done = false;

  constructor(private readonly size: Size, private readonly events: QuickEvents,
    private readonly fetcher: Fetch = fetch, private readonly intervalMs = 1000) {}

  async start() {
    try {
      const response = await this.fetcher(base + "quick", { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ size: this.size }) });
      const body = await response.json();
      if (this.done) return;
      if (!response.ok) return this.fail(body.error ?? "Quick match is unavailable right now.");
      this.ticket = body.ticket;
      this.events.waiting({ status: "waiting", size: this.size, waitingMs: 0 });
      this.schedule();
    } catch { if (!this.done) this.fail("Could not reach the server. Try again."); }
  }

  /** Leaves the queue (the server also forgets the ticket 10 s after the last poll). */
  cancel() {
    if (this.done) return;
    this.done = true;
    clearTimeout(this.timer);
    if (this.ticket) void this.fetcher(base + "quick", { method: "DELETE", keepalive: true,
      headers: { Authorization: "Bearer " + this.ticket } }).catch(() => {});
  }

  private schedule() { this.timer = setTimeout(() => void this.poll(), this.intervalMs); }

  private fail(message: string) { this.done = true; this.events.failed(message); }

  private async poll() {
    if (this.done) return;
    try {
      const response = await this.fetcher(base + "quick", { cache: "no-store", headers: { Authorization: "Bearer " + this.ticket } });
      if (this.done) return release(response);
      if (response.status === 404) { release(response); return this.fail("Your place in the queue expired. Look again to rejoin it."); }
      const body = await response.json() as QuickStatus & { error?: string };
      if (this.done) return;
      if (!response.ok) return this.fail(body.error ?? "Quick match stopped. Try again.");
      if (body.status === "matched") { this.done = true; this.events.matched({ code: body.code, token: body.token }); return; }
      this.events.waiting(body);
    } catch { /* A dropped poll is retried; a long outage ends in the 404 above. */ }
    if (!this.done) this.schedule();
  }
}

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The status line under the Quick match button. */
export function quickLabel(status: Extract<QuickStatus, { status: "waiting" }>) {
  return status.full ? `All rooms are busy. Still looking… ${clock(status.waitingMs)}`
    : `Looking for an opponent… ${clock(status.waitingMs)}`;
}

/** One battle-list row, e.g. "8 regiments · Orchard Vale · 3 min in · 1 of 4 watching". */
export function roomLabel(room: ListedRoom) {
  const age = room.startedAgoS < 60 ? "just started" : `${Math.floor(room.startedAgoS / 60)} min in`;
  const seats = room.spectators >= room.maxSpectators ? "no spectator places left" : `${room.spectators} of ${room.maxSpectators} watching`;
  return `${room.size} regiments · ${maps[room.map]} · ${age} · ${seats}`;
}
