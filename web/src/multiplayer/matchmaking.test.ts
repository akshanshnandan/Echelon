// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { listedRooms, quickAvailable, quickLabel, QuickSearch, roomLabel } from "./matchmaking";

type Call = { url: string; init?: RequestInit };
/** A fetch that answers from a queue of [status, body] and records every request. */
function fakeFetch(answers: [number, unknown][]) {
  const calls: Call[] = [];
  const fetcher = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const [status, body] = answers.shift() ?? [500, { error: "no answer" }];
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  };
  return { fetcher, calls };
}
const auth = (call: Call) => (call.init?.headers as Record<string, string> | undefined)?.Authorization;

afterEach(() => { vi.useRealTimers(); });

describe("matchmaking client", () => {
  it("detects the queue and the battle list from the server's answers", async () => {
    expect(await quickAvailable(fakeFetch([[403, { error: "A quick-match ticket is required" }]]).fetcher)).toBe(true);
    expect(await quickAvailable(fakeFetch([[404, { error: "Unknown multiplayer endpoint" }]]).fetcher)).toBe(false);
    expect(await quickAvailable(async () => { throw Error("offline"); })).toBe(false);
    const row = { code: "ABCDEF012345", size: 8, map: "orchard", spectators: 1, maxSpectators: 4, startedAgoS: 190 };
    expect(await listedRooms(fakeFetch([[200, { rooms: [row] }]]).fetcher)).toEqual([row]);
    expect(await listedRooms(fakeFetch([[404, { error: "Unknown multiplayer endpoint" }]]).fetcher)).toBeNull();
  });

  it("releases every response body it does not read, so the page can go network-idle", async () => {
    vi.useFakeTimers();
    const responses: Response[] = [];
    const answering = (answers: [number, unknown][]) => async () => {
      const [status, body] = answers.shift() ?? [500, { error: "no answer" }];
      const response = new Response(JSON.stringify(body), { status });
      responses.push(response);
      return response;
    };
    await quickAvailable(answering([[403, { error: "A quick-match ticket is required" }]]));
    await quickAvailable(answering([[404, { error: "Unknown multiplayer endpoint" }]]));
    await listedRooms(answering([[404, { error: "Unknown multiplayer endpoint" }]]));
    await new QuickSearch(4, { waiting: () => {}, matched: () => {}, failed: () => {} },
      answering([[201, { ticket: "T" }], [404, { error: "This quick-match ticket has expired" }]]), 1000).start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(responses).toHaveLength(5);
    expect(responses.map(response => response.bodyUsed)).toEqual([true, true, true, true, true]);
  });

  it("queues, polls with the ticket as a bearer credential, and hands over the matched seat", async () => {
    vi.useFakeTimers();
    const { fetcher, calls } = fakeFetch([[201, { ticket: "T" }], [200, { status: "waiting", size: 8, waitingMs: 1000 }],
      [200, { status: "matched", code: "ABCDEF012345", token: "S", side: "red" }]]);
    const waiting: number[] = [], matched: unknown[] = [];
    const search = new QuickSearch(8, { waiting: state => waiting.push(state.waitingMs), matched: seat => matched.push(seat),
      failed: message => { throw Error(message); } }, fetcher, 1000);
    await search.start();
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ size: 8 });
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(waiting).toEqual([0, 1000]);
    expect(matched).toEqual([{ code: "ABCDEF012345", token: "S" }]);
    expect(calls.slice(1).map(auth)).toEqual(["Bearer T", "Bearer T"]);
    // Matched: no more polls, and cancelling does not leave a queue it is no longer in.
    search.cancel();
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(3);
  });

  it("leaves the queue on cancel and reports an expired ticket", async () => {
    vi.useFakeTimers();
    const first = fakeFetch([[201, { ticket: "T" }], [204, null]]);
    const search = new QuickSearch(4, { waiting: () => {}, matched: () => {}, failed: () => {} }, first.fetcher, 1000);
    await search.start();
    search.cancel();
    await vi.advanceTimersByTimeAsync(3000);
    expect(first.calls.map(call => call.init?.method ?? "GET")).toEqual(["POST", "DELETE"]);
    expect(auth(first.calls[1])).toBe("Bearer T");

    const second = fakeFetch([[201, { ticket: "U" }], [404, { error: "This quick-match ticket has expired" }]]);
    const failures: string[] = [];
    await new QuickSearch(4, { waiting: () => {}, matched: () => {}, failed: message => failures.push(message) }, second.fetcher, 1000).start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(failures).toEqual(["Your place in the queue expired. Look again to rejoin it."]);
    expect(second.calls).toHaveLength(2);

    const full = fakeFetch([[503, { error: "The quick-match queue is full; try again shortly" }]]);
    const refused: string[] = [];
    await new QuickSearch(4, { waiting: () => {}, matched: () => {}, failed: message => refused.push(message) }, full.fetcher).start();
    expect(refused).toEqual(["The quick-match queue is full; try again shortly"]);
  });

  it("keeps polling through a dropped request", async () => {
    vi.useFakeTimers();
    let n = 0;
    const fetcher = async () => {
      n++;
      if (n === 1) return new Response(JSON.stringify({ ticket: "T" }), { status: 201 });
      if (n === 2) throw Error("network");
      return new Response(JSON.stringify({ status: "matched", code: "ABCDEF012345", token: "S", side: "blue" }), { status: 200 });
    };
    const matched: unknown[] = [];
    await new QuickSearch(4, { waiting: () => {}, matched: seat => matched.push(seat), failed: () => {} }, fetcher, 1000).start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(matched).toHaveLength(1);
  });

  it("words the waiting line and the battle rows", () => {
    expect(quickLabel({ status: "waiting", size: 4, waitingMs: 75_400 })).toBe("Looking for an opponent… 1:15");
    expect(quickLabel({ status: "waiting", size: 4, waitingMs: 5_000, full: true })).toBe("All rooms are busy. Still looking… 0:05");
    expect(roomLabel({ code: "A", size: 8, map: "orchard", spectators: 1, maxSpectators: 4, startedAgoS: 190 }))
      .toBe("8 regiments · Orchard Vale · 3 min in · 1 of 4 watching");
    expect(roomLabel({ code: "A", size: 4, map: "crossroads", spectators: 4, maxSpectators: 4, startedAgoS: 20 }))
      .toBe("4 regiments · Crossroads · just started · no spectator places left");
  });
});
