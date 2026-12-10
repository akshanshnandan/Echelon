import type { Event, Frame, Unit } from "../gameplay/field";
import type { RoomView } from "./protocol";

/**
 * Per-viewer view deltas for the WebSocket transport (docs/multiplayer/PROTOCOL.md §9).
 *
 * A delta turns the previous RoomView a seat received into the next one exactly
 * (`applyDelta(prev, diffView(prev, next))` is JSON-equal to `next`). It never carries anything the
 * full view would not: the server diffs two already intent-hidden views of the same seat.
 *
 * - `view`: top-level view fields whose JSON changed (`seats`, `settings`, ...); `unset` lists removed keys.
 * - `matchFull`: the whole `match` (or `null`) when a match starts, ends, or is replaced.
 * - `match`: otherwise, a `MatchDelta` against the previous match.
 * - Units are keyed by id: a new regiment is sent whole; a known one sends only the fields that
 *   changed (`unsetUnits` lists removed optional fields as [id, key]); `ids` is sent when the order changed.
 * - Events are a sliding window: `from` drops that many from the front, then `add` appends.
 */
export type MatchDelta = {
  frame?: Partial<Frame>;
  unsetFrame?: string[];
  units?: (Partial<Unit> & { id: number })[];
  unsetUnits?: [number, string][];
  ids?: number[];
  events?: { from: number; add: Event[] } | Event[];
};
export type ViewDelta = {
  view?: Partial<Omit<RoomView, "match">>;
  unset?: string[];
  matchFull?: RoomView["match"];
  match?: MatchDelta;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function diffRecord<T extends object>(prev: T, next: T, skip: string) {
  const set: Record<string, unknown> = {}, unset: string[] = [];
  const a = prev as Record<string, unknown>, b = next as Record<string, unknown>;
  // Keys holding `undefined` vanish in JSON, so they count as removed.
  for (const key of Object.keys(b)) if (key !== skip && b[key] !== undefined && !same(a[key], b[key])) set[key] = b[key];
  for (const key of Object.keys(a)) if (key !== skip && a[key] !== undefined && b[key] === undefined) unset.push(key);
  return { set, unset };
}

function diffEvents(prev: Event[], next: Event[]) {
  for (let from = 0; from <= prev.length; from++) {
    const kept = prev.length - from;
    if (kept > next.length) continue;
    if (same(prev.slice(from), next.slice(0, kept))) return { from, add: next.slice(kept) };
  }
  return next;
}

/** Smallest practical patch from `prev` to `next`; `undefined` when nothing changed. */
export function diffView(prev: RoomView, next: RoomView): ViewDelta | undefined {
  const delta: ViewDelta = {};
  const top = diffRecord(prev, next, "match");
  if (Object.keys(top.set).length) delta.view = top.set as ViewDelta["view"];
  if (top.unset.length) delta.unset = top.unset;
  const a = prev.match, b = next.match;
  if (!a || !b || a.id !== b.id) {
    if (!same(a, b)) delta.matchFull = b;
  } else {
    const match: MatchDelta = {};
    const frame = diffRecord(a.frame, b.frame, "units");
    if (Object.keys(frame.set).length) match.frame = frame.set as Partial<Frame>;
    if (frame.unset.length) match.unsetFrame = frame.unset;
    const before = new Map(a.frame.units.map(unit => [unit.id, unit]));
    const units: (Partial<Unit> & { id: number })[] = [], unsetUnits: [number, string][] = [];
    for (const unit of b.frame.units) {
      const old = before.get(unit.id);
      if (!old) { units.push(unit); continue; }
      const change = diffRecord(old, unit, "id");
      if (Object.keys(change.set).length) units.push({ id: unit.id, ...change.set });
      for (const key of change.unset) unsetUnits.push([unit.id, key]);
    }
    if (units.length) match.units = units;
    if (unsetUnits.length) match.unsetUnits = unsetUnits;
    if (!same(a.frame.units.map(unit => unit.id), b.frame.units.map(unit => unit.id))) match.ids = b.frame.units.map(unit => unit.id);
    const events = diffEvents(a.events, b.events);
    if (Array.isArray(events) || events.from || events.add.length) match.events = events;
    if (Object.keys(match).length) delta.match = match;
  }
  return Object.keys(delta).length ? delta : undefined;
}

/** Applies a delta to a copy of `prev`. Throws if a match delta arrives without a base match. */
export function applyDelta(prev: RoomView, delta: ViewDelta): RoomView {
  const next = { ...prev, ...(delta.view ?? {}) } as RoomView & Record<string, unknown>;
  for (const key of delta.unset ?? []) delete next[key];
  if ("matchFull" in delta) { next.match = delta.matchFull ?? null; return next; }
  if (delta.match === undefined) return next;
  const base = prev.match;
  if (!base) throw new Error("Delta without a base match");
  const patch = delta.match;
  const frame = { ...base.frame, ...(patch.frame ?? {}) } as Frame & Record<string, unknown>;
  for (const key of patch.unsetFrame ?? []) delete frame[key];
  const units = new Map(base.frame.units.map(unit => [unit.id, unit]));
  for (const unit of patch.units ?? []) units.set(unit.id, { ...units.get(unit.id), ...unit } as Unit);
  for (const [id, key] of patch.unsetUnits ?? []) {
    const unit = units.get(id);
    if (unit) { const copy = { ...unit } as Unit & Record<string, unknown>; delete copy[key]; units.set(id, copy); }
  }
  frame.units = (patch.ids ?? base.frame.units.map(unit => unit.id)).map(id => {
    const unit = units.get(id);
    if (!unit) throw new Error("Delta references an unknown regiment");
    return unit;
  });
  const events = patch.events === undefined ? base.events
    : Array.isArray(patch.events) ? patch.events : [...base.events.slice(patch.events.from), ...patch.events.add];
  next.match = { ...base, frame, events };
  return next;
}
