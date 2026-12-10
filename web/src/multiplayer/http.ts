import type { IncomingMessage, ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import { RoomError, type Rooms } from "./rooms";
import type { QuickMatch } from "./quick";

/** Shared JSON writer: gzip level 1 above 2 KiB when the client accepts it. */
export function json(res: ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  const gzip = payload.length > 2048 && /(?:^|,\s*)gzip(?:,|\s*$)/.test(res.req.headers["accept-encoding"] ?? "");
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "Vary": "Accept-Encoding", ...(gzip ? { "Content-Encoding": "gzip" } : {}) });
  res.end(gzip ? gzipSync(payload, { level: 1 }) : payload);
}

export async function readBody(req: IncomingMessage, limit = 4096) {
  if (req.headers["content-type"] !== "application/json") throw new RoomError(415, "Expected JSON");
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) { req.resume(); throw new RoomError(413, "Request too large"); }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || Array.isArray(value) || typeof value !== "object") throw Error();
    return value as Record<string, unknown>;
  } catch { throw new RoomError(400, "Invalid request"); }
}

export type Budgets = Map<string, { start: number; count: number }>;

/** Per-IP fixed 60 s windows shared by every multiplayer transport. */
export function spend(windows: Budgets, key: string, allowance: number, now = Date.now()) {
  let budget = windows.get(key);
  if (!budget || now - budget.start >= 60_000) {
    if (!budget && windows.size >= 4096) throw new RoomError(503, "Request capacity reached");
    budget = { start: now, count: 0 };
    windows.set(key, budget);
  }
  if (++budget.count > allowance) throw new RoomError(429, "Too many requests");
}

/** Same-site check used for state-changing requests and WebSocket upgrades. */
export function checkOrigin(origin: string | undefined, host: string | undefined, devOrigin = process.env.ECHELON_DEV_ORIGIN) {
  if (!origin) return;
  let parsed: URL;
  try { parsed = new URL(origin); } catch { throw new RoomError(403, "Invalid origin"); }
  if (parsed.host !== host && parsed.host !== devOrigin) throw new RoomError(403, "Use the game website to send orders");
}

export const seatToken = (header: string | undefined) => /^Bearer ([\w-]{43})$/.exec(header ?? "")?.[1];

/**
 * [M-B4] The client's address for per-client limits. `hops` is how many trusted proxies sit in front of
 * Node (`ECHELON_TRUSTED_PROXY_HOPS`). 0, the default, uses the socket peer exactly as before. With n hops,
 * the n-th `X-Forwarded-For` entry from the right is the address the outermost trusted proxy saw. Entries
 * further left are client-supplied and never used. A missing, short or malformed header falls back to the
 * socket peer.
 */
export function clientIp(req: IncomingMessage, hops = 0) {
  const direct = req.socket.remoteAddress ?? "";
  if (!(hops > 0)) return direct;
  const header = req.headers["x-forwarded-for"];
  const list = (Array.isArray(header) ? header.join(",") : header ?? "").split(",").map(item => item.trim());
  const entry = list.length >= hops ? list[list.length - hops] : undefined;
  return entry && entry.length <= 45 && /^[0-9A-Fa-f:.]+$/.test(entry) ? entry : direct;
}

export type HttpOptions = {
  /** Trusted proxies in front of Node (see `clientIp`). */
  proxyHops?: number;
  /** Whether `clientIp` really tells clients apart (trusted hops). Enables the per-client limits. */
  identifiesClients?: boolean;
  /** [M-B4] Quick-match queue (`ECHELON_MULTIPLAYER_MATCHMAKING=1`); 404 without it. */
  quick?: QuickMatch;
  /**
   * [M-B4] Staging probe (`ECHELON_PROXY_PROBE=1`, STAGING_ROLLOUT.md step 2): reports how the client key was
   * derived for the first `probeLimit` room-creating requests (create, quick-match POST), then stops.
   */
  probe?: (line: ProxyProbe) => void;
  probeLimit?: number;
};

/** One probe report: the socket peer, the raw `X-Forwarded-For` entries, the trusted hops and the key used. */
export type ProxyProbe = { peer: string; forwarded: string[]; hops: number; key: string };

/** The HTTP polling transport (`/api/multiplayer/*`). Documented in docs/multiplayer/PROTOCOL.md. */
export function createOnlineHttp(rooms: Rooms, windows: Budgets = new Map(), options: HttpOptions = {}) {
  let probes = options.probe ? options.probeLimit ?? 16 : 0;
  async function online(req: IncomingMessage, res: ServerResponse, path: string) {
    const ip = clientIp(req, options.proxyHops);
    const quick = path === "/api/multiplayer/quick" ? options.quick : undefined;
    const creating = path === "/api/multiplayer/create" || (!!quick && req.method === "POST");
    if (creating && probes > 0) {
      probes--;
      const header = req.headers["x-forwarded-for"];
      options.probe!({ peer: req.socket.remoteAddress ?? "", hops: options.proxyHops ?? 0, key: ip,
        forwarded: (Array.isArray(header) ? header.join(",") : header ?? "").split(",").map(item => item.trim()).filter(Boolean).slice(-8) });
    }
    const joining = path === "/api/multiplayer/join" || (path === "/api/multiplayer/spectate" && rooms.spectating);
    spend(windows, ip + (creating ? ":create" : req.method === "POST" ? ":write" : ":read"),
      creating ? 12 : req.method === "POST" ? 1200 : 9600);
    if (req.method === "POST" || req.method === "DELETE") checkOrigin(req.headers.origin, req.headers.host);
    // [M-B4] Quick match: POST queues, GET polls, DELETE leaves; the ticket travels like a seat token.
    if (quick) {
      const client = options.identifiesClients ? ip : undefined;
      if (req.method === "POST") return json(res, 201, quick.enqueue((await readBody(req)).size ?? 4, client));
      const ticket = seatToken(req.headers.authorization);
      if (!ticket) throw new RoomError(403, "A quick-match ticket is required");
      if (req.method === "GET") return json(res, 200, quick.poll(ticket));
      if (req.method === "DELETE") { quick.leave(ticket); res.writeHead(204, { "Cache-Control": "no-store" }); return res.end(); }
      throw new RoomError(405, "Method unavailable");
    }
    if (req.method === "POST" && (creating || joining)) {
      const body = await readBody(req);
      if (path.endsWith("/create")) return json(res, 201, rooms.create(options.identifiesClients ? ip : undefined));
      if (typeof body.code !== "string" || !/^[0-9A-F]{12}$/.test(body.code)) throw new RoomError(400, "Invalid room code");
      // [M-B3] Spectator credentials exist only with ECHELON_MULTIPLAYER_SEAMLESS=1 (404 otherwise).
      if (path.endsWith("/spectate")) return json(res, 200, rooms.spectate(body.code));
      return json(res, 200, rooms.join(body.code));
    }
    // [M-B4] Public battle list (MATCHMAKING with SEAMLESS); `list` is 404 otherwise.
    if (path === "/api/multiplayer/rooms" && req.method === "GET") return json(res, 200, { rooms: rooms.list() });
    const route = /^\/api\/multiplayer\/([0-9A-F]{12})\/(state|action|replay)$/.exec(path);
    if (!route) throw new RoomError(404, "Unknown multiplayer endpoint");
    const [, code, action] = route;
    const token = seatToken(req.headers.authorization);
    if (!token) throw new RoomError(403, "A seat credential is required");
    if (req.method === "GET" && action === "state") return json(res, 200, rooms.observe(code, token));
    if (req.method === "GET" && action === "replay") return json(res, 200, rooms.replay(code, token));
    if (req.method === "POST" && action === "action") {
      const ack = rooms.act(code, token, await readBody(req));
      return json(res, 200, ack ? { ...rooms.view(code, token), ack } : rooms.view(code, token));
    }
    throw new RoomError(405, "Method unavailable");
  }
  return (req: IncomingMessage, res: ServerResponse, path: string) => online(req, res, path).catch(error => {
    if (error instanceof RoomError) json(res, error.status, error.body());
    else { console.error(error); json(res, 500, { error: "Multiplayer service error" }); }
  });
}
