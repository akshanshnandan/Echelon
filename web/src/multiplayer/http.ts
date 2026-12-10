import type { IncomingMessage, ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import { RoomError, type Rooms } from "./rooms";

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

/** The HTTP polling transport (`/api/multiplayer/*`). Documented in docs/multiplayer/PROTOCOL.md. */
export function createOnlineHttp(rooms: Rooms, windows: Budgets = new Map()) {
  async function online(req: IncomingMessage, res: ServerResponse, path: string) {
    const ip = req.socket.remoteAddress ?? "";
    const creating = path === "/api/multiplayer/create";
    const joining = path === "/api/multiplayer/join" || (path === "/api/multiplayer/spectate" && rooms.spectating);
    spend(windows, ip + (creating ? ":create" : req.method === "POST" ? ":write" : ":read"),
      creating ? 12 : req.method === "POST" ? 1200 : 9600);
    if (req.method === "POST") checkOrigin(req.headers.origin, req.headers.host);
    if (req.method === "POST" && (creating || joining)) {
      const body = await readBody(req);
      if (path.endsWith("/create")) return json(res, 201, rooms.create());
      if (typeof body.code !== "string" || !/^[0-9A-F]{12}$/.test(body.code)) throw new RoomError(400, "Invalid room code");
      // [M-B3] Spectator credentials exist only with ECHELON_MULTIPLAYER_SEAMLESS=1 (404 otherwise).
      if (path.endsWith("/spectate")) return json(res, 200, rooms.spectate(body.code));
      return json(res, 200, rooms.join(body.code));
    }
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
