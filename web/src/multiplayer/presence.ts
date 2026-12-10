// [B, M-B3] Room presence for the multiplayer client: connection quality, pause and reconnect notices,
// rematch votes and spectator labels. Pure functions over the views the server sends, so the
// components that render them (RoomStatus.tsx, styled by imperial-ui) stay thin and testable.
import type { AnyView, RoomView, SpectatorView } from "./protocol";
import type { Side } from "../gameplay/field";

export type Quality = "good" | "fair" | "poor" | "offline";

/** Round-trip thresholds. The battle advances every 200 ms, so under one tick feels instant. */
export const qualityLimits = { good: 150, fair: 400 } as const;

export function quality(rttMs: number | undefined, offline: boolean): Quality {
  if (offline) return "offline";
  if (rttMs === undefined) return "fair";
  return rttMs < qualityLimits.good ? "good" : rttMs < qualityLimits.fair ? "fair" : "poor";
}

export const qualityLabel: Record<Quality, string> = {
  good: "Connection good", fair: "Connection fair", poor: "Connection poor", offline: "Offline",
};

/** Exponentially weighted round trip, so one slow poll does not flip the indicator. */
export class RoundTrip {
  private value: number | undefined;
  constructor(private readonly weight = .25) {}
  add(sample: number) {
    if (!Number.isFinite(sample) || sample < 0) return this.value;
    this.value = this.value === undefined ? sample : this.value + (sample - this.value) * this.weight;
    return this.value;
  }
  get ms() { return this.value === undefined ? undefined : Math.round(this.value); }
}

/** "m:ss", rounding up so a countdown never shows 0:00 while time remains. */
export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The pause banner for a seat, or "" when the battle is not held. */
export function pauseNotice(view: Pick<RoomView, "room"> & { side: Side | null }) {
  const pause = view.room?.pause;
  if (!pause) return "";
  const time = countdown(pause.remainingMs);
  if (view.side === null) return `${pause.side === "blue" ? "Blue" : "Red"} disconnected. The battle is paused; it resumes in ${time} at the latest.`;
  return pause.side === view.side
    ? `Your connection dropped, so the battle paused for you. ${time} of reconnection time left.`
    : `Opponent disconnected. The battle is paused and resumes when they return, or in ${time}.`;
}

/** Shown to this player while their own link is down, counting from when it dropped. */
export function reconnectNotice(lostAt: number | undefined, now: number) {
  if (lostAt === undefined) return "";
  return `Connection lost ${countdown(now - lostAt)} ago. Reconnecting automatically…`;
}

export type RematchState = { available: boolean; mine: boolean; theirs: boolean; text: string };

/** Rematch votes once a battle has a result (seamless servers only; older servers have no `room`). */
export function rematchState(view: RoomView): RematchState {
  const votes = view.room?.rematch;
  const opponentSide: Side = view.side === "blue" ? "red" : "blue";
  const mine = !!votes?.[view.side], theirs = !!votes?.[opponentSide];
  const present = !!view.seats[opponentSide]?.connected;
  if (!votes || !view.match?.frame.result) return { available: false, mine: false, theirs: false, text: "" };
  const text = !present ? "Your opponent has left. A rematch needs both players."
    : mine && theirs ? "Both players agreed. Starting the rematch…"
    : mine ? "Waiting for your opponent to accept the rematch."
    : theirs ? "Your opponent wants a rematch with the same armies."
    : "Fight again with the same armies, or return to the lobby to change them.";
  return { available: present, mine, theirs, text };
}

export function isSpectatorView(view: AnyView): view is SpectatorView {
  return view.side === null;
}

/** "Spectating · 30 s delay", plus progress while a late joiner's delayed copy catches up. */
export function spectatorLabel(view: SpectatorView) {
  const delay = Math.round(view.spectator.delayMs / 1000);
  return view.spectator.catchingUp ? `Spectating · catching up to ${delay} s behind live` : `Spectating · ${delay} s delay`;
}

/** Link that opens the read-only spectator page for a room. */
export function spectatorLink(code: string, href: string) {
  const url = new URL("multiplayer.html", href);
  url.searchParams.set("spectate", code);
  return url.href;
}
