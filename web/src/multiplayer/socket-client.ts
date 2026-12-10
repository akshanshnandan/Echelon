import { applyDelta, type ViewDelta } from "./delta";
import type { CommandAck, Credentials, RoomView } from "./protocol";

/**
 * Browser side of the WebSocket transport (PROTOCOL.md §9). Holds the seat's view from a snapshot
 * plus deltas, reconnects with backoff and resumes from a fresh snapshot, and resends unanswered
 * actions with their original `seq` so the server runs each at most once. When the socket cannot be
 * opened at all (server without `ECHELON_MULTIPLAYER_WS`, proxy without upgrades) it reports
 * `fallback` and the caller keeps polling over HTTP.
 */
export type SocketStatus = "connecting" | "open" | "reconnecting" | "fallback" | "closed";
type Handlers = {
  view(view: RoomView): void;
  status(status: SocketStatus, detail?: string): void;
  /** Match completion and replay availability notices. */
  notice?(message: { type: "result" | "replay_ready"; match: number } & Record<string, unknown>): void;
  /** [M-B3] Round trip of an answered `ping()`, in ms. */
  rtt?(ms: number): void;
};
type Pending = { body: unknown; resolve(ack: CommandAck | undefined): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> };
type Socketish = Pick<WebSocket, "send" | "close" | "readyState"> & {
  onopen: ((event: unknown) => void) | null; onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null; onerror: ((event: unknown) => void) | null;
};

/** The order may have reached the server even though its answer did not reach us (PROTOCOL.md §9). */
export const actTimeoutMessage = "No answer from the server yet. The order may already have been applied; check the field before sending it again.";

export function socketUrl(code: string, location: { protocol: string; host: string }) {
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/multiplayer/${code}/socket`;
}

export class RoomSocket {
  private socket?: Socketish;
  private view?: RoomView;
  private rev = 0;
  private seq = Math.floor(Math.random() * 2 ** 30) * 1024;
  private readonly pending = new Map<number, Pending>();
  private attempts = 0;
  private opened = false;
  private stopped = false;
  private retry?: ReturnType<typeof setTimeout>;
  /** Number of times the connection was resumed after having been open. */
  resumes = 0;

  constructor(private readonly credentials: Credentials, private readonly url: string, private readonly handlers: Handlers,
    private readonly make: (url: string) => Socketish = url => new WebSocket(url) as unknown as Socketish,
    private readonly timeoutMs = 8000) {}

  get open() { return !!this.socket && this.socket.readyState === 1 && !!this.view; }

  start() { this.connect(); return this; }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.socket?.close(1000);
    for (const [, item] of this.pending) { clearTimeout(item.timer); item.reject(new Error("Connection closed")); }
    this.pending.clear();
    this.handlers.status("closed");
  }

  /** Sends a room action (same bodies as `POST /action`); resolves with the command ack if any. */
  act(body: unknown): Promise<CommandAck | undefined> {
    const seq = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(seq); reject(new Error(actTimeoutMessage)); }, this.timeoutMs);
      this.pending.set(seq, { body, resolve, reject, timer });
      if (this.open) this.socket!.send(JSON.stringify({ type: "act", seq, body }));
    });
  }

  /** [M-B3] Measures the round trip: the server echoes `at` in a `pong` (PROTOCOL.md §9). */
  ping(at = Date.now()) {
    if (this.open) this.socket!.send(JSON.stringify({ type: "ping", at }));
  }

  private connect() {
    if (this.stopped) return;
    this.handlers.status(this.opened ? "reconnecting" : "connecting");
    const socket = this.make(this.url);
    this.socket = socket;
    this.view = undefined;
    socket.onopen = () => socket.send(JSON.stringify({ type: "hello", token: this.credentials.token }));
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      let message: Record<string, unknown> & { type: string };
      try { message = JSON.parse(String(event.data)); } catch { return; }
      this.receive(socket, message);
    };
    socket.onerror = () => undefined;
    socket.onclose = event => {
      if (this.socket !== socket || this.stopped) return;
      this.socket = undefined;
      // Seat/room errors are final: polling would fail the same way, so report rather than retry.
      if (event.code === 4403 || event.code === 4404) { this.stopped = true; this.handlers.status("closed", "seat"); return; }
      if (!this.opened && this.attempts >= 1) { this.stopped = true; this.handlers.status("fallback"); return; }
      const delay = Math.min(4000, 250 * 2 ** this.attempts++);
      this.handlers.status("reconnecting");
      this.retry = setTimeout(() => this.connect(), delay);
    };
  }

  private receive(socket: Socketish, message: Record<string, unknown> & { type: string }) {
    switch (message.type) {
      case "snapshot": {
        if (this.opened) this.resumes++;
        this.opened = true; this.attempts = 0;
        this.view = message.view as RoomView; this.rev = message.rev as number;
        this.handlers.status("open");
        this.handlers.view(this.view);
        // Resume: anything not yet answered goes again under its original seq.
        for (const [seq, item] of this.pending) socket.send(JSON.stringify({ type: "act", seq, body: item.body }));
        return;
      }
      case "delta": {
        if (!this.view || message.base !== this.rev) { socket.send(JSON.stringify({ type: "resync" })); return; }
        try { this.view = applyDelta(this.view, message.delta as ViewDelta); }
        catch { socket.send(JSON.stringify({ type: "resync" })); return; }
        this.rev = message.rev as number;
        this.handlers.view(this.view);
        return;
      }
      case "ack": case "reject": {
        const item = this.pending.get(message.seq as number);
        if (!item) return;
        this.pending.delete(message.seq as number);
        clearTimeout(item.timer);
        if (message.type === "ack") item.resolve(message.ack as CommandAck | undefined);
        else item.reject(Object.assign(new Error(String(message.error ?? "Request refused")), { status: message.status, reason: message.reason }));
        return;
      }
      case "pong":
        if (typeof message.at === "number") this.handlers.rtt?.(Math.max(0, Date.now() - message.at));
        return;
      case "result": case "replay_ready":
        this.handlers.notice?.(message as { type: "result" | "replay_ready"; match: number });
        return;
      default:
    }
  }
}
