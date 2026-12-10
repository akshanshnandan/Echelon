import { afterEach, describe, expect, it, vi } from "vitest";
import { getConfig, getGame, reach, readStaticJson, requestFailureMessage } from "./api";

const proxyPage = (status: number) => vi.fn(async () => ({
  ok: false, status, json: async () => { throw new SyntaxError("Unexpected token <"); },
}));

describe("request failures", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("explains an unreachable server honestly and keeps the status for small print", () => {
    for (const status of [502, 503, 504])
      expect(requestFailureMessage(status)).toBe(`The Echelon server could not be reached. Please try again shortly. (HTTP ${status})`);
    expect(requestFailureMessage(500)).toMatch(/^The Echelon server ran into a problem\. .* \(HTTP 500\)$/);
    expect(requestFailureMessage(429)).toMatch(/^Too many requests just now\./);
    expect(requestFailureMessage(400)).toBe("The request could not be completed. Please try again. (HTTP 400)");
    expect(requestFailureMessage()).toBe("The Echelon server could not be reached. Please try again shortly.");
  });

  it("never shows the bare 'Request failed (502)' for a proxy error page", async () => {
    vi.stubGlobal("fetch", proxyPage(502));
    await expect(getConfig()).rejects.toThrow("The Echelon server could not be reached. Please try again shortly. (HTTP 502)");
  });

  it("turns a dropped connection into the same sentence instead of 'Failed to fetch'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(getConfig()).rejects.toThrow(/^The Echelon server could not be reached\. Please try again shortly\.$/);
  });

  it("lets a deliberate cancellation through unchanged", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("The operation was aborted.", "AbortError"); }));
    await expect(reach("/api/config")).rejects.toMatchObject({ name: "AbortError" });
  });

  it("keeps the server's own explanation and the expired-session message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 422, json: async () => ({ detail: "Roster exceeds the budget." }) })));
    await expect(getConfig()).rejects.toThrow("Roster exceeds the budget.");
    vi.stubGlobal("fetch", proxyPage(404));
    await expect(getGame("abc")).rejects.toThrow("Game session expired. Start a new battle.");
  });

  it("names a missing or unreadable bundled record without its path or parser text", async () => {
    vi.stubGlobal("fetch", proxyPage(404));
    await expect(readStaticJson("/research/x.json", "research record")).rejects.toThrow("This research record is not available on this server. (HTTP 404)");
    // The dev server answers an unknown file with index.html and a 200: unreadable, not a parser error.
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token '<'"); } })));
    const failure = readStaticJson("/research/x.json", "research record");
    await expect(failure).rejects.toThrow("This research record could not be read. Please try again shortly.");
    await expect(failure).rejects.not.toThrow(/research\/|token/);
  });
});
