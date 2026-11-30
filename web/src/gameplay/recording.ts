import { command } from "./commander";
import { Field, clamp, stepSeconds, version, type Event, type Frame, type Setup } from "./field";
import { catalog, mounted } from "./catalog";

export type Recording = {
  version: typeof version;
  setup: Setup;
  actions: Field["actions"];
  frames: readonly Frame[];
  events: readonly Event[];
};

export function advance(field: Field) {
  if (field.frame.phase !== "battle") return;
  const cavalry = (field.frame.tick + 1) % 8 === 0 ? field.frame.units
    .filter(unit => mounted(unit.kind) && unit.alive && !unit.routing)
    .map(unit => ({ unit, x: unit.x, y: unit.y })) : [];
  command(field, "red");
  field.step();
  const moving = cavalry.find(({ unit, x, y }) => Math.hypot(unit.x - x, unit.y - y) > 0.1);
  if (moving) field.emit("hoof", moving.unit);
}

export function snapshot(frame: Frame): Frame {
  return structuredClone(frame);
}

export function sample(frames: readonly Frame[], tick: number): Frame {
  let first = 0;
  let last = frames.length - 1;
  while (first < last) {
    const mid = Math.floor((first + last + 1) / 2);
    if (frames[mid].tick <= tick) first = mid;
    else last = mid - 1;
  }
  const from = frames[first];
  const to = frames[first + 1];
  if (!to || to.tick === from.tick) return from;
  const amount = clamp((tick - from.tick) / (to.tick - from.tick), 0, 1);
  return { ...from, units: from.units.map((unit, index) => {
    const next = to.units[index];
    const delta = next.facing - unit.facing;
    return { ...unit, x: unit.x + (next.x - unit.x) * amount, y: unit.y + (next.y - unit.y) * amount,
      facing: unit.facing + Math.atan2(Math.sin(delta), Math.cos(delta)) * amount };
  }) };
}

export function report(setup: Setup, frame: Frame, events: readonly Event[]) {
  const formations = frame.units.map(unit => ({
    id: unit.id, side: unit.side, unit: catalog[unit.kind].name, starting: catalog[unit.kind].people,
    killed: unit.killed, wounded: unit.wounded, survivors: unit.alive,
    inflictedKilled: unit.inflictedKilled, inflictedWounded: unit.inflictedWounded,
    destroyed: unit.alive === 0, routing: unit.routing, routes: unit.routed, rallies: unit.rallied,
    ammunition: catalog[unit.kind].ammo - unit.ammo,
  }));
  const armies = (["blue", "red"] as const).map(side => {
    const units = formations.filter(unit => unit.side === side);
    return { side, formations: units.length, starting: units.reduce((n, u) => n + u.starting, 0),
      killed: units.reduce((n, u) => n + u.killed, 0), wounded: units.reduce((n, u) => n + u.wounded, 0),
      survivors: units.reduce((n, u) => n + u.survivors, 0),
      inflicted: units.reduce((n, u) => n + u.inflictedKilled + u.inflictedWounded, 0),
      destroyed: units.filter(u => u.destroyed).length, routed: units.filter(u => u.routes).length,
      rallied: units.filter(u => u.rallies).length, ammunition: units.reduce((n, u) => n + u.ammunition, 0),
      controlSeconds: Math.round(frame.control[side] * stepSeconds),
    };
  });
  return { version, setup, duration: Math.round(frame.tick * stepSeconds), result: frame.result, armies, formations, events };
}

export function verify(setup: Setup, actions: Field["actions"], frames: readonly Frame[], events: readonly Event[]) {
  if (frames.at(-1)?.phase !== "result" || frames.length > 1276) return false;
  const field = new Field(setup);
  let index = 0;
  const apply = () => {
    while (actions[index]?.tick === field.frame.tick) {
      if (!field.dispatch(actions[index++].action)) return false;
    }
    return true;
  };
  for (const [i, frame] of frames.entries()) {
    if (frame.tick !== i || !apply() || JSON.stringify(field.frame) !== JSON.stringify(frame)) return false;
    if (i < frames.length - 1) advance(field);
  }
  return index === actions.length && JSON.stringify(field.events) === JSON.stringify(events);
}

export function readRecording(text: string): Recording {
  if (text.length > 24_000_000) throw new Error("Recording is too large.");
  try {
    const value: Recording = JSON.parse(text);
    if (value.version === version && Array.isArray(value.actions) && value.actions.length <= 20_000 &&
        Array.isArray(value.frames) && Array.isArray(value.events) &&
        verify(value.setup, value.actions, value.frames, value.events)) return value;
  } catch {
    // Invalid structure and invalid actions both fall through to the same upload error.
  }
  throw new Error("This file could not be verified as a Field Command replay.");
}
