// @vitest-environment node
import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { Rooms } from "./rooms";
import { RoomSocket, socketUrl, type SocketStatus } from "./socket-client";
import { createOnlineSocket } from "./ws";

const servers: Server[] = [];
afterEach(() => { for (const server of servers.splice(0)) { server.closeAllConnections(); server.close(); } });

async function setup(enabled = true) {
  let now = 1_000_000;
  const rooms = new Rooms(() => now);
  const sockets = createOnlineSocket(rooms, new Map(), { now: () => now });
  const server = createServer((_, res) => { res.writeHead(404); res.end(); });
  server.on("upgrade", (req, socket, head) => {
    if (!enabled || !sockets.upgrade(req, socket, head)) socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  });
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const host = "127.0.0.1:" + (server.address() as { port: number }).port;
  return { rooms, sockets, host, tick: () => { now += 200; rooms.pump(); sockets.flush(); } };
}

const until = async (check: () => boolean, ms = 4000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("Timed out");
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

function watch(socket: (handlers: ConstructorParameters<typeof RoomSocket>[2]) => RoomSocket) {
  const seen = { statuses: [] as SocketStatus[], views: 0, latest: undefined as unknown, notices: [] as string[] };
  const room = socket({ view: view => { seen.views++; seen.latest = view; }, status: status => seen.statuses.push(status),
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
  });
});
