// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Rooms, type RoomOptions } from "./rooms";
import { QuickMatch } from "./quick";
import { createOnlineHttp } from "./http";

const listing: RoomOptions = { seamless: true, listing: true, spectatorDelayMs: 2000, cpuNow: () => 0 };

/** Two quick-match players in a running battle; `advance` pumps in 200 ms steps while both seats poll. */
function battle(options: RoomOptions = listing) {
  let now = 0;
  const rooms = new Rooms(() => now, "v5", options);
  const quick = new QuickMatch(rooms, () => now);
  const a = quick.enqueue().ticket, b = quick.enqueue().ticket;
  const blue = quick.poll(a), red = quick.poll(b);
  if (blue.status !== "matched" || red.status !== "matched") throw Error("unmatched");
  for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
  const advance = (ms: number) => {
    for (let t = 0; t < ms; t += 200) { now += 200; for (const seat of [blue, red]) rooms.view(seat.code, seat.token); rooms.pump(); }
  };
  const start = () => rooms.act(blue.code, blue.token, { type: "start" });
  /** Sends both armies at each other and runs the live battle to its result. */
  const finish = (each = () => {}) => {
    rooms.act(blue.code, blue.token, { type: "command", match: 1, action: { type: "order", ids: [0, 1, 2, 3], point: { x: 54, y: 32 } } });
    rooms.act(red.code, red.token, { type: "command", match: 1, action: { type: "order", ids: [4, 5, 6, 7], point: { x: 54, y: 32 } } });
    for (let guard = 0; !rooms.view(blue.code, blue.token).match!.frame.result && guard < 4000; guard++) { advance(200); each(); }
    expect(rooms.view(blue.code, blue.token).match!.frame.result).toBeTruthy();
  };
  return { rooms, blue, red, start, advance, finish, time: () => now, tick: (ms: number) => { now += ms; } };
}

describe("public battle list", () => {
  it("is off unless the server enables listing with seamless rooms", () => {
    for (const options of [{}, { listing: true }, { seamless: true }] as RoomOptions[]) {
      const { rooms, blue, start } = battle({ ...options, cpuNow: () => 0 });
      start();
      expect(rooms.listing).toBe(false);
      expect(() => rooms.list()).toThrow(/Unknown multiplayer endpoint/);
      expect(() => rooms.act(blue.code, blue.token, { type: "listing", listed: true })).toThrow(/Unknown room action/);
      expect(rooms.view(blue.code, blue.token).room?.listed).toBeUndefined();
    }
  });

  it("shows running quick-match battles with only what a spectator could see", () => {
    const { rooms, blue, start, advance } = battle();
    expect(rooms.list()).toEqual([]);
    expect(rooms.view(blue.code, blue.token).room?.listed).toBe(true);
    start();
    advance(1000);
    advance(24_000);
    const [row] = rooms.list();
    expect(row).toEqual({ code: blue.code, size: 4, map: "crossroads", spectators: 0, maxSpectators: 4, startedAgoS: 20 });
    const json = JSON.stringify(rooms.list());
    for (const hidden of ["tick", "result", "army", "token", "winner"]) expect(json).not.toContain(hidden);
  });

  it("hides rooms made with a code until the host lists them, and lets the host unlist", () => {
    const rooms = new Rooms(() => 0, "v5", listing);
    const blue = rooms.create(), red = rooms.join(blue.code);
    expect(() => rooms.act(red.code, red.token, { type: "listing", listed: true })).toThrow(/Only the host/);
    expect(() => rooms.act(blue.code, blue.token, { type: "listing", listed: "yes" })).toThrow(/Invalid listing/);
    for (const seat of [blue, red]) rooms.act(seat.code, seat.token, { type: "ready", ready: true });
    rooms.act(blue.code, blue.token, { type: "start" });
    expect(rooms.list()).toEqual([]);
    rooms.act(blue.code, blue.token, { type: "listing", listed: true });
    expect(rooms.list().map(row => row.code)).toEqual([blue.code]);
    expect(rooms.view(red.code, red.token).room?.listed).toBe(true);
    rooms.act(blue.code, blue.token, { type: "listing", listed: false });
    expect(rooms.list()).toEqual([]);
    expect(rooms.view(red.code, red.token).room?.listed).toBeUndefined();
  });

  it("keeps a battle listed until spectators could see its result, even after a return to the lobby", () => {
    const { rooms, blue, start, advance, finish } = battle();
    start();
    finish();
    // The live result is in; spectators are still 2 s behind, so the list must not drop the room yet.
    advance(1000);
    expect(rooms.list().map(row => row.code)).toEqual([blue.code]);
    rooms.act(blue.code, blue.token, { type: "lobby" });
    advance(400);
    expect(rooms.list().map(row => row.code)).toEqual([blue.code]);
    advance(1000);
    expect(rooms.list()).toEqual([]);
  });

  it("follows a spectator's delayed feed when someone is watching", () => {
    const { rooms, blue, start, advance, finish } = battle();
    const watcher = rooms.spectate(blue.code);
    start();
    finish(() => rooms.watch(blue.code, watcher.token));
    expect(rooms.watch(blue.code, watcher.token).match!.frame.result).toBeFalsy();
    expect(rooms.list()).toMatchObject([{ code: blue.code, spectators: 1 }]);
    for (let i = 0; i < 50 && !rooms.watch(blue.code, watcher.token).match?.frame.result; i++) advance(200);
    expect(rooms.watch(blue.code, watcher.token).match!.frame.result).toBeTruthy();
    advance(1000);
    expect(rooms.list()).toEqual([]);
  });

  it("is built at most once per second", () => {
    const { rooms, start, advance, tick } = battle();
    expect(rooms.list()).toEqual([]);
    start();
    expect(rooms.list()).toEqual([]);
    tick(999);
    expect(rooms.list()).toEqual([]);
    advance(200);
    expect(rooms.list()).toHaveLength(1);
  });
});

let server: Server | undefined;
afterEach(() => new Promise<void>(done => { server ? server.close(() => done()) : done(); server = undefined; }));

async function get(rooms: Rooms, path: string) {
  const online = createOnlineHttp(rooms, new Map(), {});
  server = createServer((req, res) => void online(req, res, (req.url ?? "/").split("?")[0]));
  await new Promise<void>(done => server!.listen(0, "127.0.0.1", done));
  const response = await fetch(`http://127.0.0.1:${(server!.address() as AddressInfo).port}/api/multiplayer/${path}`);
  return { status: response.status, body: await response.json() };
}

describe("public battle list over HTTP", () => {
  it("is 404 when off", async () => {
    expect((await get(new Rooms(), "rooms")).status).toBe(404);
  });

  it("returns the rooms without credentials", async () => {
    const { rooms, start, advance } = battle({ ...listing, cpuNow: () => 0 });
    start();
    advance(1000);
    const response = await get(rooms, "rooms");
    expect(response.status).toBe(200);
    expect(response.body.rooms).toHaveLength(1);
    expect(Object.keys(response.body.rooms[0]).sort()).toEqual(["code", "map", "maxSpectators", "size", "spectators", "startedAgoS"]);
  });
});
