import type { Size, UnitKind } from "../gameplay/catalog";
import type { Action, Event, Frame, Setup, Side } from "../gameplay/field";

export type RoomSettings = { size: Size; map: "crossroads" | "orchard" };
export type Seat = { army: UnitKind[]; ready: boolean; connected: boolean };
export type RoomView = { code: string; side: Side; settings: RoomSettings; seats: Partial<Record<Side, Seat>>;
  match: null | { id: number; frame: Frame; events: Event[] } };
export type Credentials = { code: string; token: string };
export type Command = Exclude<Action, { type: "begin" }>;
export type MatchRecording = { version: "field-v5-online-v1"; setup: Setup;
  commands: { tick: number; side: Side; action: Command }[]; final: Frame; digest: string };
