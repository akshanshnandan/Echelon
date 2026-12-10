import { randomBytes } from "node:crypto";
import { budgetFor, draft, sizes } from "../gameplay/catalog";
import { stepSeconds, type Event, type Frame, type Side } from "../gameplay/field";
import { legalArmyV3 } from "../gameplay/rules-v3";
import { stableMovement, type UnitV5 } from "../gameplay/rules-v5";
import { OnlineMatch, verifyOnline } from "./match";
import type { CommandAck, MatchRecording, OnlineRuleset, RoomSettings, RoomView, Seat } from "./protocol";
import { describeFeedback, type BattleCommand } from "../gameplay/order-feedback";

const sides = ["blue", "red"] as const;
const disconnectMs = 10_000;
const roomTtl = 30 * 60_000;
const maxRooms = 32;
const maxMatches = 8;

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

type Player = Omit<Seat, "connected"> & { token: string; seen: number; commandTimes: number[] };
type Room = { code: string; settings: RoomSettings; seats: Record<Side, Player | undefined>; touched: number;
  serial: number; match?: OnlineMatch; replay?: MatchRecording; nextTick: number; revision: number };
export class RoomError extends Error {
  constructor(readonly status: number, message: string, readonly detail: Record<string, unknown> = {}) { super(message); }
  /** Wire body: `{ error }` plus optional machine-readable fields (e.g. `reason`). */
  body() { return { ...this.detail, error: this.message }; }
}

export class Rooms {
  private readonly rooms = new Map<string, Room>();
  /** `ruleset` applies to every battle this server starts (v5 unless the operator opts in to v6). */
  constructor(private readonly now = Date.now, readonly ruleset: OnlineRuleset = "v5") {}

  private player(side: Side, size: RoomSettings["size"]): Player {
    return { token: randomBytes(32).toString("base64url"), ready: false, seen: this.now(),
      army: draft(side === "blue" ? "Vanguard" : "Bulwark", size), commandTimes: [] };
  }

  create() {
    if (this.rooms.size >= maxRooms) throw new RoomError(503, "All rooms are in use");
    let code: string;
    do { code = randomBytes(6).toString("hex").toUpperCase(); } while (this.rooms.has(code));
    const host = this.player("blue", 4);
    this.rooms.set(code, { code, settings: { size: 4, map: "crossroads" },
      seats: { blue: host, red: undefined }, touched: this.now(), serial: 0, nextTick: 0, revision: 0 });
    return { code, token: host.token };
  }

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

  private actor(code: string, token: string) {
    const room = this.room(code);
    const side = sides.find(side => room.seats[side]?.token === token);
    if (!side) throw new RoomError(403, "This browser does not hold a seat");
    const player = room.seats[side]!;
    player.seen = room.touched = this.now();
    return { room, player, side };
  }

  view(code: string, token: string): RoomView {
    const { room, side } = this.actor(code, token);
    const match = room.match;
    const view: RoomView = structuredClone({ code, side, settings: room.settings, seats: Object.fromEntries(sides.flatMap(key => {
      const player = room.seats[key];
      return player ? [[key, { army: player.army, ready: player.ready, connected: this.now() - player.seen < disconnectMs }]] : [];
    })), match: match ? { id: room.serial, frame: match.field.frame,
      events: match.field.events.slice(-48).filter(event => match.field.frame.tick - event.tick < 40) } : null });
    if (view.match?.frame.phase === "battle") hideIntent(view.match.frame, side, view.match.events);
    // Only non-default rules are announced, so the default v5 wire format is unchanged.
    if (this.ruleset !== "v5") view.ruleset = this.ruleset;
    return view;
  }

  act(code: string, token: string, input: Record<string, unknown>): CommandAck | void {
    const { room } = this.actor(code, token);
    const result = this.apply(code, token, input);
    room.revision++;
    return result;
  }

  /**
   * Changes whenever anything a seat could see changes, except seat `connected` flags, which follow
   * the clock (push transports re-read the view periodically for those). Throws 404 like `view`.
   */
  revision(code: string) { return this.room(code).revision; }

  /** Seat lookup without side effects, for transports that authenticate before subscribing. */
  seat(code: string, token: string): Side {
    const room = this.room(code);
    const side = sides.find(side => room.seats[side]?.token === token);
    if (!side) throw new RoomError(403, "This browser does not hold a seat");
    return side;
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
        if ([...this.rooms.values()].filter(item => item.match?.field.frame.phase === "battle").length >= maxMatches)
          throw new RoomError(503, "Too many battles are running");
        room.match = new OnlineMatch({ ...room.settings, budget: budgetFor(room.settings.size),
          difficulty: "Officer", movement: stableMovement, blue: room.seats.blue!.army, red: room.seats.red!.army }, this.ruleset);
        room.serial++;
        room.nextTick = this.now() + stepSeconds * 1000;
        break;
      case "command": {
        if (!room.match || room.serial !== input.match) throw new RoomError(409, "That match is no longer active");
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
      case "lobby":
        host();
        if (room.match?.field.frame.phase !== "result") throw new RoomError(409, "The battle must finish first");
        room.match = undefined;
        room.replay = undefined;
        invalidate();
        break;
      default: throw new RoomError(400, "Unknown room action");
    }
  }

  replay(code: string, token: string) {
    const { room } = this.actor(code, token);
    if (!room.match?.field.frame.result) throw new RoomError(409, "The replay is available after the battle");
    return room.replay ??= verifyOnline(room.match.recording());
  }

  /** Occupancy for diagnostics and load measurement. */
  stats() {
    const all = [...this.rooms.values()];
    return { rooms: all.length, battles: all.filter(room => room.match?.field.frame.phase === "battle").length,
      commands: all.reduce((sum, room) => sum + (room.match?.commandCount ?? 0), 0) };
  }

  pump() {
    const now = this.now();
    for (const [code, room] of this.rooms) {
      if (now - room.touched > roomTtl) { this.rooms.delete(code); continue; }
      if (!room.match || room.match.field.frame.phase !== "battle") continue;
      if (sides.every(side => !room.seats[side] || now - room.seats[side]!.seen >= disconnectMs)) {
        room.nextTick = now + 200;
        continue;
      }
      let ticks = 0;
      while (room.nextTick <= now && room.match.field.frame.phase === "battle" && ticks++ < 3) {
        room.match.step();
        room.nextTick += 200;
        room.revision++;
      }
      if (room.nextTick <= now) room.nextTick = now + 200;
    }
  }
}
