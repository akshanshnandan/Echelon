import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { constants, deflateRawSync, inflateRawSync } from "node:zlib";
import { diffView } from "./delta";
import { checkOrigin, clientIp, spend, type Budgets } from "./http";
import type { AnyView, RoomView } from "./protocol";
import type { Side } from "../gameplay/field";
import { RoomError, type Rooms } from "./rooms";

/**
 * Optional WebSocket transport (`ECHELON_MULTIPLAYER_WS=1`) beside HTTP polling, which stays the
 * fallback. It is a thin push layer over the same authoritative `Rooms`: clients send the same room
 * actions as `POST /action`, and receive the same per-seat RoomView (enemy intent hidden) as a
 * snapshot followed by deltas. Clients never send state or results. Protocol: PROTOCOL.md §9.
 *
 * RFC 6455 is implemented directly (no dependency): text frames only, client frames must be masked,
 * inbound messages are capped at 4 KiB (same as HTTP bodies), and permessage-deflate is negotiated
 * without context takeover so each message compresses independently.
 */

const acceptGuid = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
export const maxInbound = 4096;
const tail = Buffer.from([0x00, 0x00, 0xff, 0xff]);

export class SocketClose extends Error {
  constructor(readonly code: number, reason: string) { super(reason); }
}

export type WireMessage = { opcode: number; payload: Buffer; compressed: boolean };

/** Server-to-client frames are never masked. */
export function encodeFrame(opcode: number, payload: Buffer, compressed = false, mask?: Buffer) {
  const length = payload.length;
  const extra = length < 126 ? 0 : length < 65_536 ? 2 : 8;
  const header = Buffer.alloc(2 + extra + (mask ? 4 : 0));
  header[0] = 0x80 | (compressed ? 0x40 : 0) | opcode;
  header[1] = (mask ? 0x80 : 0) | (extra === 0 ? length : extra === 2 ? 126 : 127);
  if (extra === 2) header.writeUInt16BE(length, 2);
  if (extra === 8) header.writeBigUInt64BE(BigInt(length), 2);
  if (!mask) return Buffer.concat([header, payload]);
  mask.copy(header, 2 + extra);
  const body = Buffer.from(payload);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([header, body]);
}

/** Incremental parser for client frames. Throws `SocketClose` with the RFC 6455 close code. */
export class FrameReader {
  private buffer: Buffer = Buffer.alloc(0);
  private parts: Buffer[] = [];
  private partBytes = 0;
  private partOpcode = 0;
  private partCompressed = false;
  constructor(private readonly deflate: boolean, private readonly limit = maxInbound, private readonly masked = true) {}

  push(chunk: Buffer): WireMessage[] {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    const out: WireMessage[] = [];
    for (;;) {
      if (this.buffer.length < 2) return out;
      const b0 = this.buffer[0], b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0, rsv1 = (b0 & 0x40) !== 0, opcode = b0 & 0x0f;
      if (b0 & 0x30) throw new SocketClose(1002, "Reserved bits set");
      if (((b1 & 0x80) !== 0) !== this.masked) throw new SocketClose(1002, this.masked ? "Client frames must be masked" : "Server frames must not be masked");
      let length = b1 & 0x7f, offset = 2;
      if (length === 126) {
        if (this.buffer.length < 4) return out;
        length = this.buffer.readUInt16BE(2); offset = 4;
      } else if (length === 127) {
        if (this.buffer.length < 10) return out;
        const big = this.buffer.readBigUInt64BE(2);
        if (big > BigInt(this.limit)) throw new SocketClose(1009, "Message too large");
        length = Number(big); offset = 10;
      }
      const control = opcode >= 8;
      if (control && (!fin || length > 125)) throw new SocketClose(1002, "Invalid control frame");
      if (!control && length > this.limit) throw new SocketClose(1009, "Message too large");
      const maskBytes = this.masked ? 4 : 0;
      if (this.buffer.length < offset + maskBytes + length) return out;
      const payload = Buffer.from(this.buffer.subarray(offset + maskBytes, offset + maskBytes + length));
      if (this.masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      this.buffer = this.buffer.subarray(offset + maskBytes + length);
      if (control) {
        if (rsv1) throw new SocketClose(1002, "Compressed control frame");
        if (![8, 9, 10].includes(opcode)) throw new SocketClose(1002, "Unknown opcode");
        out.push({ opcode, payload, compressed: false });
        continue;
      }
      if (opcode === 0) {
        if (!this.parts.length) throw new SocketClose(1002, "Unexpected continuation");
        if (rsv1) throw new SocketClose(1002, "Compression bit on continuation");
      } else {
        if (this.parts.length) throw new SocketClose(1002, "Expected continuation");
        if (opcode !== 1 && opcode !== 2) throw new SocketClose(1002, "Unknown opcode");
        if (rsv1 && !this.deflate) throw new SocketClose(1002, "Compression was not negotiated");
        this.partOpcode = opcode; this.partCompressed = rsv1; this.partBytes = 0;
      }
      this.partBytes += payload.length;
      if (this.partBytes > this.limit) throw new SocketClose(1009, "Message too large");
      this.parts.push(payload);
      if (!fin) continue;
      out.push({ opcode: this.partOpcode, payload: Buffer.concat(this.parts), compressed: this.partCompressed });
      this.parts = [];
    }
  }
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Decodes a complete data message into a JSON object (close codes 1003/1007/1009/4400). */
export function decodeMessage(message: WireMessage, limit = maxInbound): Record<string, unknown> {
  if (message.opcode !== 1) throw new SocketClose(1003, "Only text messages are accepted");
  let bytes = message.payload;
  if (message.compressed) {
    try { bytes = inflateRawSync(Buffer.concat([bytes, tail]), { maxOutputLength: limit, finishFlush: constants.Z_SYNC_FLUSH }); }
    catch (error) {
      throw (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" || error instanceof RangeError
        ? new SocketClose(1009, "Message too large") : new SocketClose(1007, "Invalid compressed data");
    }
  }
  let text: string;
  try { text = utf8.decode(bytes); } catch { throw new SocketClose(1007, "Invalid UTF-8"); }
  try {
    const value = JSON.parse(text);
    if (!value || Array.isArray(value) || typeof value !== "object") throw Error();
    return value as Record<string, unknown>;
  } catch { throw new SocketClose(4400, "Invalid message"); }
}

/** Accepts only a bare `permessage-deflate` offer we can honour (default server window). */
export function negotiateDeflate(header: string | undefined) {
  for (const offer of (header ?? "").split(",")) {
    const [name, ...params] = offer.split(";").map(part => part.trim());
    if (name !== "permessage-deflate") continue;
    if (params.some(param => param.startsWith("server_max_window_bits"))) continue;
    return true;
  }
  return false;
}

export type SocketOptions = {
  now?: () => number;
  maxSockets?: number;
  maxPerIp?: number;
  /** [M-B4] Trusted proxies in front of Node (`clientIp`); 0 uses the socket peer. */
  proxyHops?: number;
  /** Re-read the view this often even without a room change (refreshes `connected` flags). */
  keepaliveMs?: number;
  pingMs?: number;
  /** Close a socket that sent nothing (not even a pong) for this long. */
  idleMs?: number;
  helloMs?: number;
  /** Close slow consumers whose unsent backlog exceeds this many bytes (they resume with a snapshot). */
  backlogBytes?: number;
  compressAbove?: number;
};

type Reply = { type: "ack" | "reject"; seq: number } & Record<string, unknown>;
type Connection = {
  socket: Duplex; ip: string; code: string; deflate: boolean; reader: FrameReader;
  token?: string; side?: Side | "spectator"; view?: RoomView; rev: number; revision: number; pushedAt: number;
  alive: number; pingedAt: number; opened: number; resultFor?: number; closing: boolean;
};

const replyCap = 64;

export function createOnlineSocket(rooms: Rooms, windows: Budgets = new Map(), options: SocketOptions = {}) {
  const now = options.now ?? Date.now;
  const settings = { maxSockets: 256, maxPerIp: 16, keepaliveMs: 1000, pingMs: 4000, idleMs: 10_000, helloMs: 5000,
    backlogBytes: 512 * 1024, compressAbove: 1024, ...options };
  const connections = new Set<Connection>();
  /** Per-seat replies by client sequence number, so a command resent after a reconnect runs once. */
  const replies = new Map<string, Map<number, Reply>>();
  const totals = { opened: 0, rejectedUpgrades: 0, messagesIn: 0, messagesOut: 0, bytesOut: 0, rawOut: 0,
    snapshots: 0, deltas: 0, duplicates: 0, closedSlow: 0, closedIdle: 0 };

  function write(connection: Connection, frame: Buffer) {
    if (connection.socket.destroyed) return;
    connection.socket.write(frame);
    totals.bytesOut += frame.length;
  }

  function send(connection: Connection, message: Record<string, unknown>) {
    if (connection.closing) return;
    const payload = Buffer.from(JSON.stringify(message));
    totals.messagesOut++; totals.rawOut += payload.length;
    if (connection.deflate && payload.length > settings.compressAbove) {
      const packed = deflateRawSync(payload, { level: 1, finishFlush: constants.Z_SYNC_FLUSH });
      write(connection, encodeFrame(1, packed.subarray(0, packed.length - 4), true));
    } else write(connection, encodeFrame(1, payload));
    if (connection.socket.writableLength > settings.backlogBytes) {
      totals.closedSlow++;
      close(connection, 1013, "Connection too slow; reconnect to resume");
    }
  }

  function close(connection: Connection, code: number, reason: string) {
    if (connection.closing) return;
    connection.closing = true;
    connections.delete(connection);
    const text = Buffer.from(reason.slice(0, 120));
    const body = Buffer.alloc(2 + text.length);
    body.writeUInt16BE(code, 0); text.copy(body, 2);
    write(connection, encodeFrame(8, body));
    connection.socket.end();
    setTimeout(() => connection.socket.destroy(), 1000).unref();
  }

  function fail(connection: Connection, error: unknown) {
    if (error instanceof SocketClose) return close(connection, error.code, error.message);
    if (error instanceof RoomError) {
      send(connection, { type: "error", status: error.status, ...error.body() });
      return close(connection, 4000 + error.status, error.message);
    }
    console.error(error);
    close(connection, 1011, "Multiplayer service error");
  }

  /** Seat view, or the delayed read-only spectator view (M-B3), typed alike for the delta encoder. */
  const look = (connection: Connection) => rooms.observe(connection.code, connection.token!) as AnyView as RoomView;

  function snapshot(connection: Connection) {
    const view = look(connection);
    connection.view = view;
    connection.rev++;
    connection.revision = rooms.revision(connection.code);
    connection.pushedAt = now();
    totals.snapshots++;
    send(connection, { type: "snapshot", rev: connection.rev, view });
    announce(connection, view);
  }

  /** Match completion and replay availability, sent once per match per connection. */
  function announce(connection: Connection, view: RoomView) {
    const match = view.match;
    if (!match?.frame.result || connection.resultFor === match.id) return;
    connection.resultFor = match.id;
    send(connection, { type: "result", match: match.id, tick: match.frame.tick, result: match.frame.result });
    send(connection, { type: "replay_ready", match: match.id, path: `/api/multiplayer/${connection.code}/replay` });
  }

  function push(connection: Connection, force = false) {
    if (!connection.token || connection.closing) return;
    try {
      const revision = rooms.revision(connection.code);
      const time = now();
      if (!force && revision === connection.revision && time - connection.pushedAt < settings.keepaliveMs) return;
      const view = look(connection);
      const delta = diffView(connection.view!, view);
      connection.view = view; connection.revision = revision; connection.pushedAt = time;
      if (delta) {
        totals.deltas++;
        send(connection, { type: "delta", base: connection.rev, rev: ++connection.rev, delta });
      }
      announce(connection, view);
    } catch (error) { fail(connection, error); }
  }

  function act(connection: Connection, input: Record<string, unknown>) {
    const seq = input.seq;
    if (!Number.isSafeInteger(seq) || (seq as number) < 0) throw new SocketClose(4400, "Actions need a numeric seq");
    if (!input.body || typeof input.body !== "object" || Array.isArray(input.body)) throw new SocketClose(4400, "Actions need a body");
    const key = connection.code + connection.token!;
    const cache = replies.get(key) ?? new Map<number, Reply>();
    replies.set(key, cache);
    const known = cache.get(seq as number);
    if (known) { totals.duplicates++; send(connection, { ...known, duplicate: true }); return; }
    let reply: Reply;
    try {
      const ack = rooms.act(connection.code, connection.token!, input.body as Record<string, unknown>);
      reply = { type: "ack", seq: seq as number, ...(ack ? { ack } : {}) };
    } catch (error) {
      if (!(error instanceof RoomError)) throw error;
      reply = { type: "reject", seq: seq as number, status: error.status, ...error.body() };
      // Rate limits are transient: let the same seq be retried later.
      if (error.status === 429 || error.status === 503) { send(connection, reply); return; }
    }
    cache.set(seq as number, reply);
    if (cache.size > replyCap) cache.delete(cache.keys().next().value!);
    send(connection, reply);
    // Everyone in the room sees the effect without waiting for the next pump.
    for (const other of connections) if (other.code === connection.code) push(other);
  }

  function receive(connection: Connection, input: Record<string, unknown>) {
    totals.messagesIn++;
    if (!connection.token) {
      if (input.type !== "hello" || typeof input.token !== "string" || !/^[\w-]{43}$/.test(input.token))
        throw new SocketClose(4400, "Send hello with a seat token first");
      connection.side = rooms.role(connection.code, input.token);
      connection.token = input.token;
      return snapshot(connection);
    }
    try { spend(windows, connection.ip + ":write", 1200); }
    catch (error) {
      if (error instanceof RoomError && input.type === "act" && Number.isSafeInteger(input.seq))
        return send(connection, { type: "reject", seq: input.seq, status: error.status, ...error.body() });
      throw error;
    }
    switch (input.type) {
      case "act": return act(connection, input);
      case "ping": return send(connection, { type: "pong", at: typeof input.at === "number" ? input.at : null, tick: connection.view?.match?.frame.tick ?? null });
      case "resync": return snapshot(connection);
      case "replay": {
        try { send(connection, { type: "replay", recording: rooms.replay(connection.code, connection.token) }); }
        catch (error) {
          if (!(error instanceof RoomError)) throw error;
          send(connection, { type: "error", status: error.status, ...error.body() });
        }
        return;
      }
      default: throw new SocketClose(4400, "Unknown message type");
    }
  }

  function refuse(socket: Duplex, status: number, message: string) {
    totals.rejectedUpgrades++;
    const body = JSON.stringify({ error: message });
    socket.end(`HTTP/1.1 ${status} ${status === 429 ? "Too Many Requests" : status === 403 ? "Forbidden" : status === 404 ? "Not Found"
      : status === 503 ? "Service Unavailable" : "Bad Request"}\r\nConnection: close\r\nContent-Type: application/json\r\n`
      + `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  }

  /** Handles `GET /api/multiplayer/{code}/socket` upgrades. Returns false for paths it does not own. */
  function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const path = (req.url ?? "/").split("?")[0];
    const route = /^\/api\/multiplayer\/([0-9A-F]{12})\/socket$/.exec(path);
    if (!route) return false;
    const ip = clientIp(req, settings.proxyHops);
    try {
      spend(windows, ip + ":socket", 120);
      checkOrigin(req.headers.origin, req.headers.host);
      const key = req.headers["sec-websocket-key"];
      if (req.method !== "GET" || req.headers.upgrade?.toLowerCase() !== "websocket"
        || !/\bupgrade\b/i.test(req.headers.connection ?? "") || req.headers["sec-websocket-version"] !== "13"
        || typeof key !== "string" || Buffer.from(key, "base64").length !== 16)
        throw new RoomError(400, "Invalid WebSocket handshake");
      if (connections.size >= settings.maxSockets) throw new RoomError(503, "All multiplayer connections are in use");
      if ([...connections].filter(item => item.ip === ip).length >= settings.maxPerIp)
        throw new RoomError(429, "Too many connections from this address");
      // A missing room is answered inside the WebSocket (close 4404), not with an HTTP 404: browsers only see
      // a failed upgrade as close 1006, so a client resuming into an expired room would retry forever.
      let gone = false;
      try { rooms.revision(route[1]); }
      catch (error) { if (error instanceof RoomError && error.status === 404) gone = true; else throw error; }
      const deflate = negotiateDeflate(req.headers["sec-websocket-extensions"] as string | undefined);
      const accept = createHash("sha1").update(key + acceptGuid).digest("base64");
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
        + `Sec-WebSocket-Accept: ${accept}\r\n`
        + (deflate ? "Sec-WebSocket-Extensions: permessage-deflate; server_no_context_takeover; client_no_context_takeover\r\n" : "")
        + "\r\n");
      const time = now();
      const connection: Connection = { socket, ip, code: route[1], deflate, reader: new FrameReader(deflate), rev: 0, revision: -1,
        pushedAt: 0, alive: time, pingedAt: time, opened: time, closing: false };
      connections.add(connection);
      totals.opened++;
      (socket as Duplex & { setNoDelay?: (on: boolean) => void }).setNoDelay?.(true);
      const onData = (chunk: Buffer) => {
        if (connection.closing) return;
        connection.alive = now();
        try {
          for (const message of connection.reader.push(chunk)) {
            if (message.opcode === 8) {
              const code = message.payload.length >= 2 ? message.payload.readUInt16BE(0) : 1000;
              return close(connection, code === 1005 || code < 1000 ? 1000 : code, "Closed");
            }
            if (message.opcode === 9) { write(connection, encodeFrame(10, message.payload)); continue; }
            if (message.opcode === 10) continue;
            receive(connection, decodeMessage(message));
            if (connection.closing) return;
          }
        } catch (error) { fail(connection, error); }
      };
      socket.on("data", onData);
      socket.on("error", () => { connections.delete(connection); socket.destroy(); });
      socket.on("close", () => { connections.delete(connection); connection.closing = true; });
      if (gone) { close(connection, 4404, "Room code expired or does not exist"); return true; }
      if (head.length) onData(head);
    } catch (error) {
      if (error instanceof RoomError) refuse(socket, error.status, error.message);
      else { console.error(error); refuse(socket, 400, "Invalid WebSocket handshake"); }
    }
    return true;
  }

  /** Called after every `rooms.pump()`: pushes deltas, pings, and enforces hello/idle deadlines. */
  function flush() {
    const time = now();
    for (const connection of [...connections]) {
      if (!connection.token) {
        if (time - connection.opened >= settings.helloMs) close(connection, 4408, "Send hello within 5 seconds");
        continue;
      }
      if (time - connection.alive >= settings.idleMs) { totals.closedIdle++; close(connection, 1001, "Connection timed out"); continue; }
      if (time - connection.pingedAt >= settings.pingMs) { connection.pingedAt = time; write(connection, encodeFrame(9, Buffer.alloc(0))); }
      // Only a live socket keeps its seat marked connected (view() refreshes `seen`).
      push(connection);
    }
    if (replies.size > 2 * settings.maxSockets) for (const [key] of replies) {
      try { rooms.revision(key.slice(0, 12)); } catch { replies.delete(key); }
    }
  }

  function stats() {
    return { sockets: connections.size, seats: [...connections].filter(connection => connection.token).length, ...totals };
  }

  function shutdown() {
    for (const connection of [...connections]) close(connection, 1001, "Server shutting down");
  }

  return { upgrade, flush, stats, shutdown };
}
