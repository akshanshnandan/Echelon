// [B, M-B3] Room status pieces for the multiplayer screens. Logic lives in presence.ts; these only
// render it. Styling hooks for imperial-ui: `.net-indicator[data-quality]`, `.room-banner[data-kind]`,
// `.rematch-panel`, `.spectator-chip`, `.spectator-link`.
import { quality, qualityLabel, rematchState, type Quality } from "./presence";
import type { RoomView } from "./protocol";

export function NetIndicator({ rtt, offline }: { rtt?: number; offline: boolean }) {
  const level: Quality = quality(rtt, offline);
  const detail = level === "offline" ? "Reconnecting automatically" : rtt === undefined ? "Measuring round trip" : `${rtt} ms round trip`;
  return <span className="net-indicator" data-quality={level} role="status" aria-label={`${qualityLabel[level]}. ${detail}.`}
    title={`${qualityLabel[level]} · ${detail}`}>
    <span className="net-indicator-bars" aria-hidden="true"><i /><i /><i /></span>
    <span className="net-indicator-text">{level === "offline" ? "Offline" : rtt === undefined ? "…" : `${rtt} ms`}</span>
  </span>;
}

/** Pause or reconnect banner. `kind` lets styling tell "the server held the battle" from "my link is down". */
export function RoomBanner({ text, kind }: { text: string; kind: "pause" | "reconnect" }) {
  if (!text) return null;
  return <aside className="room-banner" data-kind={kind} role="status" aria-live="polite">{text}</aside>;
}

export function RematchPanel({ room, vote }: { room: RoomView; vote: (want: boolean) => void }) {
  const state = rematchState(room);
  if (!state.text) return null;
  return <div className="rematch-panel" data-mine={state.mine || undefined} data-theirs={state.theirs || undefined}>
    <p role="status">{state.text}</p>
    {state.available && <button className="parchment-button parchment-button-primary" aria-pressed={state.mine}
      onClick={() => vote(!state.mine)}>{state.mine ? "Cancel rematch" : state.theirs ? "Accept rematch" : "Offer rematch"}</button>}
  </div>;
}
