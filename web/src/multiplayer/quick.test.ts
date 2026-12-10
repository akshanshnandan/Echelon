// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Rooms } from "./rooms";
import { QuickMatch } from "./quick";
import { createOnlineHttp, type HttpOptions } from "./http";

const capped = { status: 429, detail: { reason: "rooms-per-client" } };
function caught(action: () => unknown) {
  try { action(); } catch (error) { return error; }
  throw Error("expected a refusal");
}

function queue(options = {}) {
  let now = 0;
  const rooms = new Rooms(() => now, "v5", options);
  const quick = new QuickMatch(rooms, () => now);
  return { rooms, quick, advance: (ms: number) => { now += ms; } };
}

describe("quick match", () => {
  it("pairs the two oldest players of a size into an ordinary lobby, older one hosting", () => {
    const { rooms, quick, advance } = queue();
    const first = quick.enqueue(8).ticket;
    advance(1000);
    const lone = quick.enqueue(4).ticket;
    expect(quick.poll(first)).toMatchObject({ status: "waiting", size: 8, waitingMs: 1000 });
    advance(1000);
    const second = quick.enqueue(8).ticket;
    const blue = quick.poll(first), red = quick.poll(second);
    expect(blue).toMatchObject({ status: "matched", side: "blue" });
    expect(red).toMatchObject({ status: "matched", side: "red" });
    if (blue.status !== "matched" || red.status !== "matched") throw Error("unmatched");
    expect(red.code).toBe(blue.code);
    // A normal room: both credentials work, the settings follow the queue, nobody is ready yet.
    const view = rooms.view(blue.code, blue.token);
    expect(view.settings.size).toBe(8);
    expect(view.seats.red?.army).toHaveLength(8);
    expect(view.seats.blue?.ready).toBe(false);
    expect(rooms.view(red.code, red.token).side).toBe("red");
    expect(quick.poll(lone).status).toBe("waiting");
    expect(quick.stats()).toMatchObject({ waiting: 1, queued: 3, matched: 2 });
  });

  it("never pairs a player who stopped polling", () => {
    const { quick, advance } = queue();
    const gone = quick.enqueue().ticket;
    advance(10_000);
    const fresh = quick.enqueue().ticket;
    expect(quick.poll(fresh).status).toBe("waiting");
    expect(() => quick.poll(gone)).toThrow(/expired/);
    expect(quick.stats().dropped).toBe(1);
  });

  it("forgets an uncollected match, and leaving takes a ticket out of the queue", () => {
    const { quick, advance } = queue();
    const a = quick.enqueue().ticket, b = quick.enqueue().ticket;
    advance(60_000);
    expect(() => quick.poll(a)).toThrow(/expired/);
    expect(() => quick.poll(b)).toThrow(/expired/);
    const c = quick.enqueue().ticket;
    quick.leave(c);
    const d = quick.enqueue().ticket;
    expect(quick.poll(d).status).toBe("waiting");
  });

  it("keeps players waiting while every room is in use, then pairs them", () => {
    // With limits on, rooms nobody polls are reaped after two minutes, which frees capacity.
    const { rooms, quick, advance } = queue({ limits: true });
    for (let i = 0; i < 32; i++) rooms.create();
    const a = quick.enqueue().ticket, b = quick.enqueue().ticket;
    expect(quick.poll(a)).toMatchObject({ status: "waiting", full: true });
    expect(quick.poll(b)).toMatchObject({ status: "waiting", full: true });
    for (let t = 0; t < 120_000; t += 5_000) {
      advance(5_000);
      rooms.pump();
      quick.poll(a);
      quick.poll(b);
    }
    expect(quick.poll(a)).toMatchObject({ status: "matched", side: "blue" });
    expect(quick.poll(b)).toMatchObject({ status: "matched", side: "red" });
  });

  it("gives one waiting ticket per known client, rejects bad sizes and caps the queue", () => {
    const { quick } = queue();
    expect(quick.enqueue(4, "1.2.3.4").ticket).toBe(quick.enqueue(4, "1.2.3.4").ticket);
    expect(() => quick.enqueue(25)).toThrow(/Invalid army size/);
    expect(() => quick.enqueue("4")).toThrow(/Invalid army size/);
    const small = new QuickMatch(new Rooms(), Date.now, { maxWaiting: 2 });
    small.enqueue(4); small.enqueue(8);
    expect(() => small.enqueue(15)).toThrow(/queue is full/);
  });

  // verifier-2 #525: quick rooms carried no client key, so two clients alternating tickets opened 10 more
  // rooms in 10 s past their caps. Quick rooms now count against both players.
  it("counts quick rooms against both players' rooms-per-client caps", () => {
    const { rooms, quick, advance } = queue({ limits: true, roomsPerClient: 2 });
    rooms.create("X"); rooms.create("X");
    expect(caught(() => rooms.create("X"))).toMatchObject(capped);
    let opened = 0;
    for (let t = 0; t < 10_000; t += 1000, advance(1000)) {
      for (const client of ["X", "Y"]) {
        try {
          const status = quick.poll(quick.enqueue(4, client).ticket);
          if (status.status === "matched" && status.side === "blue") opened++;
        } catch (error) { expect(error).toMatchObject(capped); }
      }
    }
    // X is refused at the door; Y has nobody to pair with, so it can never open a room through the queue.
    expect(opened).toBe(0);
    expect(rooms.stats().rooms).toBe(2);
    // Y and Z can play twice (each pairing counts against both), then both are at the cap like `create`.
    for (let round = 0; round < 2; round++) {
      const y = quick.enqueue(4, "Y").ticket;
      quick.enqueue(4, "Z");
      expect(quick.poll(y)).toMatchObject({ status: "matched" });
    }
    expect(caught(() => quick.enqueue(4, "Y"))).toMatchObject(capped);
    expect(caught(() => quick.enqueue(4, "Z"))).toMatchObject(capped);
    expect(rooms.stats().rooms).toBe(4);
    expect(() => rooms.create("Y")).toThrow(/open rooms/);
    // Reaping frees the slots of every client a room counted against.
    advance(130_000); rooms.pump();
    expect(rooms.create("Y").code).toMatch(/^[0-9A-F]{12}$/);
  });

  it("refuses a waiting player who reached the cap through `create` instead of pairing it", () => {
    const { rooms, quick } = queue({ limits: true, roomsPerClient: 1 });
    const x = quick.enqueue(4, "X").ticket;
    rooms.create("X");
    const y = quick.enqueue(4, "Y").ticket;
    expect(quick.poll(y)).toMatchObject({ status: "waiting" });
    expect(caught(() => quick.poll(x))).toMatchObject(capped);
    expect(() => quick.poll(x)).toThrow(/expired/);
    const z = quick.enqueue(4, "Z").ticket;
    expect(quick.poll(z)).toMatchObject({ status: "matched", side: "red" });
    expect(quick.poll(y)).toMatchObject({ status: "matched", side: "blue" });
  });
});

let server: Server | undefined;
afterEach(() => new Promise<void>(done => { server ? server.close(() => done()) : done(); server = undefined; }));

async function serve(rooms: Rooms, options: HttpOptions) {
  const online = createOnlineHttp(rooms, new Map(), options);
  server = createServer((req, res) => void online(req, res, (req.url ?? "/").split("?")[0]));
  await new Promise<void>(done => server!.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}/api/multiplayer/`;
  return async (method: string, path: string, init: { token?: string; body?: unknown; origin?: string } = {}) => {
    const response = await fetch(base + path, { method,
      headers: { ...(init.token ? { Authorization: "Bearer " + init.token } : {}), ...(init.origin ? { Origin: init.origin } : {}),
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
}

describe("quick match over HTTP", () => {
  it("is 404 unless the server enables matchmaking", async () => {
    const call = await serve(new Rooms(), {});
    expect((await call("POST", "quick", { body: {} })).status).toBe(404);
    expect((await call("GET", "quick")).status).toBe(404);
  });

  it("queues, polls with the ticket as a bearer credential, matches and leaves", async () => {
    const rooms = new Rooms();
    const call = await serve(rooms, { quick: new QuickMatch(rooms) });
    const a = await call("POST", "quick", { body: { size: 4 } });
    expect(a.status).toBe(201);
    expect(a.body.ticket).toMatch(/^[\w-]{43}$/);
    expect((await call("GET", "quick")).status).toBe(403);
    expect((await call("GET", "quick", { token: a.body.ticket })).body).toMatchObject({ status: "waiting", size: 4 });
    expect((await call("POST", "quick", { body: { size: 25 } })).status).toBe(400);
    expect((await call("POST", "quick", { body: {}, origin: "https://evil.example" })).status).toBe(403);
    const b = await call("POST", "quick", { body: {} });
    const matched = await call("GET", "quick", { token: b.body.ticket });
    expect(matched.body).toMatchObject({ status: "matched", side: "red" });
    const state = await call("GET", `${matched.body.code}/state`, { token: matched.body.token });
    expect(state.body).toMatchObject({ side: "red", code: matched.body.code });
    const c = await call("POST", "quick", { body: {} });
    expect((await call("DELETE", "quick", { token: c.body.ticket })).status).toBe(204);
    expect((await call("GET", "quick", { token: c.body.ticket })).status).toBe(404);
  });
});
