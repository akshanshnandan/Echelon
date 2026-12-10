import type { Size, UnitKind } from "../gameplay/catalog";
import type { Action, Event, Frame, Setup, Side } from "../gameplay/field";

export type RoomSettings = { size: Size; map: "crossroads" | "orchard" };
export type Seat = { army: UnitKind[]; ready: boolean; connected: boolean };
export type RoomView = { code: string; side: Side; settings: RoomSettings; seats: Partial<Record<Side, Seat>>;
  match: null | { id: number; frame: Frame; events: Event[] };
  /** [B-addition] Rules the room's battles use; absent means v5 (older servers). */
  ruleset?: OnlineRuleset;
  /** [B-addition] Present on the response to an accepted `command` action. */
  ack?: CommandAck };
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
