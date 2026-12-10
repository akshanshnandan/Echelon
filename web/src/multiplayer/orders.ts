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
import { rulesV2 } from "../gameplay/rules-v2";
import { version5, type UnitV5 } from "../gameplay/rules-v5";
import { version6 } from "../gameplay/rules-v6";
import type { FieldVersion } from "../gameplay/rules-v3";
import { groundAt, patches, type MapId } from "../gameplay/terrain";
import { describeFeedback, destinationSlots, orderFeedback, type BattleCommand } from "../gameplay/order-feedback";
import type { Command, OnlineRuleset } from "./protocol";

/** The field rules a room's battles use, for inspection and labels; rooms without a `ruleset` run v5. */
export function fieldVersionFor(ruleset?: OnlineRuleset): FieldVersion {
  return ruleset === "v6" ? version6 : version5;
}

/** A short player-facing label for non-default rules ("" for the default v5). */
export function rulesetLabel(ruleset?: OnlineRuleset) {
  return ruleset === "v6" ? "Experimental rules v6" : "";
}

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
  /** Facing chosen by dragging from the destination (radians); only used for ground move orders. */
  facing?: number;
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
export function resolveClick({ button, mode, hit, side, ids, point, shift, queue, size, battle, facing }: Click): ClickResult {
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
    ...(enemy ? { target: enemy.id } : facing !== undefined ? { facing } : {}), queue: shift || queue } };
}

/** Keyboard control groups, as in single player: Ctrl or Shift + 1-9 stores the selection, 1-9 recalls it. */
export function controlGroupKey(event: { code: string; ctrlKey: boolean; shiftKey: boolean; metaKey?: boolean; altKey?: boolean })
    : { group: string; assign: boolean } | undefined {
  const group = /^(Digit|Numpad)([1-9])$/.exec(event.code)?.[2];
  if (!group || event.altKey) return undefined;
  return { group, assign: event.ctrlKey || event.shiftKey || !!event.metaKey };
}

/** The stored group's regiments that can still take orders (fallen and routed regiments drop out). */
export function recallGroup(groups: ReadonlyMap<string, readonly number[]>, group: string, frame: Frame, side: Side): number[] {
  const ids = groups.get(group) ?? [];
  return frame.units.filter(unit => unit.side === side && active(unit) && ids.includes(unit.id)).map(unit => unit.id);
}

/**
 * Destination markers for the current selection: where each regiment would stand if a ground order
 * were sent to `point` now (mirrors the engine's slot placement). `blocked` is set when the group
 * does not fit there, so the view can draw a cross instead.
 */
export function destinationPreview(frame: Frame, side: Side, ids: readonly number[], point: Point, size: Size,
    facing?: number, queue = false): { slots?: Point[]; blocked?: Point } {
  if (frame.phase !== "battle" || frame.result) return {};
  const units = frame.units.filter(unit => unit.side === side && active(unit) && ids.includes(unit.id));
  if (!units.length) return {};
  const slots = destinationSlots(units, point, facing, queue, size);
  return slots ? { slots: slots.map(slot => slot.point) } : { blocked: point };
}

const chronicleTypes = ["begin", "result", "route", "rally", "destroyed"];

export type Prepared = { command: Command | null; message: string; partial: boolean };

/**
 * Restricts a command to the regiments that can carry it out, so a mixed selection still acts
 * ("Charge: 2 of 5 regiments. 3 are not cavalry.") instead of the whole order being refused.
 * `message` is empty when every selected regiment obeys.
 */
export function prepareCommand(command: Command, frame: Frame, side: Side, size: Size, map: MapId,
    name?: (id: number) => string): Prepared {
  const feedback = orderFeedback(command as BattleCommand, { frame, side, size, ground: patches(size, map) });
  const partial = feedback.refused.length > 0;
  return { command: feedback.command as Command | null, partial,
    message: feedback.command && !partial ? "" : describeFeedback(command.type as BattleCommand["type"], feedback, name) };
}

/**
 * Ground moves (and the `advance` tactic) march at the slowest selected regiment's pace so the group
 * arrives together. Says so when that slows the group noticeably; "" otherwise.
 */
export function marchNote(command: Command | null, frame: Frame, side: Side, name?: (id: number) => string) {
  if (!command || frame.phase !== "battle" || !(command.type === "order" && command.target === undefined ||
    command.type === "advance")) return "";
  const ids: readonly number[] = "ids" in command ? command.ids : [];
  const units = frame.units.filter(unit => unit.side === side && active(unit) && ids.includes(unit.id));
  if (units.length < 2) return "";
  const slowest = units.reduce((a, b) => rulesV2[b.kind].speed < rulesV2[a.kind].speed ? b : a);
  const ratio = Math.max(...units.map(unit => rulesV2[unit.kind].speed)) / rulesV2[slowest.kind].speed;
  return ratio < 1.1 ? "" : `The group keeps the pace of ${name ? name(slowest.id) : `regiment ${slowest.id}`}, its slowest regiment (${ratio.toFixed(1)}× slower than its fastest).`;
}

/** Why an order button cannot be armed for this selection ("" when at least one regiment can obey). */
export function armReason(type: "charge" | "bayonet", frame: Frame, side: Side, ids: readonly number[], size: Size, map: MapId) {
  if (frame.phase !== "battle" || frame.result) return "The battle has ended.";
  const targets = frame.units.filter(unit => unit.side !== side && active(unit));
  if (!targets.length) return "Choose an enemy formation that is still fighting.";
  // Readiness can depend on the target (distance, ground), so the button opens if any target works.
  let message = "";
  for (const target of targets) {
    const prepared = prepareCommand({ type, ids: [...ids], target: target.id }, frame, side, size, map);
    if (prepared.command) return "";
    message ||= prepared.message;
  }
  return message;
}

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
