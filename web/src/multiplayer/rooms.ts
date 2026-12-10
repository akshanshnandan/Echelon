import { randomBytes } from "node:crypto";
import { budgetFor, draft, sizes } from "../gameplay/catalog";
import type { Event, Frame, Side } from "../gameplay/field";
import { legalArmyV3 } from "../gameplay/rules-v3";
import { stableMovement, type UnitV5 } from "../gameplay/rules-v5";
import { OnlineMatch, verifyOnline } from "./match";
import type { AnyView, CommandAck, ListedRoom, MatchRecording, OnlineRuleset, RoomExtras, RoomSettings, RoomView, Seat, SpectatorView } from "./protocol";
import { describeFeedback, type BattleCommand } from "../gameplay/order-feedback";
import { clockDefaults, LagHistogram, TickClock, tickMs, type ClockPolicy } from "./clock";

const sides = ["blue", "red"] as const;
const disconnectMs = 10_000;
const roomTtl = 30 * 60_000;
const maxRooms = 32;
/** A spectator that has not looked for this long gives its place up. */
const spectatorIdleMs = 60_000;
/** After a rematch or new start, spectators keep the previous battle's result on screen this long. */
const resultHoldMs = 5_000;

/**
 * During a battle a seat sees where enemy regiments are and what they are visibly doing, but not
 * their queued orders, destinations, or the target of a charge they are still preparing (neither on
 * the unit nor in its `charge_prepare` event, nor in the `charge_failed` event of an approach that
 * was aborted or never launched). Launched `charge`/`bayonet` and hit events stay, since
 * the launch itself is visible. v3/v4 `chargeTarget`/`bayonetTarget` are deliberately left alone:
 * those rulesets set them only at launch, when the attack is already in plain sight.
 */
export function hideIntent(frame: Frame, viewer: Side, events: Event[] = []) {
  const enemy = new Set<number>();
  for (const unit of frame.units as UnitV5[]) if (unit.side !== viewer) {
    enemy.add(unit.id);
    unit.orders = [];
    if (unit.chargeApproachTarget !== undefined) unit.chargeApproachTarget = null;
    // v6: the countdown to an enemy regroup is internal state, not something visible on the field.
    if ((unit as { regroupClear?: number }).regroupClear !== undefined) (unit as { regroupClear?: number }).regroupClear = 0;
  }
  for (const event of events)
    if ((event.type === "charge_prepare" || event.type === "charge_failed") && event.unit !== undefined && enemy.has(event.unit))
      delete event.target;
  return frame;
}

/**
 * Server options. Every default reproduces the eb2b527 behaviour exactly; each feature is opt-in
 * (server.ts maps them from environment variables; see PROTOCOL.md §12).
 */
export type RoomOptions = {
  /** Wall-clock pacing (clock.ts). `legacy` unless `ECHELON_MULTIPLAYER_CLOCK=catchup`. */
  clock?: ClockPolicy;
  /** Spectator seats, disconnect pause and rematch votes (`ECHELON_MULTIPLAYER_SEAMLESS=1`). */
  seamless?: boolean;
  /** How far behind the live battle spectators watch (ms, at least one tick). */
  spectatorDelayMs?: number;
  maxSpectators?: number;
  /** Pause time each seat may use per battle while disconnected (ms). */
  graceMs?: number;
  /** Battles running at once, server-wide (8). Raised only by local soak tests. */
  maxMatches?: number;
  /** `catchup` only: stop starting new ticks once one pump has used this much time (ms). */
  pumpBudgetMs?: number;
  /** Monotonic clock for the pump budget (performance.now). */
  cpuNow?: () => number;
  /**
   * [M-B4] Abuse limits (`ECHELON_MULTIPLAYER_LIMITS=1`): close rooms no seat has polled for `abandonMs`,
   * and cap the open rooms one client may create (only for callers that pass a client key).
   */
  limits?: boolean;
  abandonMs?: number;
  roomsPerClient?: number;
  /**
   * [M-B4] Public list of battles to watch (`ECHELON_MULTIPLAYER_MATCHMAKING=1` with SEAMLESS). Quick-match
   * rooms are listed; a host may list or unlist any room with `{type: "listing"}`.
   */
  listing?: boolean;
};

/** [M-B4] One row of the public battle list (wire type in protocol.ts). */
export type { ListedRoom };

type Player = Omit<Seat, "connected"> & { token: string; seen: number; commandTimes: number[] };
/** A second copy of the battle that replays the live command log `delay` behind, for spectators. */
type Shadow = { serial: number; source: OnlineMatch; match: OnlineMatch; index: number; resultAt?: number;
  /** When the delayed copy itself reached the result, and its verified recording (built once). */
  shownAt?: number; replay?: MatchRecording;
  /** Armies and readiness as they were when that battle started (spectators see these until its result). */
  seats: Partial<Record<Side, Seat>>; settings: RoomSettings };
type Room = { code: string; settings: RoomSettings; seats: Record<Side, Player | undefined>; touched: number;
  serial: number; match?: OnlineMatch; replay?: MatchRecording; clock: TickClock; revision: number;
  spectators: Map<string, { seen: number }>; shadow?: Shadow;
  /**
   * [M-B4] The clients the room counts against for the rooms-per-client cap: its creator, or both players of a
   * quick-match room (only when limits are on and clients are known).
   */
  clients?: string[];
  /** [M-B4] Shown in the public battle list while its battle is in progress (listing only). */
  listed?: boolean;
  /** When the current battle started and when its live copy reached the result (for the battle list). */
  startedAt?: number; endedAt?: number;
  pause?: { side: Side; started: number }; pausedMs: Record<Side, number>; rematch: Record<Side, boolean> };
export class RoomError extends Error {
  constructor(readonly status: number, message: string, readonly detail: Record<string, unknown> = {}) { super(message); }
  /** Wire body: `{ error }` plus optional machine-readable fields (e.g. `reason`). */
  body() { return { ...this.detail, error: this.message }; }
}

export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly settings: Required<Omit<RoomOptions, "cpuNow">> & { cpuNow: () => number };
  private readonly lag = new LagHistogram();
  private readonly totals = { ticks: 0, deferred: 0, shadowTicks: 0, pauses: 0, rematches: 0, shadowFailures: 0, roomFailures: 0, reaped: 0 };
  private rotation = 0;
  private listCache?: { at: number; rooms: ListedRoom[] };
  /** `ruleset` applies to every battle this server starts (v5 unless the operator opts in to v6). */
  constructor(private readonly now = Date.now, readonly ruleset: OnlineRuleset = "v5", options: RoomOptions = {}) {
    this.settings = { clock: "legacy", seamless: false, spectatorDelayMs: 30_000, maxSpectators: 4, graceMs: 90_000,
      maxMatches: 8, pumpBudgetMs: 25, cpuNow: () => performance.now(), limits: false, abandonMs: 120_000, roomsPerClient: 2,
      listing: false, ...options };
    // The list only points at spectator seats, which exist only with SEAMLESS.
    this.settings.listing &&= this.settings.seamless;
    this.settings.spectatorDelayMs = Math.max(tickMs, this.settings.spectatorDelayMs);
  }

  /** [M-B3] Whether spectator credentials, disconnect pause and rematch votes are enabled. */
  get spectating() { return this.settings.seamless; }

  /** [M-B4] Whether the public battle list is enabled. */
  get listing() { return this.settings.listing; }

  private player(side: Side, size: RoomSettings["size"]): Player {
    return { token: randomBytes(32).toString("base64url"), ready: false, seen: this.now(),
      army: draft(side === "blue" ? "Vanguard" : "Bulwark", size), commandTimes: [] };
  }

  /**
   * `client` identifies the creator for the [M-B4] rooms-per-client cap; omit it when clients can't be told apart.
   * `guest` is the second client a quick-match room also counts against (both players are checked).
   * `listed` puts the room in the public battle list (quick match; ignored unless listing is enabled).
   */
  create(client?: string, { listed = false, guest }: { listed?: boolean; guest?: string } = {}) {
    const clients = [client, guest].filter((key): key is string => key !== undefined);
    for (const key of clients) this.checkClientCap(key);
    if (this.rooms.size >= maxRooms) throw new RoomError(503, "All rooms are in use");
    let code: string;
    do { code = randomBytes(6).toString("hex").toUpperCase(); } while (this.rooms.has(code));
    const host = this.player("blue", 4);
    this.rooms.set(code, { code, settings: { size: 4, map: "crossroads" },
      seats: { blue: host, red: undefined }, touched: this.now(), serial: 0, clock: this.clock(), revision: 0,
      spectators: new Map(), pausedMs: { blue: 0, red: 0 }, rematch: { blue: false, red: false },
      ...(this.settings.limits && clients.length ? { clients } : {}),
      ...(this.settings.listing && listed ? { listed: true } : {}) });
    return { code, token: host.token };
  }

  /**
   * [M-B4] 429 `rooms-per-client` when `client` already counts against `roomsPerClient` open rooms. No-op
   * without limits or without a client key. Quick match checks it before queueing and before pairing.
   */
  checkClientCap(client?: string) {
    if (!this.settings.limits || client === undefined) return;
    let open = 0;
    for (const room of this.rooms.values()) if (room.clients?.includes(client)) open++;
    if (open >= this.settings.roomsPerClient) throw new RoomError(429,
      `You already have ${open} open room${open === 1 ? "" : "s"}. Close one or join a friend's.`, { reason: "rooms-per-client" });
  }

  private clock() { return new TickClock(this.now(), clockDefaults[this.settings.clock]); }

  private room(code: string) {
    const room = this.rooms.get(code);
    if (!room) throw new RoomError(404, "Room code expired or does not exist");
    return room;
  }

  join(code: string) {
    const room = this.room(code);
    if (room.seats.red || room.match) throw new RoomError(409, "Both seats are reserved");
    const guest = this.player("red", room.settings.size);
    room.seats.red = guest;
    room.touched = this.now();
    room.revision++;
    return { code, token: guest.token };
  }

  /** [M-B3] A read-only spectator credential. 404 unless the server enables seamless rooms. */
  spectate(code: string) {
    if (!this.settings.seamless) throw new RoomError(404, "Unknown multiplayer endpoint");
    const room = this.room(code);
    const now = this.now();
    for (const [token, watcher] of room.spectators) if (now - watcher.seen >= spectatorIdleMs) room.spectators.delete(token);
    if (room.spectators.size >= this.settings.maxSpectators) throw new RoomError(409, "This room has no spectator places left");
    const token = randomBytes(32).toString("base64url");
    room.spectators.set(token, { seen: now });
    // Joining mid-battle: the delayed copy starts from tick 0 and catches up to `delay` behind live.
    // An existing copy of an earlier battle is kept until it has shown its result (advanceShadow).
    if (room.match && !room.shadow) room.shadow = this.shadow(room);
    room.revision++;
    return { code, token, role: "spectator" as const };
  }

  private actor(code: string, token: string) {
    const room = this.room(code);
    const side = sides.find(side => room.seats[side]?.token === token);
    if (!side) throw new RoomError(403, room.spectators.has(token) ? "Spectators cannot give orders" : "This browser does not hold a seat");
    const player = room.seats[side]!;
    player.seen = room.touched = this.now();
    return { room, player, side };
  }

  /**
   * For spectators, live-only facts follow the battle their delayed feed shows: a pause only for that
   * battle, and rematch votes only once the feed itself has reached the result (no spoiler).
   */
  private extras(room: Room, spectator = false): RoomExtras {
    const extras: RoomExtras = { spectators: room.spectators.size, spectatorDelayMs: this.settings.spectatorDelayMs };
    const current = !spectator || room.shadow?.serial === room.serial;
    const shown = !spectator || (current && !!room.shadow?.match.field.frame.result);
    if (room.pause && current) extras.pause = { side: room.pause.side,
      remainingMs: Math.max(0, this.settings.graceMs - room.pausedMs[room.pause.side] - (this.now() - room.pause.started)) };
    if (room.match?.field.frame.result && shown) extras.rematch = { ...room.rematch };
    if (room.listed) extras.listed = true;
    return extras;
  }

  view(code: string, token: string): RoomView {
    const { room, side } = this.actor(code, token);
    const match = room.match;
    const view: RoomView = structuredClone({ code, side, settings: room.settings, seats: this.seatsView(room),
      match: match ? { id: room.serial, frame: match.field.frame, events: recent(match) } : null });
    if (view.match?.frame.phase === "battle") hideIntent(view.match.frame, side, view.match.events);
    // Only non-default rules are announced, so the default v5 wire format is unchanged.
    if (this.ruleset !== "v5") view.ruleset = this.ruleset;
    if (this.settings.seamless) view.room = this.extras(room);
    return view;
  }

  private seatsView(room: Room) {
    return Object.fromEntries(sides.flatMap(key => {
      const player = room.seats[key];
      return player ? [[key, { army: player.army, ready: player.ready, connected: this.now() - player.seen < disconnectMs }]] : [];
    }));
  }

  /**
   * [M-B3] The spectator view: the delayed copy of the battle, with both sides' intent hidden while
   * it is still running, never the live frame. Before the first battle it shows the lobby, which both
   * seats can see anyway; after a battle it keeps the last (finished) delayed battle until the next starts.
   */
  watch(code: string, token: string): SpectatorView {
    const room = this.room(code);
    const watcher = room.spectators.get(token);
    if (!watcher) throw new RoomError(403, "This browser does not hold a seat");
    watcher.seen = this.now();
    const shadow = room.shadow;
    // Nominal delay plus any catch-up still to do. Never read from the live tick, which stops moving at
    // the result and would announce the end of the battle before the delayed feed shows it.
    const behind = !shadow || shadow.match.field.frame.result ? 0
      : Math.round(this.settings.spectatorDelayMs / tickMs) + Math.max(0, this.shadowTarget(shadow) - shadow.match.field.frame.tick);
    const trailing = shadow && !shadow.match.field.frame.result ? shadow : undefined;
    // While the feed is behind, lobby changes (return to lobby, new armies, ready, a player leaving or
    // dropping after the live result) would announce the end early, so the seats stay as they were when
    // the battle began (both connected: a battle only starts then).
    const seats = trailing ? structuredClone(trailing.seats) : this.seatsView(room);
    const view: SpectatorView = structuredClone({ code, side: null, settings: trailing ? trailing.settings : room.settings, seats,
      match: shadow ? { id: shadow.serial, frame: shadow.match.field.frame, events: recent(shadow.match) } : null,
      spectator: { delayMs: this.settings.spectatorDelayMs, tick: shadow ? shadow.match.field.frame.tick : null,
        behindTicks: behind, catchingUp: !!shadow && this.shadowTarget(shadow) - shadow.match.field.frame.tick > 1 } });
    if (view.match?.frame.phase === "battle") for (const side of sides) hideIntent(view.match.frame, side, view.match.events);
    if (this.ruleset !== "v5") view.ruleset = this.ruleset;
    view.room = this.extras(room, true);
    return view;
  }

  /** Seat view or spectator view, whichever this credential holds (403 for neither). */
  observe(code: string, token: string): AnyView {
    return this.role(code, token) === "spectator" ? this.watch(code, token) : this.view(code, token);
  }

  /** Credential lookup without side effects, for transports that authenticate before subscribing. */
  role(code: string, token: string): Side | "spectator" {
    const room = this.room(code);
    const side = sides.find(side => room.seats[side]?.token === token);
    if (side) return side;
    if (room.spectators.has(token)) return "spectator";
    throw new RoomError(403, "This browser does not hold a seat");
  }

  act(code: string, token: string, input: Record<string, unknown>): CommandAck | void {
    const { room } = this.actor(code, token);
    const result = this.apply(code, token, input);
    room.revision++;
    return result;
  }

  /**
   * Changes whenever anything a seat could see changes, except seat `connected` flags and the pause
   * countdown, which follow the clock (push transports re-read the view periodically for those).
   * Throws 404 like `view`.
   */
  revision(code: string) { return this.room(code).revision; }

  /** Seat lookup without side effects, for transports that authenticate before subscribing. */
  seat(code: string, token: string): Side {
    const role = this.role(code, token);
    if (role === "spectator") throw new RoomError(403, "This browser does not hold a seat");
    return role;
  }

  private begin(room: Room) {
    if ([...this.rooms.values()].filter(item => item.match?.field.frame.phase === "battle").length >= this.settings.maxMatches)
      throw new RoomError(503, "Too many battles are running");
    room.match = new OnlineMatch({ ...room.settings, budget: budgetFor(room.settings.size),
      difficulty: "Officer", movement: stableMovement, blue: room.seats.blue!.army, red: room.seats.red!.army }, this.ruleset);
    room.serial++;
    room.replay = undefined;
    room.startedAt = this.now();
    room.endedAt = undefined;
    room.clock = this.clock();
    room.pause = undefined;
    room.pausedMs = { blue: 0, red: 0 };
    room.rematch = { blue: false, red: false };
    // Spectators still watching the previous battle's last seconds keep it; advanceShadow switches later.
    if (room.spectators.size && !room.shadow) room.shadow = this.shadow(room);
  }

  private shadow(room: Room): Shadow {
    const source = room.match!;
    const seats = Object.fromEntries(sides.flatMap(side => room.seats[side]
      ? [[side, { army: structuredClone(room.seats[side]!.army), ready: true, connected: true }]] : []));
    return { serial: room.serial, source, index: 0, match: new OnlineMatch(source.field.setup, this.ruleset), seats,
      settings: structuredClone(room.settings) };
  }

  private apply(code: string, token: string, input: Record<string, unknown>): CommandAck | void {
    const { room, player, side } = this.actor(code, token);
    const host = () => { if (side !== "blue") throw new RoomError(403, "Only the host can do that"); };
    const lobby = () => { if (room.match) throw new RoomError(409, "Return to the lobby first"); };
    const invalidate = () => { for (const seat of sides) if (room.seats[seat]) room.seats[seat]!.ready = false; };
    switch (input.type) {
      case "settings": {
        host(); lobby();
        const { size, map } = input;
        if (!sizes.includes(size as RoomSettings["size"]) || (map !== "crossroads" && map !== "orchard"))
          throw new RoomError(400, "Invalid battlefield or army size");
        const next = size as RoomSettings["size"];
        if (room.settings.size !== next) for (const seat of sides)
          if (room.seats[seat]) room.seats[seat]!.army = draft(seat === "blue" ? "Vanguard" : "Bulwark", next);
        room.settings = { size: next, map };
        invalidate();
        break;
      }
      case "army": {
        lobby();
        if (!Array.isArray(input.army) || !legalArmyV3(input.army, room.settings.size, budgetFor(room.settings.size)))
          throw new RoomError(400, "Roster exceeds the formation, crown, or artillery limit");
        player.army = [...input.army];
        player.ready = false;
        break;
      }
      case "ready":
        lobby();
        if (typeof input.ready !== "boolean") throw new RoomError(400, "Invalid ready state");
        player.ready = input.ready;
        break;
      case "start":
        host(); lobby();
        if (!sides.every(key => room.seats[key]?.ready && this.now() - room.seats[key]!.seen < disconnectMs))
          throw new RoomError(409, "Both players must be connected and ready");
        this.begin(room);
        break;
      case "rematch": {
        // [M-B3] Both seats vote from the result screen; the second vote starts the same armies again.
        if (!this.settings.seamless) throw new RoomError(400, "Unknown room action");
        if (!room.match?.field.frame.result) throw new RoomError(409, "The battle must finish first");
        if (typeof input.want !== "boolean") throw new RoomError(400, "Invalid rematch vote");
        room.rematch[side] = input.want;
        if (sides.every(key => room.rematch[key])) {
          if (!sides.every(key => this.now() - room.seats[key]!.seen < disconnectMs))
            throw new RoomError(409, "Both players must be connected");
          this.begin(room);
          this.totals.rematches++;
        }
        break;
      }
      case "command": {
        if (!room.match || room.serial !== input.match) throw new RoomError(409, "That match is no longer active");
        // [M-B3] No free planning time: while the battle is held for the other seat, orders wait too.
        if (room.pause && room.pause.side !== side)
          throw new RoomError(409, "The battle is paused while your opponent reconnects", { reason: "paused" });
        player.commandTimes = player.commandTimes.filter(time => this.now() - time < 1000);
        if (player.commandTimes.length >= 10) throw new RoomError(429, "Orders are arriving too quickly");
        player.commandTimes.push(this.now());
        // Explanation is computed on the same state the engine validates against, before dispatch.
        const feedback = room.match.explain(side, input.action);
        const tick = room.match.field.frame.tick;
        if (!room.match.submit(side, input.action)) {
          const reason = !feedback ? "invalid_command" : feedback.group ?? feedback.refused[0]?.reason ?? "engine_refused";
          const why = feedback ? describeFeedback((input.action as { type: BattleCommand["type"] }).type, feedback) : "";
          throw new RoomError(422, "Order rejected by the battlefield" + (why ? ": " + why : ""),
            { reason, refused: feedback?.refused ?? [] });
        }
        // Acknowledgement: the command takes effect before tick + 1. Regiments the engine ignored
        // (routing or destroyed members of a move order) are listed so the client can say so.
        return { tick, accepted: feedback?.accepted ?? [], ignored: feedback?.refused ?? [] } satisfies CommandAck;
      }
      case "listing":
        // [M-B4] The host lists or unlists the room in the public battle list, in any phase.
        if (!this.settings.listing) throw new RoomError(400, "Unknown room action");
        host();
        if (typeof input.listed !== "boolean") throw new RoomError(400, "Invalid listing");
        if (input.listed) room.listed = true; else delete room.listed;
        this.listCache = undefined;
        break;
      case "lobby":
        host();
        if (room.match?.field.frame.phase !== "result") throw new RoomError(409, "The battle must finish first");
        room.match = undefined;
        room.replay = undefined;
        room.rematch = { blue: false, red: false };
        invalidate();
        break;
      default: throw new RoomError(400, "Unknown room action");
    }
  }

  replay(code: string, token: string) {
    const room = this.room(code);
    if (room.spectators.has(token)) {
      // Spectators get the recording only once their delayed feed has shown the result.
      room.spectators.get(token)!.seen = this.now();
      const shadow = room.shadow;
      if (!shadow?.match.field.frame.result) throw new RoomError(409, "The replay is available after the battle");
      return shadow.replay ??= verifyOnline(shadow.source.recording());
    }
    this.actor(code, token);
    if (!room.match?.field.frame.result) throw new RoomError(409, "The replay is available after the battle");
    return room.replay ??= verifyOnline(room.match.recording());
  }

  /**
   * [M-B4] Listed rooms whose battle is in progress *as spectators see it*: a room leaves the list when its
   * delayed feed reaches the result (`spectatorDelayMs` after the live result), never earlier, so the list
   * cannot announce an ending. Built at most once per second and shared by every caller.
   */
  list(): ListedRoom[] {
    if (!this.settings.listing) throw new RoomError(404, "Unknown multiplayer endpoint");
    const now = this.now();
    if (this.listCache && now - this.listCache.at < 1000) return this.listCache.rooms;
    const rooms: ListedRoom[] = [];
    for (const room of this.rooms.values()) {
      if (!room.listed || room.startedAt === undefined) continue;
      // Still listed after a quick return to the lobby, until the delayed feed would have shown the result.
      const shadow = room.shadow?.serial === room.serial ? room.shadow : undefined;
      const running = shadow ? !shadow.match.field.frame.result
        : room.match?.field.frame.phase === "battle" || (room.endedAt !== undefined && now - room.endedAt < this.settings.spectatorDelayMs);
      if (!running) continue;
      rooms.push({ code: room.code, size: room.settings.size, map: room.settings.map,
        ...(this.ruleset !== "v5" ? { ruleset: this.ruleset } : {}),
        spectators: room.spectators.size, maxSpectators: this.settings.maxSpectators,
        startedAgoS: Math.floor((now - room.startedAt) / 10_000) * 10 });
    }
    // Newest first: those have the most battle left to watch.
    rooms.sort((a, b) => a.startedAgoS - b.startedAgoS || a.code.localeCompare(b.code));
    this.listCache = { at: now, rooms };
    return rooms;
  }

  /** Occupancy and pacing for diagnostics and load measurement. */
  stats() {
    const all = [...this.rooms.values()];
    return { rooms: all.length, battles: all.filter(room => room.match?.field.frame.phase === "battle").length,
      commands: all.reduce((sum, room) => sum + (room.match?.commandCount ?? 0), 0),
      clock: this.settings.clock, ticks: this.totals.ticks, lagP50: this.lag.quantile(0.5), lagP95: this.lag.quantile(0.95),
      lagP99: this.lag.quantile(0.99), lagMax: Math.round(this.lag.max), deferred: this.totals.deferred,
      droppedMs: Math.round(all.reduce((sum, room) => sum + room.clock.droppedMs, 0)),
      spectators: all.reduce((sum, room) => sum + room.spectators.size, 0), shadows: all.filter(room => room.shadow).length,
      shadowTicks: this.totals.shadowTicks, pauses: this.totals.pauses, rematches: this.totals.rematches,
      shadowFailures: this.totals.shadowFailures, roomFailures: this.totals.roomFailures,
      ...(this.settings.limits ? { reaped: this.totals.reaped } : {}) };
  }

  pump() {
    const now = this.now();
    const catchup = this.settings.clock === "catchup";
    const started = this.settings.cpuNow();
    const spent = () => this.settings.cpuNow() - started >= this.settings.pumpBudgetMs;
    const over = () => catchup && spent();
    let list = [...this.rooms.entries()];
    // Fairness under the budget: a different room goes first on each pump.
    if (catchup && list.length) { const first = this.rotation++ % list.length; list = [...list.slice(first), ...list.slice(0, first)]; }
    for (const [code, room] of list) {
      if (now - room.touched > roomTtl) { this.rooms.delete(code); continue; }
      // [M-B4] Nobody is coming back: no seat has polled for abandonMs (spectators don't keep a room).
      if (this.settings.limits && sides.every(side => !room.seats[side] || now - room.seats[side]!.seen >= this.settings.abandonMs)) {
        this.rooms.delete(code); this.totals.reaped++; continue;
      }
      try {
        if (room.spectators.size) for (const [token, watcher] of room.spectators)
          if (now - watcher.seen >= spectatorIdleMs) { room.spectators.delete(token); room.revision++; }
        this.stepLive(room, now, over);
        // After the live step, so the spectator copy trails the live battle by exactly the delay.
        // Spectator catch-up is always budgeted (it only exists with SEAMLESS), so a late joiner
        // cannot delay live ticks even under the legacy clock.
        if (room.shadow) this.advanceShadow(room, now, spent);
      } catch (error) {
        // One broken room must never stop the pump (and with it every other battle). Its players get
        // 404 on their next request, as for an expired room, and return to the menu.
        console.error(`[multiplayer] room ${code} failed and was closed`, error);
        this.rooms.delete(code);
        this.totals.roomFailures++;
      }
    }
  }

  private stepLive(room: Room, now: number, over: () => boolean) {
    if (!room.match || room.match.field.frame.phase !== "battle") return;
    const away = sides.filter(side => !room.seats[side] || now - room.seats[side]!.seen >= disconnectMs);
    if (away.length === sides.length) {
      room.clock.hold(now);
      return;
    }
    if (this.settings.seamless && this.held(room, away, now)) return;
    // Under `catchup`, the first ticks a room is due (up to the 3 that `legacy` runs per pump) are never
    // deferred; only the extra tick that repays debt waits for the pump budget. The budget is wall time,
    // so on a CPU-starved host the first room's ticks would otherwise use it up and every other battle
    // would stall (soak in PROTOCOL.md §12.7).
    const due = room.clock.due(now), floor = this.settings.clock === "catchup" ? room.clock.guaranteed(now) : due;
    for (let ran = 0; ran < due && room.match.field.frame.phase === "battle"; ran++) {
      if (ran >= floor && over()) { this.totals.deferred++; break; }
      this.lag.add(room.clock.advance(now));
      room.match.step();
      this.totals.ticks++;
      room.revision++;
    }
    if (room.match.field.frame.phase !== "battle") room.endedAt ??= now;
    room.clock.settle(now);
  }

  /** [M-B3] Disconnect pause: true while the battle is held for an absent seat with grace left. */
  private held(room: Room, away: Side[], now: number) {
    const pause = room.pause;
    if (pause) {
      const used = room.pausedMs[pause.side] + now - pause.started;
      if (!away.includes(pause.side) || used >= this.settings.graceMs) {
        room.pausedMs[pause.side] = Math.min(this.settings.graceMs, used);
        room.pause = undefined;
        room.revision++;
        room.clock.hold(now);
        return false;
      }
      room.clock.hold(now);
      return true;
    }
    const side = away[0];
    if (side && room.pausedMs[side] < this.settings.graceMs) {
      room.pause = { side, started: now };
      this.totals.pauses++;
      room.revision++;
      room.clock.hold(now);
      return true;
    }
    return false;
  }

  /** Last tick the spectator copy may reach now: `delay` behind live, then real time after the result. */
  private shadowTarget(shadow: Shadow) {
    const delay = Math.round(this.settings.spectatorDelayMs / tickMs);
    const frame = shadow.source.field.frame;
    if (frame.phase === "battle") return Math.max(0, frame.tick - delay);
    if (shadow.resultAt === undefined) return Math.max(0, frame.tick - delay);
    return Math.min(frame.tick, Math.max(0, frame.tick - delay) + Math.floor((this.now() - shadow.resultAt) / tickMs));
  }

  private advanceShadow(room: Room, now: number, over: () => boolean) {
    let shadow = room.shadow!;
    if (!room.spectators.size) { room.shadow = undefined; return; }
    // A newer battle started (rematch or start): switch once this one's result has been on screen a moment.
    if (room.match && shadow.serial !== room.serial && shadow.shownAt !== undefined && now - shadow.shownAt >= resultHoldMs) {
      shadow = room.shadow = this.shadow(room);
      room.revision++;
    }
    try {
      this.replayShadow(shadow, room, now, over);
    } catch (error) {
      // Cannot happen while the engine is deterministic; if it ever does, drop only the spectator copy.
      console.error(`[multiplayer] spectator copy of room ${room.code} diverged and was dropped`, error);
      room.shadow = undefined;
      room.revision++;
      this.totals.shadowFailures++;
    }
  }

  private replayShadow(shadow: Shadow, room: Room, now: number, over: () => boolean) {
    if (shadow.source.field.frame.phase !== "battle") shadow.resultAt ??= now;
    const target = this.shadowTarget(shadow);
    const log = shadow.source.commandLog;
    const match = shadow.match;
    // Same loop as verifyOnline: commands recorded at tick t, then the step to t + 1. The live battle is
    // always past `target`, so every command for the ticks replayed here is already in the log.
    for (let steps = 0; match.field.frame.phase === "battle" && match.field.frame.tick < target && steps < 50 && !over(); steps++) {
      while (log[shadow.index]?.tick === match.field.frame.tick) {
        const { side, action } = log[shadow.index++];
        if (!match.submit(side, action)) throw Error("Spectator replay diverged");
      }
      match.step();
      this.totals.shadowTicks++;
      room.revision++;
    }
    if (match.field.frame.result) shadow.shownAt ??= now;
  }
}

function recent(match: OnlineMatch) {
  return match.field.events.slice(-48).filter(event => match.field.frame.tick - event.tick < 40);
}
