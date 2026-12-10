// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Rooms } from "./rooms";
import { createOnlineHttp } from "./http";

let server: Server | undefined;
afterEach(() => new Promise<void>(done => { server ? server.close(() => done()) : done(); server = undefined; }));

async function serve(rooms: Rooms) {
  const online = createOnlineHttp(rooms);
  server = createServer((req, res) => void online(req, res, (req.url ?? "/").split("?")[0]));
  await new Promise<void>(done => server!.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}/api/multiplayer/`;
  return async (path: string, init: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const response = await fetch(base + path, { method: init.body === undefined ? "GET" : "POST",
      headers: { ...(init.token ? { Authorization: "Bearer " + init.token } : {}),
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }), ...init.headers },
      body: init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body) });
    return { status: response.status, body: await response.json() };
  };
}

describe("multiplayer HTTP polling transport", () => {
  it("creates, joins, validates requests and keeps rooms isolated", async () => {
    const call = await serve(new Rooms());
    const blue = (await call("create", { body: {} })).body, other = (await call("create", { body: {} })).body;
    expect(blue.code).toMatch(/^[0-9A-F]{12}$/);
    expect(blue.token).toMatch(/^[\w-]{43}$/);
    const red = await call("join", { body: { code: blue.code } });
    expect(red.status).toBe(200);
    expect((await call("join", { body: { code: blue.code } })).status).toBe(409);
    expect((await call("join", { body: { code: "nope" } })).status).toBe(400);
    expect((await call(blue.code + "/state")).status).toBe(403);
    expect((await call(blue.code + "/state", { token: other.token })).body.error).toMatch(/does not hold a seat/);
    expect((await call(blue.code + "/state", { token: red.body.token })).body.side).toBe("red");
    expect((await call(blue.code + "/action", { token: blue.token, body: "[1]" })).status).toBe(400);
    expect((await call(blue.code + "/action", { token: blue.token, body: { type: "ready" },
      headers: { "Content-Type": "text/plain" } })).status).toBe(415);
    expect((await call(blue.code + "/action", { token: blue.token, body: { type: "x", pad: "y".repeat(5000) } })).status).toBe(413);
    expect((await call(blue.code + "/action", { token: blue.token, body: { type: "ready", ready: true },
      headers: { Origin: "https://evil.example" } })).status).toBe(403);
    expect((await call(blue.code + "/replay", { token: blue.token })).status).toBe(409);
    expect((await call("000000000000/state", { token: blue.token })).status).toBe(404);
  });

  it("offers spectator credentials only on seamless servers", async () => {
    const off = await serve(new Rooms());
    const room = (await off("create", { body: {} })).body;
    expect(await off("spectate", { body: { code: room.code } })).toMatchObject({ status: 404, body: { error: "Unknown multiplayer endpoint" } });
    await new Promise<void>(done => server!.close(() => done()));
    const on = await serve(new Rooms(Date.now, "v5", { seamless: true }));
    const host = (await on("create", { body: {} })).body;
    const watcher = await on("spectate", { body: { code: host.code } });
    expect(watcher).toMatchObject({ status: 200, body: { code: host.code, role: "spectator" } });
    expect((await on(host.code + "/state", { token: watcher.body.token })).body).toMatchObject({ side: null, match: null });
    expect(await on(host.code + "/action", { token: watcher.body.token, body: { type: "ready", ready: true } }))
      .toMatchObject({ status: 403, body: { error: "Spectators cannot give orders" } });
    expect((await on("spectate", { body: { code: "nope" } })).status).toBe(400);
  });

  it("resumes a seat from any client holding the token and pauses while everyone is away", async () => {
    let now = 1_000_000;
    const rooms = new Rooms(() => now);
    const call = await serve(rooms);
    const blue = (await call("create", { body: {} })).body;
    const red = (await call("join", { body: { code: blue.code } })).body;
    for (const seat of [blue, red]) await call(blue.code + "/action", { token: seat.token, body: { type: "ready", ready: true } });
    const started = await call(blue.code + "/action", { token: blue.token, body: { type: "start" } });
    expect(started.body.match.id).toBe(1);
    now += 200; rooms.pump();
    const tick = (await call(blue.code + "/state", { token: blue.token })).body.match.frame.tick;
    expect(tick).toBe(1);
    now += 11_000; rooms.pump(); now += 30_000; rooms.pump();
    // A brand-new client (fresh tab, new process) presenting the saved token takes the seat back.
    const resumed = await call(blue.code + "/state", { token: red.token });
    expect(resumed.body.side).toBe("red");
    expect(resumed.body.match.frame.tick).toBe(tick);
    expect(resumed.body.seats.blue.connected).toBe(false);
    now += 200; rooms.pump();
    expect((await call(blue.code + "/state", { token: red.token })).body.match.frame.tick).toBe(tick + 1);
    const stale = await call(blue.code + "/action", { token: red.token, body: { type: "command", match: 7, action: { type: "hold", ids: [4] } } });
    expect(stale.status).toBe(409);
  });
});
