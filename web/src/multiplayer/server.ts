import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import { Rooms, RoomError } from "./rooms";
import { verifyOnline } from "./match";

const replayPath = process.argv[2];
if (replayPath) {
  const replay = verifyOnline(JSON.parse(readFileSync(replayPath, "utf8")));
  console.log("Verified " + replay.digest);
} else {
  const rooms = new Rooms();
  const pump = setInterval(() => rooms.pump(), 40);
  const pythonPort = process.env.ECHELON_PYTHON_PORT && /^\d{2,5}$/.test(process.env.ECHELON_PYTHON_PORT)
    ? Number(process.env.ECHELON_PYTHON_PORT) : 8000;
  const python = process.env.ECHELON_START_PYTHON === "1" ? spawn("python",
    ["-m", "uvicorn", "echelon.web_api:app", "--host", "127.0.0.1", "--port", String(pythonPort), "--workers", "1"],
    { stdio: "inherit" }) : undefined;
  const upstream = python ? `http://127.0.0.1:${pythonPort}` : process.env.ECHELON_WEB_UPSTREAM;
  const windows = new Map<string, { start: number; count: number }>();
  const clean = setInterval(() => {
    for (const [key, budget] of windows) if (Date.now() - budget.start >= 60_000) windows.delete(key);
  }, 60_000).unref();

  function json(res: ServerResponse, status: number, body: unknown) {
    const payload = JSON.stringify(body);
    const gzip = payload.length > 2048 && /(?:^|,\s*)gzip(?:,|\s*$)/.test(res.req.headers["accept-encoding"] ?? "");
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff", "Vary": "Accept-Encoding", ...(gzip ? { "Content-Encoding": "gzip" } : {}) });
    res.end(gzip ? gzipSync(payload, { level: 1 }) : payload);
  }

  async function readBody(req: IncomingMessage) {
    if (req.headers["content-type"] !== "application/json") throw new RoomError(415, "Expected JSON");
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > 4096) { req.resume(); throw new RoomError(413, "Request too large"); }
      chunks.push(chunk);
    }
    try {
      const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!value || Array.isArray(value) || typeof value !== "object") throw Error();
      return value as Record<string, unknown>;
    } catch { throw new RoomError(400, "Invalid request"); }
  }

  async function online(req: IncomingMessage, res: ServerResponse, path: string) {
    const ip = req.socket.remoteAddress ?? "";
    const now = Date.now();
    const creating = path === "/api/multiplayer/create";
    const key = ip + (creating ? ":create" : req.method === "POST" ? ":write" : ":read");
    const allowance = creating ? 12 : req.method === "POST" ? 1200 : 9600;
    let budget = windows.get(key);
    if (!budget || now - budget.start >= 60_000) {
      if (!budget && windows.size >= 4096) throw new RoomError(503, "Request capacity reached");
      budget = { start: now, count: 0 };
      windows.set(key, budget);
    }
    if (++budget.count > allowance) throw new RoomError(429, "Too many requests");
    if (req.method === "POST" && req.headers.origin) {
      let origin: URL;
      try { origin = new URL(req.headers.origin); } catch { throw new RoomError(403, "Invalid origin"); }
      if (origin.host !== req.headers.host && origin.host !== process.env.ECHELON_DEV_ORIGIN)
        throw new RoomError(403, "Use the game website to send orders");
    }
    if (req.method === "POST" && (path === "/api/multiplayer/create" || path === "/api/multiplayer/join")) {
      const body = await readBody(req);
      if (path.endsWith("/create")) return json(res, 201, rooms.create());
      if (typeof body.code !== "string" || !/^[0-9A-F]{12}$/.test(body.code)) throw new RoomError(400, "Invalid room code");
      return json(res, 200, rooms.join(body.code));
    }
    const route = /^\/api\/multiplayer\/([0-9A-F]{12})\/(state|action|replay)$/.exec(path);
    if (!route) throw new RoomError(404, "Unknown multiplayer endpoint");
    const [, code, action] = route;
    const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw new RoomError(403, "A seat credential is required");
    if (req.method === "GET" && action === "state") return json(res, 200, rooms.view(code, token));
    if (req.method === "GET" && action === "replay") return json(res, 200, rooms.replay(code, token));
    if (req.method === "POST" && action === "action") {
      rooms.act(code, token, await readBody(req));
      return json(res, 200, rooms.view(code, token));
    }
    throw new RoomError(405, "Method unavailable");
  }

  const server = createServer({ requestTimeout: 10_000, headersTimeout: 8_000 }, (req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    if (path.startsWith("/api/multiplayer/")) {
      void online(req, res, path).catch(error => {
        if (error instanceof RoomError) json(res, error.status, { error: error.message });
        else { console.error(error); json(res, 500, { error: "Multiplayer service error" }); }
      });
      return;
    }
    if (!upstream || !req.url?.startsWith("/") || req.url.startsWith("//")) {
      json(res, 404, { error: "Not found" }); return;
    }
    const relay = request(upstream + req.url, { method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    });
    relay.on("error", () => { if (!res.headersSent) json(res, 502, { error: "Website service unavailable" }); else res.destroy(); });
    res.on("close", () => { if (!res.writableEnded) relay.destroy(); });
    req.pipe(relay);
  });
  const port = Number(process.env.PORT ?? 8790);
  server.listen(port, process.env.ECHELON_LOCAL_PREVIEW === "1" ? "127.0.0.1" : python ? "0.0.0.0" : "127.0.0.1",
    () => console.log("Multiplayer listening on " + port));
  const stop = () => {
    clearInterval(pump); clearInterval(clean);
    server.close(); server.closeAllConnections(); python?.kill("SIGTERM");
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  python?.on("exit", code => { stop(); process.exitCode = code ?? 1; });
}
