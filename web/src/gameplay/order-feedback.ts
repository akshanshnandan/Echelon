// Order feedback: why each selected regiment can or cannot carry out a command, and the
// largest subset the authoritative FieldV5 engine will accept. Pure and deterministic; it
// reads a frame and never mutates it. The engine stays authoritative: these rules mirror
// FieldV3/V4/V5 validation exactly and order-feedback.test.ts checks them against real
// dispatches on cloned fields, so a change in the engine that is not mirrored here fails CI.
import { mounted, type Size } from "./catalog";
import { active, dimensions, distance, type Frame, type Point, type Side, type Unit } from "./field";
import { infantryFormation, type Formation } from "./rules-v4";
import type { UnitV5 } from "./rules-v5";
import { groundAt, type Patch } from "./terrain";

/** Commands players can issue during a battle (FieldV5 actions other than begin/deploy). */
export type BattleCommand =
  | { type: "order"; ids: number[]; point: Point; target?: number; facing?: number; queue?: boolean }
  | { type: "advance" | "defend" | "withdraw"; ids: number[]; point: Point }
  | { type: "hold" | "skirmish" | "entrench" | "rally" | "cancel"; ids: number[] }
  | { type: "formation"; ids: number[]; formation: Formation }
  | { type: "charge" | "bayonet"; ids: number[]; target: number };

export type UnitReason =
  | "not_yours" | "fallen" | "routing" | "not_cavalry" | "not_line_infantry" | "not_archers" | "cannot_dig"
  | "tired" | "recovering" | "already_charging" | "changing_formation" | "in_square" | "same_formation"
  | "already_dug_in" | "busy" | "rough_ground" | "queue_full" | "no_earthwork_slot" | "already_rallied"
  | "enemy_near" | "not_routing";
export type GroupReason = "battle_over" | "no_selection" | "invalid_target" | "invalid_point" | "no_room" | "none_eligible";

/** [singular, plural] explanations, completing "<regiment> ..." / "<n> regiments ...". */
export const unitReasonText: Record<UnitReason, [string, string]> = {
  not_yours: ["is not under your command", "are not under your command"],
  fallen: ["has been destroyed", "have been destroyed"],
  routing: ["is routing and will not obey", "are routing and will not obey"],
  not_cavalry: ["is not cavalry", "are not cavalry"],
  not_line_infantry: ["is not line or elite infantry", "are not line or elite infantry"],
  not_archers: ["is not an archer regiment", "are not archer regiments"],
  cannot_dig: ["cannot dig in", "cannot dig in"],
  tired: ["is too tired", "are too tired"],
  recovering: ["is still recovering from its last charge", "are still recovering from their last charge"],
  already_charging: ["is already charging", "are already charging"],
  changing_formation: ["is still changing formation", "are still changing formation"],
  in_square: ["must leave square first", "must leave square first"],
  same_formation: ["is already in that formation", "are already in that formation"],
  already_dug_in: ["is already dug in or digging", "are already dug in or digging"],
  busy: ["is busy charging or changing formation", "are busy charging or changing formation"],
  rough_ground: ["is in woods or marsh, which blocks a close charge", "are in woods or marsh, which blocks a close charge"],
  queue_full: ["already has 12 queued orders", "already have 12 queued orders"],
  no_earthwork_slot: ["has no earthwork placement left", "have no earthwork placements left"],
  already_rallied: ["has already rallied once", "have already rallied once"],
  enemy_near: ["has enemies within 13 paces", "have enemies within 13 paces"],
  not_routing: ["is not routing", "are not routing"],
};
export const groupReasonText: Record<GroupReason, string> = {
  battle_over: "The battle has ended.",
  no_selection: "Select one of your formations first.",
  invalid_target: "Choose an enemy formation that is still fighting.",
  invalid_point: "That point is outside the battlefield.",
  no_room: "There is no room for those formations there.",
  none_eligible: "None of the selected formations can do that.",
};

export type OrderFeedback = {
  /** Ids that will obey, in the order given. */
  accepted: number[];
  /** Ids the engine would refuse or silently ignore, each with a reason. */
  refused: { id: number; reason: UnitReason }[];
  /** Set when nothing can be issued. */
  group?: GroupReason;
  /** The command restricted to the accepted ids, or null when nothing can be issued. */
  command: BattleCommand | null;
};

type Context = { frame: Frame; side: Side; size: Size; ground: readonly Patch[] };

const battleTypes: ReadonlySet<string> = new Set<BattleCommand["type"]>(["order", "advance", "defend", "withdraw", "hold",
  "skirmish", "entrench", "rally", "cancel", "formation", "charge", "bayonet"]);

const unitOf = (frame: Frame, id: number) => frame.units.find(unit => unit.id === id) as UnitV5 | undefined;

function presence(unit: UnitV5 | undefined, side: Side): UnitReason | "" {
  if (!unit || unit.side !== side) return "not_yours";
  if (unit.alive <= 0) return "fallen";
  if (unit.routing) return "routing";
  return "";
}

function chargeReason(unit: UnitV5, tick: number): UnitReason | "" {
  if (!mounted(unit.kind)) return "not_cavalry";
  if (unit.energy < 35) return "tired";
  if (tick < unit.chargeUntil) return "already_charging";
  if (tick < unit.chargeReady) return "recovering";
  return "";
}

function bayonetReason(unit: UnitV5, tick: number): UnitReason | "" {
  if (!infantryFormation(unit)) return "not_line_infantry";
  if (unit.formation === "square") return "in_square";
  if (unit.pendingFormation) return "changing_formation";
  if (unit.energy < 45) return "tired";
  if (tick < unit.bayonetUntil) return "already_charging";
  if (tick < unit.bayonetReady) return "recovering";
  return "";
}

/** FieldV2 `minimumGap` (slot spacing for FieldV2+ including V5); checked by the property test. */
const slotSpacing = 2.35;
const quantize = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

export type DestinationSlot = { id: number; point: Point };

/**
 * Where each regiment of a battle-phase order would stand: a read-only mirror of `Field.slots` for
 * FieldV2+ rulesets (pass the units the order applies to, i.e. living and not routing). Returns null
 * when the group does not fit. Clients use it to draw destination markers before sending an order;
 * the server still decides.
 */
export function destinationSlots(units: readonly Unit[], point: Point, facing: number | undefined, queue: boolean,
    size: Size): DestinationSlot[] | null {
  if (!units.length || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      (facing !== undefined && !Number.isFinite(facing))) return null;
  const { width, height } = dimensions(size);
  const positions = units.map(unit => queue ? (unit.orders.at(-1)?.point ?? unit) : unit);
  const average = { x: positions.reduce((sum, p) => sum + p.x, 0) / positions.length,
    y: positions.reduce((sum, p) => sum + p.y, 0) / positions.length };
  const angle = facing === undefined ? 0 : facing - units[0].facing;
  const offsets = positions.map(p => ({
    x: (p.x - average.x) * Math.cos(angle) - (p.y - average.y) * Math.sin(angle),
    y: (p.x - average.x) * Math.sin(angle) + (p.y - average.y) * Math.cos(angle),
  }));
  if (offsets.some((p, i) => offsets.slice(0, i).some(other => distance(p, other) < slotSpacing))) offsets.forEach((p, i) => {
    p.x = (Math.floor(i / 5) - (Math.ceil(units.length / 5) - 1) / 2) * 3;
    p.y = (i % 5 - (Math.min(5, units.length) - 1) / 2) * 3;
  });
  const minX = 2 - Math.min(...offsets.map(p => p.x)), maxX = width - 2 - Math.max(...offsets.map(p => p.x));
  const minY = 2 - Math.min(...offsets.map(p => p.y)), maxY = height - 2 - Math.max(...offsets.map(p => p.y));
  if (minX > maxX || minY > maxY) return null;
  const anchor = { x: Math.min(Math.max(point.x, minX), maxX), y: Math.min(Math.max(point.y, minY), maxY) };
  return offsets.map((p, i) => ({ id: units[i].id, point: { x: quantize(anchor.x + p.x), y: quantize(anchor.y + p.y) } }));
}

/** Mirrors Field.slots for a battle-phase order: false when the group cannot be placed. */
function placeable(units: readonly Unit[], point: Point, facing: number | undefined, queue: boolean, size: Size) {
  return destinationSlots(units, point, facing, queue, size) !== null;
}

const inBounds = (point: Point | undefined, size: Size) => {
  const { width, height } = dimensions(size);
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 2 && point.x <= width - 2 && point.y >= 2 && point.y <= height - 2;
};

/**
 * Explains a command for the given seat and returns the subset the engine accepts.
 * Matches online validation (`OnlineMatch.decode` + `FieldV5.dispatch`) for battle commands.
 */
export function orderFeedback(command: BattleCommand, context: Context): OrderFeedback {
  const { frame, side, size, ground } = context;
  const tick = frame.tick;
  const ids = [...new Set(command.ids)];
  const fail = (group: GroupReason, refused: OrderFeedback["refused"] = []): OrderFeedback =>
    ({ accepted: [], refused, group, command: null });
  if (frame.phase !== "battle") return fail("battle_over");
  if (!ids.length) return fail("no_selection");
  const refused: OrderFeedback["refused"] = [];
  const units: UnitV5[] = [];
  for (const id of ids) {
    const unit = unitOf(frame, id);
    let reason: UnitReason | "" = presence(unit, side);
    // Rally and cancel act on any living regiment of the seat; routing is their point.
    if (reason === "routing" && (command.type === "rally" || command.type === "cancel")) reason = "";
    if (!reason && unit) {
      switch (command.type) {
        case "skirmish": if (unit.kind !== "archer") reason = "not_archers"; break;
        case "formation":
          reason = !infantryFormation(unit) ? "not_line_infantry" : unit.pendingFormation ? "changing_formation"
            : unit.formation === command.formation ? "same_formation"
            : command.formation === "square" && unit.bayonetUntil > tick ? "already_charging" : "";
          break;
        case "charge": reason = chargeReason(unit, tick); break;
        case "bayonet": reason = bayonetReason(unit, tick); break;
        case "entrench":
          reason = mounted(unit.kind) || unit.kind === "archer" ? "cannot_dig"
            : unit.entrenched || unit.entrenchUntil > tick ? "already_dug_in"
            : unit.pendingFormation || unit.chargeApproach || unit.bayonetUntil > tick || unit.chargeUntil > tick ? "busy" : "";
          break;
        case "order":
          if (command.queue && unit.orders.length >= 12) reason = "queue_full";
          break;
        case "rally":
          reason = !unit.routing ? "not_routing" : unit.rallied ? "already_rallied"
            : frame.units.some(enemy => enemy.side !== side && active(enemy) && distance(enemy, unit) < 13) ? "enemy_near" : "";
          break;
      }
    }
    if (reason) refused.push({ id, reason }); else units.push(unit!);
  }

  // Group-level rules, applied to the eligible subset.
  let chosen = units;
  if (command.type === "charge" || command.type === "bayonet" || command.type === "order") {
    const target = unitOf(frame, command.target as number);
    const enemy = target && target.side !== side;
    if (command.target !== undefined && (!enemy || !(command.type === "order" ? target.alive > 0 : active(target))))
      return fail("invalid_target", refused);
    if (command.type === "charge" && target && chosen.every(unit => distance(unit, target) <= 9)) {
      // Close charges start immediately and cannot begin from woods or marsh; distant ones approach first.
      const rough = chosen.filter(unit => ["marsh", "woods"].includes(groundAt(ground, unit)));
      for (const unit of rough) refused.push({ id: unit.id, reason: "rough_ground" });
      chosen = chosen.filter(unit => !rough.includes(unit));
    }
  }
  if ((command.type === "order" || command.type === "advance" || command.type === "defend" || command.type === "withdraw")
      && !inBounds(command.point, size)) return fail("invalid_point", refused);
  if (command.type === "entrench") {
    const slots = frame.defenseBudget?.[side] ?? 0;
    for (const unit of chosen.slice(slots)) refused.push({ id: unit.id, reason: "no_earthwork_slot" });
    chosen = chosen.slice(0, slots);
  }
  if (!chosen.length) return fail(refused.length ? "none_eligible" : "no_selection", refused);
  if ((command.type === "order" || command.type === "advance" || command.type === "defend") &&
      !placeable(chosen, command.point, command.type === "order" ? command.facing : undefined,
        command.type === "order" && !!command.queue, size)) return fail("no_room", refused);
  const order = new Map(ids.map((id, index) => [id, index]));
  const accepted = chosen.map(unit => unit.id).sort((a, b) => order.get(a)! - order.get(b)!);
  refused.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return { accepted, refused, command: { ...command, ids: accepted } as BattleCommand };
}

const verbs: Record<BattleCommand["type"], string> = {
  order: "Order", advance: "Advance", defend: "Defend", withdraw: "Withdrawal", hold: "Hold", skirmish: "Skirmish",
  entrench: "Dig in", rally: "Rally", cancel: "Cancel", formation: "Formation change", charge: "Charge", bayonet: "Bayonet charge",
};

/**
 * One line a player can read: "Charge: 2 of 5 regiments. 3 not cavalry." or why nothing happened.
 * `name` turns an id into a regiment label for single-regiment messages.
 */
export function describeFeedback(type: BattleCommand["type"], feedback: OrderFeedback, name: (id: number) => string = id => "Regiment " + id) {
  const total = feedback.accepted.length + feedback.refused.length;
  const counts = new Map<UnitReason, number[]>();
  for (const { id, reason } of feedback.refused) counts.set(reason, [...(counts.get(reason) ?? []), id]);
  const why = [...counts].map(([reason, list]) => list.length === 1
    ? `${name(list[0])} ${unitReasonText[reason][0]}.` : `${list.length} ${unitReasonText[reason][1]}.`);
  if (!feedback.command) {
    const head = feedback.group && feedback.group !== "none_eligible" ? groupReasonText[feedback.group] : `${verbs[type]} refused.`;
    return [head, ...why].join(" ");
  }
  if (!feedback.refused.length) return `${verbs[type]}: ${total === 1 ? name(feedback.accepted[0]) : `${total} regiments`}.`;
  return [`${verbs[type]}: ${feedback.accepted.length} of ${total} regiments.`, ...why].join(" ");
}

/**
 * Single-player counterpart of the online `prepareCommand` (FieldV5 sessions): restricts a battle-phase
 * action to the regiments that can obey and explains the rest, so a mixed selection still acts and a
 * refusal says why. Other actions, and any action outside the battle phase, pass through unchanged.
 * `message` is "" when every selected regiment obeys; `action` is null when none can.
 */
export function explainAction<A extends { type: string }>(action: A, context: Context, name?: (id: number) => string)
    : { action: A | null; message: string } {
  if (!battleTypes.has(action.type) || context.frame.phase !== "battle") return { action, message: "" };
  const feedback = orderFeedback(action as unknown as BattleCommand, context);
  const partial = feedback.refused.length > 0;
  return { action: feedback.command as unknown as A | null,
    message: feedback.command && !partial ? "" : describeFeedback(action.type as BattleCommand["type"], feedback, name) };
}
