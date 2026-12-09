// Order helpers for the multiplayer battle screen. Pure functions over the
// frames the server sends: they decide what a click or tap means and why an
// order is unavailable. The server stays authoritative and re-validates every
// command; nothing here changes the simulation.
import { mounted, type Size } from "../gameplay/catalog";
import { active, clamp, dimensions, type Event, type Frame, type Point, type Side, type Unit } from "../gameplay/field";
import { chargeStatus, mayRally } from "../gameplay/BattleHud";
import { fallenLimit, noise, type Fallen } from "../gameplay/effects";
import { inspectUnit } from "../gameplay/rules-v3";
import { infantryFormation, type UnitV4 } from "../gameplay/rules-v4";
import { version5, type UnitV5 } from "../gameplay/rules-v5";
import { groundAt, patches, type MapId } from "../gameplay/terrain";
import type { Command } from "./protocol";

export type OrderMode = "move" | "attack" | "charge" | "bayonet" | "withdraw" | "advance" | "defend";
/** Modes whose order is a point on the ground rather than an enemy. */
const pointModes: OrderMode[] = ["move", "withdraw", "advance", "defend"];

/** Why each special order is unavailable for the selection ("" means it is available). */
export type OrderReasons = { retreat: string; charge: string; bayonet: string; entrench: string; rally: boolean; cancel: boolean };

export function orderReasons(frame: Frame, side: Side, ids: readonly number[], size: Size, map: MapId): OrderReasons {
  const units = frame.units.filter(unit => unit.side === side && ids.includes(unit.id));
  const retreat = frame.phase !== "battle" ? "The battle has ended." :
    !units.length ? "Select one of your formations." :
    units.some(unit => !active(unit)) ? "Select formations that are still fit and not routing." : "";
  const ground = patches(size, map);
  const charge = retreat || (units.map(unit => {
    const status = chargeStatus(unit, frame.tick, inspectUnit(unit, version5, frame.tick), groundAt(ground, unit));
    // Version 5 cavalry approaches first, so rough ground only delays the charge.
    return status === "Charge ready" || status === "Charge blocked by woods or marsh" ? ""
      : status === "Charging" ? "Cavalry is already charging." : status || "Select only cavalry to charge.";
  }).find(Boolean) ?? "");
  const bayonet = retreat || (units.map(unit => {
    const soldier = unit as UnitV4;
    return !infantryFormation(unit) ? "Select line or elite infantry." : soldier.pendingFormation ? "Finish changing formation first."
      : soldier.formation === "square" ? "Leave square before charging." : soldier.energy < 45 ? "Bayonet requires 45 energy."
      : frame.tick < soldier.bayonetReady ? "Bayonet is recovering." : "";
  }).find(Boolean) ?? "");
  const slots = frame.defenseBudget?.[side] ?? 0;
  const entrench = retreat || (units.length > slots ? `Earthworks have ${slots} placement ${slots === 1 ? "slot" : "slots"} left.` :
    units.some(unit => mounted(unit.kind) || unit.kind === "archer") ? "Only foot regiments and guns can dig in." :
    units.some(unit => (unit as UnitV5).entrenched || (unit as UnitV5).entrenchUntil || (unit as UnitV5).pendingFormation)
      ? "These regiments are already digging in or changing formation." : "");
  return { retreat, charge, bayonet, entrench,
    rally: frame.phase === "battle" && units.some(unit => mayRally(unit, frame, side)),
    cancel: frame.phase === "battle" && units.some(unit => unit.alive > 0 && unit.orders.length > 0) };
}

export type Click = {
  /** Pointer button: 0 primary (left click or tap), 2 secondary (right click). */
  button: number; mode?: OrderMode; hit?: Unit; side: Side; ids: readonly number[]; point: Point;
  shift: boolean; queue: boolean; size: Size; battle: boolean;
};
export type ClickResult =
  | { kind: "select"; ids: number[] }
  | { kind: "inspect"; id: number }
  | { kind: "command"; command: Command }
  | { kind: "clear" }
  | { kind: "none"; message: string };

/**
 * What a click on the battlefield means, using the single-player conventions:
 * left-click selects your regiments (Shift adds or removes), right-click or an
 * armed order button issues an order. Ground orders are clamped inside the
 * field so the server accepts the destination.
 */
export function resolveClick({ button, mode, hit, side, ids, point, shift, queue, size, battle }: Click): ClickResult {
  const enemy = hit && hit.side !== side ? hit : undefined;
  if (button === 0 && hit?.side === side && !(mode && pointModes.includes(mode)))
    return { kind: "select", ids: shift ? ids.includes(hit.id) ? ids.filter(id => id !== hit.id) : [...ids, hit.id] : [hit.id] };
  if (button !== 2 && !mode) return enemy ? { kind: "inspect", id: enemy.id } : { kind: "clear" };
  if (!battle) return { kind: "none", message: "The battle has ended." };
  if (!ids.length) return { kind: "none", message: "Select one of your formations first." };
  const { width, height } = dimensions(size);
  const destination = { x: clamp(point.x, 2, width - 2), y: clamp(point.y, 2, height - 2) };
  // A right-click while Attack is armed behaves like an ordinary order (move, or attack an enemy).
  const armed = button === 2 && mode === "attack" ? undefined : mode;
  if (armed === "attack" || armed === "charge" || armed === "bayonet") {
    if (!enemy) return { kind: "none", message: "Choose an enemy formation that is still fighting." };
    return { kind: "command", command: armed === "attack"
      ? { type: "order", ids: [...ids], point: destination, target: enemy.id, queue: shift || queue }
      : { type: armed, ids: [...ids], target: enemy.id } };
  }
  if (armed === "withdraw" || armed === "advance" || armed === "defend")
    return { kind: "command", command: { type: armed, ids: [...ids], point: destination } };
  return { kind: "command", command: { type: "order", ids: [...ids], point: destination,
    ...(enemy ? { target: enemy.id } : {}), queue: shift || queue } };
}

const chronicleTypes = ["begin", "result", "route", "rally", "destroyed"];

/**
 * The server only sends the most recent events with each frame. The chronicle
 * keeps what the battle screen needs for the whole match: decisive moments for
 * the result report and fallen-soldier marks, placed where the struck regiment
 * stood when the event arrived. Presentation only.
 */
export class BattleChronicle {
  private last = -1;
  readonly moments: Event[] = [];
  readonly fallen: Fallen[] = [];

  update(events: readonly Event[], frame: Frame) {
    for (const event of events) {
      if (event.id <= this.last) continue;
      this.last = event.id;
      if (chronicleTypes.includes(event.type)) this.moments.push(event);
      if (!event.killed || event.killed < 0 || event.target === undefined) continue;
      const target = frame.units[event.target];
      if (!target) continue;
      const count = Math.min(3, Math.ceil(event.killed / 8));
      for (let index = 0; index < count && this.fallen.length < fallenLimit; index++) {
        const seed = event.id * 16 + index * 4;
        this.fallen.push({ tick: event.tick, side: target.side,
          x: target.x + (noise(seed + 1) - .5) * 2.7, y: target.y + (noise(seed + 2) - .5) * 2.7,
          angle: target.facing + (noise(seed + 3) - .5) * Math.PI });
      }
    }
    return this;
  }
}
