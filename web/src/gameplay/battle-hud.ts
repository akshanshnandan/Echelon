// Battle HUD presentation logic: regiment status chips, temporary battle
// notices and after-action key moments. Pure functions over recorded frames
// and events, so the viewer never changes the simulation.
import { stepSeconds, type Event, type Frame, type Side, type Unit } from "./field";

export type Tone = "steady" | "moving" | "engaged" | "warning" | "danger" | "muted";
export type RegimentState = { label: string; tone: Tone };

export const clock = (tick: number) => {
  const seconds = Math.floor(tick * stepSeconds);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/** One short status for a regiment card, most urgent first. */
export function regimentState(unit: Unit, frame: Pick<Frame, "tick" | "phase">, activity?: string | null): RegimentState {
  if (!unit.alive) return { label: "Destroyed", tone: "muted" };
  if (unit.routing || activity === "routing") return { label: "Routing", tone: "danger" };
  if (frame.phase === "deploy") return { label: "Deploying", tone: "muted" };
  if (unit.morale <= 40) return { label: "Wavering", tone: "warning" };
  if (activity === "charging") return { label: "Charging", tone: "engaged" };
  if (activity === "withdrawing") return { label: "Withdrawing", tone: "warning" };
  if (activity === "engaging" || activity === "reloading") return { label: "Engaged", tone: "engaged" };
  if (activity === "exhausted") return { label: "Exhausted", tone: "warning" };
  if (activity === "marching" || unit.orders.length > 0 || frame.tick - unit.lastMove <= 2) return { label: "Moving", tone: "moving" };
  return { label: "Holding", tone: "steady" };
}

export type Notice = { id: number; tick: number; text: string; tone: "good" | "bad" | "info" };
type Name = (unit: Unit) => string;

function describe(event: Event, units: readonly Unit[], name: Name, own: Side): Omit<Notice, "id" | "tick"> | undefined {
  const unit = event.unit === undefined ? undefined : units[event.unit];
  if (!unit) return undefined;
  const ours = unit.side === own;
  const who = `${ours ? "Your" : "Enemy"} ${name(unit)}`;
  const good = (mine: boolean) => (mine === ours ? "good" : "bad");
  switch (event.type) {
    case "route": return { text: `${who} ${ours ? "are routing" : "routed"}`, tone: good(false) };
    case "wavering": return { text: `${who} are wavering`, tone: good(false) };
    case "rally": return { text: `${who} rallied`, tone: good(true) };
    case "destroyed": return { text: `${who} destroyed`, tone: good(false) };
    case "charge_hit": return { text: `${who} charged home`, tone: good(true) };
    case "bayonet_hit": return { text: `${who} struck with the bayonet`, tone: good(true) };
    case "earthwork_ready": return ours ? { text: `Earthworks ready: ${name(unit)}`, tone: "info" } : undefined;
    default: return undefined;
  }
}

/** Notices for events in the last `seconds` of battle time, newest first. `own` is the player's army. */
export function battleNotices(events: readonly Event[], units: readonly Unit[], tick: number, name: Name,
  seconds = 4, limit = 3, own: Side = "blue"): Notice[] {
  const since = tick - seconds / stepSeconds;
  const notices: Notice[] = [];
  for (let index = events.length - 1; index >= 0 && notices.length < limit; index--) {
    const event = events[index];
    if (event.tick > tick) continue;
    if (event.tick <= since) break;
    const notice = describe(event, units, name, own);
    if (notice) notices.push({ id: event.id, tick: event.tick, ...notice });
  }
  return notices;
}

export type Moment = { id: number; tick: number; time: string; text: string; tone: Notice["tone"] };

/** The decisive moments of a finished battle for the after-action report. */
export function keyMoments(events: readonly Event[], units: readonly Unit[], name: Name,
  result?: { winner: Side | null; reason: string }, limit = 8, own: Side = "blue"): { moments: Moment[]; more: number } {
  const all: Moment[] = [];
  const enemy = own === "blue" ? "red" : "blue";
  for (const event of events) {
    if (event.type === "begin") all.push({ id: event.id, tick: event.tick, time: clock(event.tick), text: "Battle joined", tone: "info" });
    else if (event.type === "result") all.push({ id: event.id, tick: event.tick, time: clock(event.tick),
      text: result?.winner === own ? "Victory" : result?.winner === enemy ? "Defeat" : "Battle ended", tone:
        result?.winner === own ? "good" : result?.winner === enemy ? "bad" : "info" });
    else if (["route", "rally", "destroyed"].includes(event.type)) {
      const notice = describe(event, units, name, own);
      if (notice) all.push({ id: event.id, tick: event.tick, time: clock(event.tick), ...notice });
    }
  }
  if (all.length <= limit) return { moments: all, more: 0 };
  // Keep the opening and the outcome, and fill the middle with the latest decisive events.
  const first = all[0], last = all.at(-1)!;
  const middle = all.slice(1, -1).slice(-(limit - 2));
  return { moments: [first, ...middle, last], more: all.length - limit };
}

export type ArmyOutcome = { starting: number; survivors: number; killed: number; wounded: number };
export const casualties = (army: ArmyOutcome) => army.killed + army.wounded;
export const survival = (army: ArmyOutcome) => army.starting ? Math.round(army.survivors / army.starting * 100) : 0;
