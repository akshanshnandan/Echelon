// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Rooms } from "./rooms";
import { QuickMatch } from "./quick";
import { clientIp, createOnlineHttp, type HttpOptions, type ProxyProbe } from "./http";

const request = (peer: string | undefined, forwarded?: string | string[]) =>
  ({ socket: { remoteAddress: peer }, headers: forwarded === undefined ? {} : { "x-forwarded-for": forwarded } }) as unknown as IncomingMessage;

describe("clientIp", () => {
  it("uses the socket peer and ignores X-Forwarded-For unless proxies are trusted", () => {
    expect(clientIp(request("10.0.0.9", "1.2.3.4"))).toBe("10.0.0.9");
    expect(clientIp(request("10.0.0.9", "1.2.3.4"), 0)).toBe("10.0.0.9");
    expect(clientIp(request(undefined))).toBe("");
  });

  it("takes the entry the outermost trusted proxy saw, never the client-supplied ones", () => {
    // The client forged "6.6.6.6"; the one trusted proxy appended the real peer 1.2.3.4.
    expect(clientIp(request("10.0.0.9", "6.6.6.6, 1.2.3.4"), 1)).toBe("1.2.3.4");
    // Two trusted proxies: the outer one saw 1.2.3.4, the inner one appended the outer proxy's address.
    expect(clientIp(request("10.0.0.9", "6.6.6.6, 1.2.3.4, 10.0.0.5"), 2)).toBe("1.2.3.4");
    expect(clientIp(request("10.0.0.9", ["6.6.6.6", "2001:db8::7"]), 1)).toBe("2001:db8::7");
  });

  it("falls back to the socket peer for a missing, short or malformed header", () => {
    expect(clientIp(request("10.0.0.9"), 1)).toBe("10.0.0.9");
    expect(clientIp(request("10.0.0.9", "1.2.3.4"), 2)).toBe("10.0.0.9");
    expect(clientIp(request("10.0.0.9", "1.2.3.4, <script>"), 1)).toBe("10.0.0.9");
    expect(clientIp(request("10.0.0.9", "1.2.3.4, "), 1)).toBe("10.0.0.9");
  });
});

describe("abandoned-room reaping", () => {
  const setup = (limits: boolean) => {
    let now = 0;
    const rooms = new Rooms(() => now, "v5", { limits });
    return { rooms, advance: (ms: number) => { now += ms; rooms.pump(); } };
  };

  it("is off by default: a silent room lives for 30 minutes, as before", () => {
    const { rooms, advance } = setup(false);
    const host = rooms.create();
    advance(29 * 60_000);
    expect(rooms.view(host.code, host.token).code).toBe(host.code);
    expect("reaped" in rooms.stats()).toBe(false);
  });

  it("closes a lobby or battle once no seat has polled for 2 minutes", () => {
    const { rooms, advance } = setup(true);
    const lobby = rooms.create();
    const fight = rooms.create(), guest = rooms.join(fight.code);
    for (const seat of [fight, guest]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(fight.code, fight.token, { type: "start" });
    advance(119_000);
    expect(rooms.stats().rooms).toBe(2);
    advance(1_000);
    expect(rooms.stats()).toMatchObject({ rooms: 0, reaped: 2 });
    expect(() => rooms.view(lobby.code, lobby.token)).toThrow(/expired or does not exist/);
  });

  it("keeps a room while one seat still polls, and spectators don't keep it", () => {
    let now = 0;
    const rooms = new Rooms(() => now, "v5", { limits: true, seamless: true });
    const host = rooms.create(), guest = rooms.join(host.code);
    const watcher = rooms.spectate(host.code);
    for (let t = 0; t < 300_000; t += 10_000) { now += 10_000; rooms.view(host.code, host.token); rooms.watch(host.code, watcher.token); rooms.pump(); }
    expect(rooms.view(guest.code, guest.token).seats.blue?.connected).toBe(true);
    for (let t = 0; t < 120_000; t += 10_000) { now += 10_000; rooms.watch(host.code, watcher.token); rooms.pump(); }
    expect(rooms.stats().rooms).toBe(0);
  });
});

describe("rooms per client", () => {
  it("caps the open rooms one known client holds, and a reaped room frees a slot", () => {
    let now = 0;
    const rooms = new Rooms(() => now, "v5", { limits: true });
    rooms.create("1.2.3.4"); rooms.create("1.2.3.4");
    expect(() => rooms.create("1.2.3.4")).toThrow(/already have 2 open rooms/);
    try { rooms.create("1.2.3.4"); } catch (error) { expect((error as { status: number }).status).toBe(429); }
    expect(rooms.create("5.6.7.8").code).toMatch(/^[0-9A-F]{12}$/);
    // Unknown clients (no trusted proxy hops) are never capped.
    for (let i = 0; i < 5; i++) rooms.create();
    now += 120_000; rooms.pump();
    expect(rooms.create("1.2.3.4").code).toMatch(/^[0-9A-F]{12}$/);
  });

  it("is off without the limits flag", () => {
    const rooms = new Rooms(Date.now, "v5", { roomsPerClient: 1 });
    rooms.create("1.2.3.4");
    expect(rooms.create("1.2.3.4").code).toMatch(/^[0-9A-F]{12}$/);
  });
});

let server: Server | undefined;
afterEach(() => new Promise<void>(done => { server ? server.close(() => done()) : done(); server = undefined; }));

async function serve(rooms: Rooms, options: HttpOptions) {
  const online = createOnlineHttp(rooms, new Map(), options);
  server = createServer((req, res) => void online(req, res, (req.url ?? "/").split("?")[0]));
  await new Promise<void>(done => server!.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}/api/multiplayer/`;
  return async (forwarded?: string, path = "create") => {
    const response = await fetch(base + path, { method: "POST",
      headers: { "Content-Type": "application/json", ...(forwarded ? { "X-Forwarded-For": forwarded } : {}) }, body: "{}" });
    return { status: response.status, body: await response.json() };
  };
}

describe("HTTP create with limits", () => {
  it("caps by the forwarded client behind a trusted proxy", async () => {
    const rooms = new Rooms(Date.now, "v5", { limits: true });
    const create = await serve(rooms, { proxyHops: 1, identifiesClients: true, quick: new QuickMatch(rooms) });
    expect((await create("6.6.6.6, 1.2.3.4")).status).toBe(201);
    expect((await create("7.7.7.7, 1.2.3.4")).status).toBe(201);
    expect(await create("8.8.8.8, 1.2.3.4")).toMatchObject({ status: 429, body: { reason: "rooms-per-client" } });
    // verifier-2 #525: the quick-match queue applies the same cap.
    expect(await create("8.8.8.8, 1.2.3.4", "quick")).toMatchObject({ status: 429, body: { reason: "rooms-per-client" } });
    expect((await create("1.2.3.4, 5.6.7.8")).status).toBe(201);
  });

  it("does not cap when clients can't be told apart (every player may share the proxy's address)", async () => {
    const create = await serve(new Rooms(Date.now, "v5", { limits: true }), {});
    for (let i = 0; i < 4; i++) expect((await create()).status).toBe(201);
  });

  it("reports how the client key was derived for a limited number of creates (staging probe)", async () => {
    const lines: ProxyProbe[] = [];
    const create = await serve(new Rooms(), { proxyHops: 1, identifiesClients: true, probe: line => lines.push(line), probeLimit: 2 });
    await create("198.51.100.23, 1.2.3.4");
    await create();
    await create("5.6.7.8");
    expect(lines).toEqual([
      { peer: expect.stringMatching(/127\.0\.0\.1/), forwarded: ["198.51.100.23", "1.2.3.4"], hops: 1, key: "1.2.3.4" },
      { peer: expect.stringMatching(/127\.0\.0\.1/), forwarded: [], hops: 1, key: expect.stringMatching(/127\.0\.0\.1/) }]);
  });
});
