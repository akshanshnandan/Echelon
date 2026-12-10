import type { Size, UnitKind } from "../gameplay/catalog";
import type { Action, Event, Frame, Setup, Side } from "../gameplay/field";

export type RoomSettings = { size: Size; map: "crossroads" | "orchard" };
export type Seat = { army: UnitKind[]; ready: boolean; connected: boolean };
export type RoomView = { code: string; side: Side; settings: RoomSettings; seats: Partial<Record<Side, Seat>>;
  match: null | { id: number; frame: Frame; events: Event[] };
  /** [B-addition] Rules the room's battles use; absent means v5 (older servers). */
  ruleset?: OnlineRuleset;
  /** [B-addition] Present on the response to an accepted `command` action. */
  ack?: CommandAck;
  /** [B-addition, M-B3] Room features; present only on servers with `ECHELON_MULTIPLAYER_SEAMLESS=1`. */
  room?: RoomExtras };
/** [B-addition, M-B3] Opt-in room features (PROTOCOL.md §12). */
export type RoomExtras = {
  /** Spectators currently watching, and how far behind the live battle their feed runs. */
  spectators: number; spectatorDelayMs: number;
  /** The battle is held while `side` is away; it resumes when they return or after `remainingMs`. */
  pause?: { side: Side; remainingMs: number };
  /** Rematch votes, once the battle has a result. Both true starts a new battle with the same armies. */
  rematch?: Partial<Record<Side, boolean>>;
  /** [M-B4] The room appears in the public battle list while a battle runs (absent when not listed). */
  listed?: true;
};
/** [B-addition, M-B3] What a spectator sees: a delayed, read-only view with both sides' intent hidden. */
export type SpectatorView = Omit<RoomView, "side" | "ack"> & { side: null;
  spectator: { delayMs: number; tick: number | null; behindTicks: number; catchingUp: boolean } };
export type AnyView = RoomView | SpectatorView;
export type SpectatorCredentials = Credentials & { role: "spectator" };
export type Credentials = { code: string; token: string };
/** Why a regiment did not take a command (see gameplay/order-feedback.ts for the reason codes). */
export type Refusal = { id: number; reason: string };
/** [B-addition] Returned as `ack` beside the RoomView after an accepted command. */
export type CommandAck = { tick: number; accepted: number[]; ignored: Refusal[] };
/** [B-addition] Extra fields of a 422 command rejection; `error` stays a human sentence. */
export type CommandRejection = { error: string; reason: string; refused: Refusal[] };
export type Command = Exclude<Action, { type: "begin" }>;
/** Online recording versions: v5 is the default; v6 only when the server opts in (PROTOCOL.md §11). */
export const onlineRulesets = { v5: "field-v5-online-v1", v6: "field-v6-online-v1" } as const;
export type OnlineRuleset = keyof typeof onlineRulesets;
export type MatchRecording = { version: (typeof onlineRulesets)[OnlineRuleset]; setup: Setup;
  commands: { tick: number; side: Side; action: Command }[]; final: Frame; digest: string };
/** [M-B4] `GET /api/multiplayer/quick` (MATCHMAKING.md §5): still queued, or paired into a room with this seat. */
export type QuickStatus =
  | { status: "waiting"; size: Size; waitingMs: number; full?: true }
  | { status: "matched"; code: string; token: string; side: Side };
/** [M-B4] One row of `GET /api/multiplayer/rooms` (MATCHMAKING.md §6): nothing a spectator could not already see. */
export type ListedRoom = { code: string; size: Size; map: RoomSettings["map"]; ruleset?: OnlineRuleset;
  spectators: number; maxSpectators: number; startedAgoS: number };
