import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import { Worker } from "node:worker_threads";
import { Rooms, RoomError } from "./rooms";
import { verifyOnline } from "./match";
import type { ArenaReplay, Scenario } from "../arena-v2/runner";
import { hostedScenario } from "../arena-v2/hosted";
import type { MatchRecording } from "./protocol";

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
  const arenaEnabled = process.env.ECHELON_UNIFIED_PREVIEW === "1";
  const arenaHistory: { digest: string; seed: number; size: number; map: string; blue: string; red: string; winner: string | null }[] = [];
  let arenaBusy = false;
  let arenaLastRun = 0;
  const arenaRuns: number[] = [];
  function runArena<T>(job: { kind: "match"; scenario: Scenario } |
      { kind: "verify-arena"; recording: ArenaReplay } | { kind: "verify-online"; recording: MatchRecording }) {
    return new Promise<T>((resolveJob, rejectJob) => {
      const worker = new Worker(new URL("./arena-worker.js", import.meta.url),
        { resourceLimits: { maxOldGenerationSizeMb: 160, maxYoungGenerationSizeMb: 32 } });
      let done = false;
      const settle = (error?: Error, result?: T) => {
        if (done) return;
        done = true; clearTimeout(timer);
        void worker.terminate();
        if (error) rejectJob(error); else resolveJob(result as T);
      };
      const timer = setTimeout(() => settle(new RoomError(503, "Arena worker timed out")), 45_000);
      worker.once("message", (message: { ok: boolean; error?: string; result?: T }) =>
        message.ok ? settle(undefined, message.result) : settle(new RoomError(400, message.error ?? "Arena request failed")));
      worker.once("error", () => settle(new RoomError(503, "Arena worker unavailable")));
      worker.once("exit", code => { if (code !== 0) settle(new RoomError(503, "Arena worker stopped")); });
      worker.postMessage(job);
    });
  }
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

  async function arena(req: IncomingMessage, res: ServerResponse, path: string) {
    if (!arenaEnabled) throw new RoomError(404, "Arena preview unavailable");
    const ip = req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    const key = ip + (req.method === "POST" ? ":arena-heavy" : ":arena-read");
    let budget = windows.get(key);
    if (!budget || now - budget.start >= 60_000) {
      if (!budget && windows.size >= 4096) throw new RoomError(503, "Request capacity reached");
      budget = { start: now, count: 0 }; windows.set(key, budget);
    }
    if (++budget.count > (req.method === "POST" ? 4 : 60)) throw new RoomError(429, "Arena request limit reached");
    const documents: Record<string, string> = {
      "/arena-local/v2/benchmark": "docs/phase38a/benchmark.json",
      "/arena-local/v2/showcase": "docs/phase38a/showcase.json",
      "/arena-local/v2/pilot": "docs/phase38b/pilot-results.json",
      "/arena-local/v2/candidate-showcase": "docs/phase38c/showcase.json",
    };
    if (req.method === "GET" && path === "/arena-local/v2/history") return json(res, 200, arenaHistory);
    if (req.method === "GET" && documents[path]) {
      const content = readFileSync(resolve(documents[path]), "utf8");
      return json(res, 200, JSON.parse(content));
    }
    if (req.method !== "POST" || !["/arena-local/v2/match", "/arena-local/verify"].includes(path))
      throw new RoomError(405, "Arena endpoint unavailable");
    if (req.headers.origin) {
      let origin: URL;
      try { origin = new URL(req.headers.origin); } catch { throw new RoomError(403, "Invalid origin"); }
      if (origin.host !== req.headers.host) throw new RoomError(403, "Use the game website");
    }
    if (arenaBusy || (path.endsWith("/match") && now - arenaLastRun < 10_000))
      throw new RoomError(429, "Arena is busy; try again shortly");
    arenaBusy = true;
    try {
      const limit = path.endsWith("/match") ? 1024 : 2_000_000;
      const chunks: Buffer[] = []; let length = 0;
      if (req.headers["content-type"] !== "application/json") throw new RoomError(415, "Expected JSON");
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        length += chunk.length;
        if (length > limit) { req.resume(); throw new RoomError(413, "Arena request too large"); }
        chunks.push(chunk);
      }
      let input: Record<string, unknown>;
      try { input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!input || Array.isArray(input) || typeof input !== "object") throw Error();
      } catch { throw new RoomError(400, "Invalid Arena request"); }
      while (arenaRuns.length && now - arenaRuns[0] >= 60_000) arenaRuns.shift();
      if (arenaRuns.length >= 4) throw new RoomError(429, "Arena capacity reached; try again shortly");
      arenaRuns.push(now);
      if (path.endsWith("/match")) {
        const { seed, size, map, blue, red } = input;
        let scenario: Scenario;
        try { scenario = hostedScenario(input); }
        catch { throw new RoomError(400, "Unsupported preview match setup"); }
        arenaLastRun = Date.now();
        const result = await runArena<{ recording: ArenaReplay; frames: unknown[]; events: unknown[]; metrics: unknown; elapsedMs: number }>
          ({ kind: "match", scenario });
        const { recording } = result;
        arenaHistory.unshift({ digest: recording.battle.digest, seed: seed as number, size: size as number,
          map: map as string, blue: blue as string, red: red as string, winner: recording.battle.final.result?.winner ?? null });
        arenaHistory.splice(20);
        return json(res, 200, result);
      }
      if (input.version === "arena-v2-match-v1") {
        return json(res, 200, await runArena({ kind: "verify-arena", recording: input as ArenaReplay }));
      }
      if (input.version === "field-v5-online-v1") {
        return json(res, 200, await runArena({ kind: "verify-online", recording: input as MatchRecording }));
      }
      throw new RoomError(400, "Unsupported recording version");
    } finally { arenaBusy = false; }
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
    if (path.startsWith("/arena-local/")) {
      void arena(req, res, path).catch(error => {
        if (error instanceof RoomError) json(res, error.status, { error: error.message });
        else { console.error(error); json(res, 400, { error: "Arena request failed" }); }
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
