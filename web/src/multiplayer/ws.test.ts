// @vitest-environment node
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import { connect as tcp, type Socket } from "node:net";
import { constants, inflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { applyDelta, type ViewDelta } from "./delta";
import type { RoomView } from "./protocol";
import { Rooms } from "./rooms";
import { FrameReader, createOnlineSocket, encodeFrame, type SocketOptions } from "./ws";

type Message = Record<string, unknown> & { type: string };
type Client = {
  socket: Socket; status: number; headers: string;
  send(message: unknown): void; raw(frame: Buffer): void;
  next(type?: string): Promise<Message>; pending(): Message[]; closed: Promise<number>;
};

const servers: Server[] = [];
afterEach(() => { for (const server of servers.splice(0)) { server.closeAllConnections(); server.close(); } });

/** One clock for rooms and sockets; `tick` advances it and runs the server pump by hand. */
async function setup(options: SocketOptions = {}) {
  let now = 1_000_000;
  const rooms = new Rooms(() => now);
  const sockets = createOnlineSocket(rooms, new Map(), { now: () => now, ...options });
  const server = createServer((_, res) => { res.writeHead(404); res.end(); });
  server.on("upgrade", (req, socket, head) => {
    if (!sockets.upgrade(req, socket, head)) socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
  });
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const tick = (ms = 200) => { now += ms; rooms.pump(); sockets.flush(); };
  return { rooms, sockets, port, tick, advance: (ms: number) => { now += ms; } };
}

/** Minimal masked RFC 6455 client so the tests exercise the wire format itself. */
function client(port: number, code: string, headers: Record<string, string> = {}, path = `/api/multiplayer/${code}/socket`, pong = true) {
  return new Promise<Client>((resolve, reject) => {
    const socket = tcp(port, "127.0.0.1");
    let buffer = Buffer.alloc(0), upgraded = false, deflate = false, reader!: FrameReader;
    const queue: Message[] = [], waiters: ((message: Message) => void)[] = [];
    let closeCode = 0, closeDone!: (code: number) => void;
    const closed = new Promise<number>(done => { closeDone = done; });
    const self: Client = {
      socket, status: 0, headers: "",
      send: message => socket.write(encodeFrame(1, Buffer.from(JSON.stringify(message)), false, randomBytes(4))),
      raw: frame => socket.write(frame),
      next: async type => {
        for (;;) {
          const message = queue.length ? queue.shift()! : await new Promise<Message>((done, fail) => {
            const timer = setTimeout(() => {
              waiters.splice(waiters.indexOf(waiter), 1);
              fail(new Error("No message" + (type ? " " + type : "")));
            }, 4000);
            const waiter = (message: Message) => { clearTimeout(timer); done(message); };
            waiters.push(waiter);
          });
          if (!type || message.type === type) return message;
        }
      },
      pending: () => queue.splice(0),
      closed,
    };
    socket.on("data", chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!upgraded) {
        const end = buffer.indexOf("\r\n\r\n");
        if (end < 0) return;
        self.headers = buffer.subarray(0, end).toString();
        self.status = Number(self.headers.split(" ")[1]);
        buffer = buffer.subarray(end + 4);
        if (self.status !== 101) { resolve(self); return; }
        upgraded = true;
        deflate = /permessage-deflate/.test(self.headers);
        reader = new FrameReader(deflate, 16 * 1024 * 1024, false);
        resolve(self);
      }
      const data = buffer; buffer = Buffer.alloc(0);
      for (const frame of reader.push(data)) {
        if (frame.opcode === 8) { closeCode = frame.payload.readUInt16BE(0); closeDone(closeCode); continue; }
        if (frame.opcode === 9) { if (pong) socket.write(encodeFrame(10, frame.payload, false, randomBytes(4))); continue; }
        if (frame.opcode !== 1) continue;
        const text = frame.compressed ? inflateRawSync(Buffer.concat([frame.payload, Buffer.from([0, 0, 255, 255])]),
          { finishFlush: constants.Z_SYNC_FLUSH }) : frame.payload;
        const message = JSON.parse(text.toString()) as Message;
        const waiter = waiters.shift();
        if (waiter) waiter(message); else queue.push(message);
      }
    });
    socket.on("close", () => closeDone(closeCode || 1006));
    socket.on("error", reject);
    socket.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n`
      + `Sec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n`
      + Object.entries(headers).map(([key, value]) => `${key}: ${value}\r\n`).join("") + "\r\n");
  });
}

/** Keeps a client-side view in sync from snapshot + deltas, as the browser transport does. */
function tracker(socket: Client) {
  let view: RoomView | undefined, rev = 0;
  return {
    async take(message?: Message) {
      message ??= await socket.next();
      if (message.type === "snapshot") { view = message.view as RoomView; rev = message.rev as number; }
      if (message.type === "delta") {
        expect(message.base).toBe(rev);
        view = applyDelta(view!, message.delta as ViewDelta); rev = message.rev as number;
      }
      return message;
    },
    async until(type: string) {
      for (;;) { const message = await this.take(); if (message.type === type) return message; }
    },
    /** Applies everything that arrived within `ms`. */
    async drain(ms = 150) {
      await new Promise(resolve => setTimeout(resolve, ms));
      for (const message of socket.pending()) await this.take(message);
    },
    get view() { return view!; },
  };
}

async function lobby(port: number, rooms: Rooms) {
  const blue = rooms.create(), red = rooms.join(blue.code);
  const a = await client(port, blue.code), b = await client(port, red.code);
  a.send({ type: "hello", token: blue.token });
  b.send({ type: "hello", token: red.token });
  return { blue, red, a, b };
}

describe("multiplayer WebSocket transport", () => {
  it("authenticates with hello, then pushes the same per-seat view as polling", async () => {
    const { rooms, port, tick } = await setup();
    const { blue, red, a, b } = await lobby(port, rooms);
    const ta = tracker(a), tb = tracker(b);
    expect((await ta.take()).type).toBe("snapshot");
    expect((await tb.take()).type).toBe("snapshot");
    expect(ta.view).toEqual(rooms.view(blue.code, blue.token));
    a.send({ type: "act", seq: 1, body: { type: "settings", size: 8, map: "orchard" } });
    expect(await ta.until("ack")).toEqual({ type: "ack", seq: 1 });
    for (const [socket, track] of [[a, ta], [b, tb]] as const) {
      socket.send({ type: "act", seq: 2, body: { type: "ready", ready: true } });
      await track.until("ack");
    }
    a.send({ type: "act", seq: 3, body: { type: "start" } });
    await ta.until("ack");
    const own = rooms.view(blue.code, blue.token).match!.frame.units.filter(unit => unit.side === "blue").map(unit => unit.id);
    a.send({ type: "act", seq: 4, body: { type: "command", match: 1, action: { type: "order", ids: own, point: { x: 40, y: 40 } } } });
    expect(await ta.until("ack")).toMatchObject({ seq: 4, ack: { accepted: own, ignored: [] } });
    for (let i = 0; i < 10; i++) tick();
    // Drain to the latest state, then compare with what the HTTP state endpoint would return.
    await tb.drain(300);
    expect(tb.view).toEqual(rooms.view(red.code, red.token));
    await ta.drain(50);
    expect(ta.view).toEqual(rooms.view(blue.code, blue.token));
    expect(JSON.stringify(tb.view)).not.toContain("\"orders\":[{\"type\":\"move\"");
  }, 30_000);

  it("isolates rooms and requires a seat token of that room", async () => {
    const { rooms, port } = await setup();
    const one = rooms.create(), two = rooms.create();
    const wrongRoom = await client(port, one.code);
    wrongRoom.send({ type: "hello", token: two.token });
    expect(await wrongRoom.next("error")).toMatchObject({ status: 403 });
    expect(await wrongRoom.closed).toBe(4403);
    const noHello = await client(port, one.code);
    noHello.send({ type: "act", seq: 1, body: { type: "ready", ready: true } });
    expect(await noHello.closed).toBe(4400);
    // A missing room closes inside the socket (4404) so browsers, which see a refused upgrade only as 1006,
    // can tell "room gone" from "network down" and stop reconnecting.
    const missing = await client(port, "000000000000");
    expect(missing.status).toBe(101);
    expect(await missing.closed).toBe(4404);
  }, 30_000);

  it("rejects cross-site upgrades, bad handshakes, oversized and unmasked frames", async () => {
    const { rooms, port } = await setup();
    const room = rooms.create();
    expect((await client(port, room.code, { Origin: "https://evil.example" })).status).toBe(403);
    expect((await client(port, room.code, {}, "/api/multiplayer/" + room.code + "/sockets")).status).toBe(404);
    const big = await client(port, room.code);
    big.raw(encodeFrame(1, Buffer.alloc(5000, 32), false, randomBytes(4)));
    expect(await big.closed).toBe(1009);
    const bare = await client(port, room.code);
    bare.raw(encodeFrame(1, Buffer.from("{}")));
    expect(await bare.closed).toBe(1002);
    const binary = await client(port, room.code);
    binary.raw(encodeFrame(2, Buffer.from("{}"), false, randomBytes(4)));
    expect(await binary.closed).toBe(1003);
  }, 30_000);

  it("explains rejected orders and runs a resent command only once after reconnecting", async () => {
    const { rooms, port } = await setup();
    const blue = rooms.create(), red = rooms.join(blue.code);
    for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    const frame = rooms.view(blue.code, blue.token).match!.frame;
    const infantry = frame.units.filter(unit => unit.side === "blue" && unit.kind !== "heavy" && unit.kind !== "light").map(unit => unit.id);
    const enemy = frame.units.find(unit => unit.side === "red")!.id;
    const first = await client(port, blue.code);
    first.send({ type: "hello", token: blue.token });
    await first.next("snapshot");
    first.send({ type: "act", seq: 7, body: { type: "command", match: 1, action: { type: "charge", ids: infantry, target: enemy } } });
    expect(await first.next("reject")).toMatchObject({ seq: 7, status: 422, reason: "none_eligible",
      refused: infantry.map(id => ({ id, reason: "not_cavalry" })) });
    first.send({ type: "act", seq: 8, body: { type: "command", match: 1, action: { type: "order", ids: infantry, point: { x: 30, y: 30 } } } });
    const ack = await first.next("ack");
    first.socket.destroy();
    const count = () => rooms.stats().commands;
    const before = count();
    const second = await client(port, blue.code);
    second.send({ type: "hello", token: blue.token });
    await second.next("snapshot");
    second.send({ type: "act", seq: 8, body: { type: "command", match: 1, action: { type: "order", ids: infantry, point: { x: 30, y: 30 } } } });
    expect(await second.next("ack")).toEqual({ ...ack, duplicate: true });
    expect(count()).toBe(before);
  }, 30_000);

  it("closes sockets that never say hello or stop answering pings", async () => {
    const { rooms, port, tick, sockets } = await setup();
    const blue = rooms.create();
    const silent = await client(port, blue.code);
    tick(5000);
    expect(await silent.closed).toBe(4408);
    const deaf = await client(port, blue.code, {}, undefined, false);
    deaf.send({ type: "hello", token: blue.token });
    await deaf.next("snapshot");
    for (let i = 0; i < 3; i++) { tick(4000); await new Promise(resolve => setTimeout(resolve, 20)); }
    expect(await deaf.closed).toBe(1001);
    expect(sockets.stats()).toMatchObject({ sockets: 0, closedIdle: 1 });
  }, 30_000);

  it("keeps a live socket's seat connected and announces the result and replay", async () => {
    const { rooms, port, tick, sockets } = await setup({ idleMs: 1e12 });
    const blue = rooms.create(), red = rooms.join(blue.code);
    const a = await client(port, blue.code);
    a.send({ type: "hello", token: blue.token });
    await a.next("snapshot");
    // The red seat only polls once; after 10 s it shows as disconnected while blue's socket keeps it live.
    rooms.view(red.code, red.token);
    for (let i = 0; i < 12; i++) { tick(1000); await new Promise(resolve => setTimeout(resolve, 20)); }
    const seats = rooms.view(red.code, red.token).seats;
    expect(seats.blue!.connected).toBe(true);
    for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    const own = rooms.view(blue.code, blue.token).match!.frame.units;
    for (const side of ["blue", "red"] as const) {
      const target = own.find(unit => unit.side !== side)!;
      rooms.act(blue.code, side === "blue" ? blue.token : red.token, { type: "command", match: 1,
        action: { type: "order", ids: own.filter(unit => unit.side === side).map(unit => unit.id), point: { x: target.x, y: target.y } } });
    }
    for (let i = 0; i < 2500 && !rooms.view(red.code, red.token).match!.frame.result; i++) { tick(); if (i % 50 === 0) await new Promise(resolve => setTimeout(resolve, 1)); }
    const result = await a.next("result");
    expect(result).toMatchObject({ match: 1, result: rooms.view(blue.code, blue.token).match!.frame.result });
    expect(await a.next("replay_ready")).toMatchObject({ match: 1, path: `/api/multiplayer/${blue.code}/replay` });
    a.send({ type: "replay" });
    const replay = await a.next("replay");
    expect((replay.recording as { version: string }).version).toBe("field-v5-online-v1");
    expect(sockets.stats().deltas).toBeGreaterThan(10);
  }, 120_000);

  it("negotiates permessage-deflate and compresses large messages", async () => {
    const { rooms, port, sockets } = await setup();
    const blue = rooms.create(), red = rooms.join(blue.code);
    for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    const a = await client(port, blue.code, { "Sec-WebSocket-Extensions": "permessage-deflate; client_max_window_bits" });
    expect(a.headers).toMatch(/permessage-deflate; server_no_context_takeover; client_no_context_takeover/);
    a.send({ type: "hello", token: blue.token });
    const snapshot = await a.next("snapshot");
    expect(snapshot.view).toEqual(rooms.view(blue.code, blue.token));
    const stats = sockets.stats();
    expect(stats.bytesOut).toBeLessThan(stats.rawOut / 2);
  });

  it("interoperates with the platform WebSocket client", async () => {
    const { rooms, port } = await setup();
    const blue = rooms.create();
    const socket = new WebSocket(`ws://127.0.0.1:${port}/api/multiplayer/${blue.code}/socket`);
    const messages: Message[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => socket.send(JSON.stringify({ type: "hello", token: blue.token }));
      socket.onmessage = event => {
        messages.push(JSON.parse(String(event.data)));
        if (messages.length === 1) socket.send(JSON.stringify({ type: "ping", at: 5 }));
        if (messages.length === 2) resolve();
      };
      socket.onerror = () => reject(new Error("socket error"));
    });
    expect(messages.map(message => message.type)).toEqual(["snapshot", "pong"]);
    expect(messages[1]).toMatchObject({ at: 5 });
    socket.close();
  });
});
