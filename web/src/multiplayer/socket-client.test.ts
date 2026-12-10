// @vitest-environment node
import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { Rooms, type RoomOptions } from "./rooms";
import { actTimeoutMessage, RoomSocket, socketUrl, type SocketStatus } from "./socket-client";
import { createOnlineSocket } from "./ws";

const servers: Server[] = [];
afterEach(() => { for (const server of servers.splice(0)) { server.closeAllConnections(); server.close(); } });

async function setup(enabled = true, options: RoomOptions = {}) {
  let now = 1_000_000;
  const rooms = new Rooms(() => now, "v5", options);
  const sockets = createOnlineSocket(rooms, new Map(), { now: () => now });
  const server = createServer((_, res) => { res.writeHead(404); res.end(); });
  server.on("upgrade", (req, socket, head) => {
    if (!enabled || !sockets.upgrade(req, socket, head)) socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  });
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const host = "127.0.0.1:" + (server.address() as { port: number }).port;
  return { rooms, sockets, host, tick: () => { now += 200; rooms.pump(); sockets.flush(); },
    age: (ms: number) => { now += ms; rooms.pump(); } };
}

const until = async (check: () => boolean, ms = 4000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("Timed out");
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

function watch(socket: (handlers: ConstructorParameters<typeof RoomSocket>[2]) => RoomSocket) {
  const seen = { statuses: [] as SocketStatus[], details: [] as (string | undefined)[], views: 0, latest: undefined as unknown, notices: [] as string[] };
  const room = socket({ view: view => { seen.views++; seen.latest = view; }, status: (status, detail) => { seen.statuses.push(status); seen.details.push(detail); },
    notice: message => seen.notices.push(message.type) });
  return { room, seen };
}

describe("browser WebSocket client", () => {
  it("keeps the authoritative view, acknowledges actions and resumes after a dropped connection", async () => {
    const { rooms, sockets, host, tick } = await setup();
    const blue = rooms.create(), red = rooms.join(blue.code);
    const { room, seen } = watch(handlers => new RoomSocket(blue, socketUrl(blue.code, { protocol: "http:", host }), handlers).start());
    await until(() => room.open);
    expect(seen.latest).toEqual(rooms.view(blue.code, blue.token));
    rooms.act(red.code, red.token, { type: "ready", ready: true });
    await room.act({ type: "ready", ready: true });
    await room.act({ type: "start" });
    const own = rooms.view(blue.code, blue.token).match!.frame.units.filter(unit => unit.side === "blue").map(unit => unit.id);
    const ack = await room.act({ type: "command", match: 1, action: { type: "order", ids: own, point: { x: 50, y: 50 } } });
    expect(ack).toMatchObject({ accepted: own, ignored: [] });
    for (let i = 0; i < 5; i++) tick();
    await until(() => JSON.stringify(seen.latest) === JSON.stringify(rooms.view(blue.code, blue.token)));

    // Drop every connection; an order issued meanwhile is delivered once after the resume.
    const commands = rooms.stats().commands;
    sockets.shutdown();
    await until(() => !room.open);
    const late = room.act({ type: "command", match: 1, action: { type: "order", ids: own, point: { x: 20, y: 20 } } });
    await until(() => room.open);
    expect(await late).toMatchObject({ accepted: own });
    expect(rooms.stats().commands).toBe(commands + 1);
    expect(room.resumes).toBe(1);
    expect(seen.statuses).toContain("reconnecting");
    await expect(room.act({ type: "start" })).rejects.toThrow(/Return to the lobby first/);
    room.stop();
  });

  it("falls back to polling when the server has no WebSocket transport", async () => {
    const { rooms, host } = await setup(false);
    const blue = rooms.create();
    const { seen } = watch(handlers => new RoomSocket(blue, socketUrl(blue.code, { protocol: "http:", host }), handlers).start());
    await until(() => seen.statuses.includes("fallback"));
    expect(seen.views).toBe(0);
  });

  it("stops without retrying when the seat is not valid", async () => {
    const { rooms, host } = await setup();
    const blue = rooms.create(), other = rooms.create();
    const { seen } = watch(handlers => new RoomSocket({ code: blue.code, token: other.token },
      socketUrl(blue.code, { protocol: "http:", host }), handlers).start());
    await until(() => seen.statuses.includes("closed"));
    expect(seen.statuses).not.toContain("reconnecting");
    expect(seen.details.at(-1)).toBe("seat");
  });

  it("ends in a terminal seat state, not endless reconnecting, when the room expires while disconnected", async () => {
    const { rooms, sockets, host, age } = await setup();
    const blue = rooms.create();
    const { room, seen } = watch(handlers => new RoomSocket(blue, socketUrl(blue.code, { protocol: "http:", host }), handlers).start());
    await until(() => room.open);
    sockets.shutdown();
    age(31 * 60_000); // past the 30-minute room lifetime
    await until(() => seen.statuses.at(-1) === "closed");
    expect(seen.details.at(-1)).toBe("seat");
    const attempts = seen.statuses.filter(status => status === "reconnecting").length;
    await new Promise(resolve => setTimeout(resolve, 600));
    expect(seen.statuses.filter(status => status === "reconnecting").length).toBe(attempts);
    expect(room.open).toBe(false);
  });

  it("warns that an unanswered order may already have been applied", async () => {
    type Fake = { readyState: number; sent: string[]; send(data: string): void; close(): void;
      onopen: ((event: unknown) => void) | null; onmessage: ((event: { data: unknown }) => void) | null;
      onclose: ((event: { code: number }) => void) | null; onerror: ((event: unknown) => void) | null };
    const fake: Fake = { readyState: 1, sent: [], send(data) { this.sent.push(data); }, close() {},
      onopen: null, onmessage: null, onclose: null, onerror: null };
    const room = new RoomSocket({ code: "ABCDEF012345", token: "t" }, "ws://example.invalid", { view: () => undefined, status: () => undefined },
      () => fake as never, 30).start();
    fake.onmessage!({ data: JSON.stringify({ type: "snapshot", rev: 1, view: {} }) });
    await expect(room.act({ type: "ready", ready: true })).rejects.toThrow(actTimeoutMessage);
    expect(actTimeoutMessage).toMatch(/may already have been applied/);
    expect(fake.sent.filter(data => JSON.parse(data).type === "act")).toHaveLength(1);
    room.stop();
  });

  it("measures the round trip with ping/pong (M-B3 connection indicator)", async () => {
    const { rooms, host } = await setup();
    const blue = rooms.create();
    const trips: number[] = [];
    const room = new RoomSocket(blue, socketUrl(blue.code, { protocol: "http:", host }),
      { view: () => undefined, status: () => undefined, rtt: ms => trips.push(ms) }).start();
    await until(() => room.open);
    room.ping(Date.now() - 40);
    await until(() => trips.length === 1);
    expect(trips[0]).toBeGreaterThanOrEqual(40);
    expect(trips[0]).toBeLessThan(4000);
    room.stop();
  });

  it("serves a spectator the delayed read-only view and refuses its actions (M-B3)", async () => {
    const { rooms, host, tick } = await setup(true, { seamless: true, spectatorDelayMs: 1000, cpuNow: () => 0 });
    const blue = rooms.create(), red = rooms.join(blue.code);
    for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    const watcher = rooms.spectate(blue.code);
    const { room, seen } = watch(handlers => new RoomSocket(watcher, socketUrl(blue.code, { protocol: "http:", host }), handlers).start());
    await until(() => room.open);
    for (let i = 0; i < 10; i++) { rooms.view(blue.code, blue.token); rooms.view(red.code, red.token); tick(); }
    await until(() => (seen.latest as { spectator?: { tick: number } }).spectator?.tick === rooms.watch(blue.code, watcher.token).spectator.tick);
    const view = seen.latest as { side: null; match: { frame: { tick: number } }; spectator: { tick: number } };
    expect(view.side).toBeNull();
    expect(view.match.frame.tick).toBe(rooms.view(blue.code, blue.token).match!.frame.tick - 5);
    await expect(room.act({ type: "ready", ready: false })).rejects.toThrow(/Spectators cannot give orders/);
    room.stop();
  });
});
