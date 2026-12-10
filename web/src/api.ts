import type { Config, Game, Kind, Order, Replay } from "./types";

/**
 * Honest, player-facing wording for a request that failed without a server explanation. The HTTP
 * status is kept as a trailing "(HTTP 502)" so the interface can set it in small print
 * (`NoticeMessage`); a network failure has no status.
 */
export function requestFailureMessage(status?: number): string {
  const sentence = status === undefined || status === 502 || status === 503 || status === 504
    ? "The Echelon server could not be reached. Please try again shortly."
    : status === 429 ? "Too many requests just now. Please wait a moment and try again."
    : status >= 500 ? "The Echelon server ran into a problem. Please try again shortly."
    : "The request could not be completed. Please try again.";
  return status === undefined ? sentence : `${sentence} (HTTP ${status})`;
}

/** Fetch that turns a dropped connection into the same honest sentence instead of "Failed to fetch". */
export async function reach(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (problem) {
    // A deliberate cancellation is not an unreachable server.
    if (problem instanceof DOMException && problem.name === "AbortError") throw problem;
    throw new Error(requestFailureMessage());
  }
}

/** A bundled JSON record (research artifact, sample recording): plain words, never the file path or parser text. */
export async function readStaticJson<T>(path: string, record: string): Promise<T> {
  const response = await reach(path);
  if (!response.ok) throw new Error(response.status === 404
    ? `This ${record} is not available on this server. (HTTP 404)` : requestFailureMessage(response.status));
  return response.json().catch(() => { throw new Error(`This ${record} could not be read. Please try again shortly.`); }) as Promise<T>;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await reach("/api" + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    if (response.status === 404 && path.startsWith("/games/"))
      throw new Error("Game session expired. Start a new battle.");
    throw new Error(
      typeof problem.detail === "string"
        ? problem.detail
        : requestFailureMessage(response.status),
    );
  }
  return response.json() as Promise<T>;
}

export const getConfig = () => request<Config>("/config");
export const sendFeedback = (rating: number, category: string) =>
  request<{status:string}>("/feedback", {method:"POST", body:JSON.stringify({rating,category})});
export const createGame = (setup: object) =>
  request<Game>("/games", { method: "POST", body: JSON.stringify(setup) });
export const getGame = (id: string) => request<Game>(`/games/${id}`);
export const submitOrder = (id: string, order: Order) =>
  request<Game>(`/games/${id}/orders`, {
    method: "POST",
    body: JSON.stringify(order),
  });
export const getReplay = (id: string) => request<Replay>(`/games/${id}/replay`);
export const sampleReplay = (ruleset: "classic" | "expanded") =>
  request<Replay>(`/replays/sample/${ruleset}`);
export const commandSampleReplay = () => request<unknown>("/replays/sample/command");
export const previewDraft = (
  roster: Kind[],
  doctrine: string,
  human_army: string,
  seed: number,
) =>
  request<{
    roster: Kind[];
    remaining: [number, number, number];
    ai_roster: Kind[];
  }>("/draft/preview", {
    method: "POST",
    body: JSON.stringify({ roster, doctrine, human_army, seed }),
  });
