// Real-network load measurement for the multiplayer server (docs/multiplayer/PROTOCOL.md).
// Usage: npm run build:online && node scripts/load-multiplayer.mjs --rooms 8 --size 15 --seconds 30 --port 8795 [--transport http|ws] [--drop ms] [--probe]
//   [--clock legacy|catchup] [--maxBattles n] [--stress workers]
// --drop (ws only): every client kills its own TCP connection about this often, reconnects and resends unanswered orders.
// --clock / --maxBattles (M-B3): server tick policy (ECHELON_MULTIPLAYER_CLOCK) and battle cap (ECHELON_MULTIPLAYER_MAX_BATTLES,
// default 8). --stress n runs n busy-loop processes beside the server to imitate a contended host.
// Spawns dist-online/server.js with opt-in telemetry, drives N rooms with two seats each over real sockets and
// prints one JSON object. Each room uses its own loopback source address so per-IP budgets mirror real players.
import { spawn } from "node:child_process";
import { request, Agent } from "node:http";
import { gunzipSync, inflateRawSync, constants } from "node:zlib";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean).map(part => {
  const [key, value] = part.trim().split(/\s+/);
  return [key, value ?? "1"];
}));
const roomsWanted = Number(args.rooms ?? 8), size = Number(args.size ?? 15), seconds = Number(args.seconds ?? 30);
const port = Number(args.port ?? 8795), transport = args.transport ?? "http", pollMs = Number(args.poll ?? 200);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const server = spawn(process.execPath, ["dist-online/server.js"], { cwd: root,
  env: { ...process.env, PORT: String(port), ECHELON_MULTIPLAYER_METRICS: "1", ECHELON_START_PYTHON: "", ECHELON_WEB_UPSTREAM: "",
    ECHELON_MULTIPLAYER_WS: transport === "ws" ? "1" : process.env.ECHELON_MULTIPLAYER_WS ?? "",
    ECHELON_MULTIPLAYER_CLOCK: args.clock ?? process.env.ECHELON_MULTIPLAYER_CLOCK ?? "",
    ECHELON_MULTIPLAYER_MAX_BATTLES: args.maxBattles ?? process.env.ECHELON_MULTIPLAYER_MAX_BATTLES ?? "",
    ECHELON_MULTIPLAYER_SEAMLESS: args.seamless || args.spectators ? "1" : process.env.ECHELON_MULTIPLAYER_SEAMLESS ?? "" },
  stdio: ["ignore", "pipe", "inherit"] });
const stressors = Array.from({ length: Number(args.stress ?? 0) }, () =>
  spawn(process.execPath, ["-e", "for(;;){}"], { stdio: "ignore" }));
const samples = [];
let listening;
const ready = new Promise(resolveReady => { listening = resolveReady; });
let buffered = "";
server.stdout.on("data", chunk => {
  buffered += chunk;
  let line;
  while ((line = buffered.indexOf("\n")) >= 0) {
    const text = buffered.slice(0, line).trim(); buffered = buffered.slice(line + 1);
    if (text.startsWith("METRICS ")) samples.push(JSON.parse(text.slice(8)));
    else if (text.startsWith("Multiplayer listening")) listening();
  }
});

const agents = new Map();
function call(method, path, { token, body, source = "127.0.0.1" } = {}) {
  if (!agents.has(source)) agents.set(source, new Agent({ keepAlive: true, localAddress: source }));
  return new Promise(done => {
    const started = performance.now();
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port, method, path, agent: agents.get(source), headers: {
      "Accept-Encoding": "gzip", ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}) } }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => {
        const wire = Buffer.concat(chunks);
        const text = res.headers["content-encoding"] === "gzip" ? gunzipSync(wire).toString() : wire.toString();
        done({ status: res.statusCode, body: JSON.parse(text), ms: performance.now() - started, wireBytes: wire.length,
          rawBytes: Buffer.byteLength(text) });
      });
    });
    // A reset connection (e.g. an overloaded server closing a kept-alive socket) is counted like an HTTP error
    // (`errors["net-ECONNRESET"]`) and the client polls again, as the browser does, instead of ending the run.
    req.on("error", error => done({ status: "net-" + (error.code ?? "error"), body: {}, ms: performance.now() - started,
      wireBytes: 0, rawBytes: 0 }));
    req.end(payload);
  });
}

const quantile = (values, q) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] * 100) / 100;
};

async function setupRoom(index) {
  const source = "127.0.0." + (10 + index);
  const blue = (await call("POST", "/api/multiplayer/create", { body: {}, source })).body;
  const red = (await call("POST", "/api/multiplayer/join", { body: { code: blue.code }, source })).body;
  const act = (seat, action) => call("POST", `/api/multiplayer/${seat.code}/action`, { token: seat.token, body: action, source });
  await act(blue, { type: "settings", size, map: "crossroads" });
  await act(blue, { type: "ready", ready: true });
  await act(red, { type: "ready", ready: true });
  const started = await act(blue, { type: "start" });
  if (started.status !== 200) return { error: started.body.error, status: started.status };
  return { source, seats: [[blue, "blue"], [red, "red"]], frame: started.body.match.frame };
}

async function runHttp(rooms) {
  const stats = { stateMs: [], actionMs: [], wireBytes: 0, rawBytes: 0, polls: 0, newFrames: 0, repeatedFrames: 0,
    skippedTicks: 0, errors: {}, commands: 0, rejected: 0, enemySeesMs: [] };
  const deadline = performance.now() + seconds * 1000;
  const lastIssued = new Map();
  const clients = rooms.flatMap(room => room.seats.map(([seat, side]) => ({ room, seat, side })));
  await Promise.all(clients.map(async ({ room, seat, side }, index) => {
    let lastTick = -1, nextCommand = performance.now() + 500 + index * 37, flip = false;
    const own = room.frame.units.filter(unit => unit.side === side).map(unit => unit.id);
    while (performance.now() < deadline) {
      const cycle = performance.now();
      const state = await call("GET", `/api/multiplayer/${seat.code}/state`, { token: seat.token, source: room.source });
      stats.polls++; stats.wireBytes += state.wireBytes; stats.rawBytes += state.rawBytes;
      if (state.status !== 200) stats.errors[state.status] = (stats.errors[state.status] ?? 0) + 1;
      else {
        stats.stateMs.push(state.ms);
        const tick = state.body.match.frame.tick;
        if (tick === lastTick) stats.repeatedFrames++;
        else { stats.newFrames++; if (lastTick >= 0 && tick > lastTick + 1) stats.skippedTicks += tick - lastTick - 1; }
        lastTick = tick;
        // The opponent's order is applied before tick T+1, so the first frame past T is when this seat can see its effect.
        const key = room.source + (side === "blue" ? "red" : "blue");
        const pending = lastIssued.get(key);
        if (pending && tick > pending.tick) { stats.enemySeesMs.push(performance.now() - pending.at); lastIssued.delete(key); }
      }
      if (performance.now() >= nextCommand) {
        flip = !flip;
        const id = own[0];
        const action = flip ? { type: "order", ids: [id], point: { x: side === "blue" ? 70 : 82, y: 40 + (index % 20) } }
          : { type: "hold", ids: [id] };
        const issued = performance.now();
        const reply = await call("POST", `/api/multiplayer/${seat.code}/action`,
          { token: seat.token, body: { type: "command", match: 1, action }, source: room.source });
        stats.commands++;
        if (reply.status === 200) {
          stats.actionMs.push(reply.ms);
          lastIssued.set(room.source + side, { tick: reply.body.match.frame.tick, at: issued });
        } else { stats.rejected++; stats.errors[reply.status] = (stats.errors[reply.status] ?? 0) + 1; }
        nextCommand = performance.now() + 2000;
      }
      const wait = pollMs - (performance.now() - cycle);
      if (wait > 0) await new Promise(next => setTimeout(next, wait));
    }
  }));
  return stats;
}

async function runWs(rooms) {
  const stats = { ackMs: [], messages: 0, wireBytes: 0, rawBytes: 0, newFrames: 0, skippedTicks: 0, errors: {}, commands: 0, rejected: 0,
    accepted: 0, duplicates: 0, enemySeesMs: [], frameIntervalMs: [], reconnects: 0, resumed: 0, resumeMs: [], snapshots: 0, deltas: 0 };
  const deadline = performance.now() + seconds * 1000;
  const clients = rooms.flatMap(room => room.seats.map(([seat, side]) => ({ room, seat, side })));
  const lastIssued = new Map();
  const dropEveryMs = Number(args.drop ?? 0);
  await Promise.all(clients.map(({ room, seat, side }, index) => new Promise(done => {
    const own = room.frame.units.filter(unit => unit.side === side).map(unit => unit.id);
    const pendingAcks = new Map();
    let seq = index * 1_000_000, lastTick = -1, lastFrameAt = 0, flip = false, socket, droppedAt = 0, finished = false;
    const onMessage = message => {
      stats.messages++;
      if (message.type === "ack" || message.type === "reject") {
        const at = pendingAcks.get(message.seq); pendingAcks.delete(message.seq);
        if (message.duplicate) stats.duplicates++;
        if (!at) return;
        if (message.type === "ack") {
          stats.accepted++;
          stats.ackMs.push(performance.now() - at.issued);
          lastIssued.set(room.source + side, { tick: message.ack.tick, at: at.issued });
        }
        else { stats.rejected++; stats.errors[message.reason ?? message.status] = (stats.errors[message.reason ?? message.status] ?? 0) + 1; }
        return;
      }
      if (message.type === "snapshot") {
        stats.snapshots++;
        if (droppedAt) { stats.resumed++; stats.resumeMs.push(performance.now() - droppedAt); droppedAt = 0; }
        for (const [pendingSeq, item] of pendingAcks) socket.send({ type: "act", seq: pendingSeq, body: item.body });
      }
      if (message.type === "delta") stats.deltas++;
      if (message.type !== "snapshot" && message.type !== "delta") return;
      const tick = message.type === "snapshot" ? message.view.match?.frame.tick : message.delta.match?.frame?.tick ?? lastTick;
      if (tick !== lastTick) {
        stats.newFrames++;
        if (lastTick >= 0 && tick > lastTick + 1) stats.skippedTicks += tick - lastTick - 1;
        if (lastFrameAt) stats.frameIntervalMs.push(performance.now() - lastFrameAt);
        lastFrameAt = performance.now();
      }
      lastTick = tick;
      const key = room.source + (side === "blue" ? "red" : "blue");
      const pending = lastIssued.get(key);
      if (pending && tick > pending.tick) { stats.enemySeesMs.push(performance.now() - pending.at); lastIssued.delete(key); }
    };
    const open = () => {
      socket = wsConnect(`/api/multiplayer/${seat.code}/socket`, room.source, onMessage, () => {
        if (finished) return done();
        stats.errors.closed = (stats.errors.closed ?? 0) + 1;
        droppedAt ||= performance.now();
        setTimeout(open, 250);
      }, error => { stats.errors[error] = (stats.errors[error] ?? 0) + 1; });
      socket.ready.then(() => socket.send({ type: "hello", token: seat.token }));
    };
    open();
    const traffic = setInterval(() => { stats.wireBytes = wireTotals.wire; stats.rawBytes = wireTotals.raw; }, 500);
    if (dropEveryMs) {
      const dropper = setInterval(() => {
        if (performance.now() >= deadline - 1000) return clearInterval(dropper);
        stats.reconnects++; droppedAt = performance.now(); socket.destroy();
      }, dropEveryMs + index * 13);
    }
    setTimeout(() => {
      const timer = setInterval(() => {
        if (performance.now() >= deadline) {
          clearInterval(timer); clearInterval(traffic);
          stats.wireBytes = wireTotals.wire; stats.rawBytes = wireTotals.raw;
          finished = true; socket.close(); return;
        }
        flip = !flip;
        const id = own[0];
        const action = flip ? { type: "order", ids: [id], point: { x: side === "blue" ? 70 : 82, y: 40 + (index % 20) } }
          : { type: "hold", ids: [id] };
        const body = { type: "command", match: 1, action };
        pendingAcks.set(++seq, { issued: performance.now(), body });
        stats.commands++;
        socket.send({ type: "act", seq, body });
      }, 2000);
    }, 500 + index * 37);
  })));
  return stats;
}

// Minimal RFC 6455 client (masked text frames, permessage-deflate) bound to a chosen loopback source address.
const wireTotals = { wire: 0, raw: 0 };
function wsConnect(path, source, onMessage, onClose, onError) {
  const key = randomBytes(16).toString("base64");
  let socket, buffer = Buffer.alloc(0), deflate = false, closed = false, readyResolve;
  const ready = new Promise(resolveReady => { readyResolve = resolveReady; });
  const finish = () => { if (!closed) { closed = true; onClose(); } };
  const frame = (opcode, payload) => {
    const mask = randomBytes(4), length = payload.length;
    const header = Buffer.alloc(length < 126 ? 6 : 8);
    header[0] = 0x80 | opcode;
    if (length < 126) header[1] = 0x80 | length; else { header[1] = 0x80 | 126; header.writeUInt16BE(length, 2); }
    mask.copy(header, header.length - 4);
    const body = Buffer.from(payload);
    for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
    return Buffer.concat([header, body]);
  };
  const req = request({ host: "127.0.0.1", port, path, localAddress: source, headers: { Connection: "Upgrade", Upgrade: "websocket",
    "Sec-WebSocket-Key": key, "Sec-WebSocket-Version": "13", "Sec-WebSocket-Extensions": "permessage-deflate; client_max_window_bits" } });
  req.on("upgrade", (res, upgraded, head) => {
    socket = upgraded; deflate = /permessage-deflate/.test(res.headers["sec-websocket-extensions"] ?? "");
    socket.setNoDelay(true);
    const read = chunk => {
      wireTotals.wire += chunk.length;
      buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
      for (;;) {
        if (buffer.length < 2) return;
        let length = buffer[1] & 0x7f, offset = 2;
        if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
        else if (length === 127) { if (buffer.length < 10) return; length = Number(buffer.readBigUInt64BE(2)); offset = 10; }
        if (buffer.length < offset + length) return;
        const opcode = buffer[0] & 0x0f, compressed = (buffer[0] & 0x40) !== 0;
        let payload = buffer.subarray(offset, offset + length);
        buffer = buffer.subarray(offset + length);
        if (opcode === 8) { socket.end(); finish(); return; }
        if (opcode === 9) { socket.write(frame(10, payload)); continue; }
        if (opcode !== 1) continue;
        if (compressed) payload = inflateRawSync(Buffer.concat([payload, Buffer.from([0, 0, 255, 255])]), { finishFlush: constants.Z_SYNC_FLUSH });
        wireTotals.raw += payload.length;
        onMessage(JSON.parse(payload.toString()));
      }
    };
    socket.on("data", read);
    socket.on("close", finish);
    socket.on("error", () => onError("socket"));
    if (head.length) read(head);
    readyResolve();
  });
  req.on("response", res => { onError("upgrade-" + res.statusCode); res.resume(); finish(); });
  req.on("error", () => { onError("connect"); finish(); });
  req.end();
  return {
    ready,
    send: message => { if (socket && !socket.destroyed) socket.write(frame(1, Buffer.from(JSON.stringify(message)))); },
    close: () => { if (socket && !socket.destroyed) { socket.write(frame(8, Buffer.from([0x03, 0xe8]))); socket.end(); } else finish(); },
    destroy: () => { socket?.destroy(); finish(); },
  };
}

/**
 * [M-B3] `--spectators k [--joinAt s]`: halfway through the run (or at s seconds), k spectators join every room late (so the delayed copy
 * has to catch up from tick 0 while the live battles run) and poll `state` once a second, as the client does.
 */
async function runSpectators(rooms, count) {
  const result = { joined: 0, statuses: {}, stateMs: [], catchUpMs: [], errors: {} };
  if (!count) return result;
  const deadline = performance.now() + seconds * 1000;
  await new Promise(next => setTimeout(next, Number(args.joinAt ?? seconds / 2) * 1000));
  await Promise.all(rooms.flatMap(room => Array.from({ length: count }, async () => {
    const [[blue]] = room.seats;
    const joined = performance.now();
    const reply = await call("POST", "/api/multiplayer/spectate", { body: { code: blue.code }, source: room.source });
    result.statuses[reply.status] = (result.statuses[reply.status] ?? 0) + 1;
    if (reply.status !== 200) return;
    result.joined++;
    let caughtUp = false;
    while (performance.now() < deadline) {
      const cycle = performance.now();
      const state = await call("GET", `/api/multiplayer/${blue.code}/state`, { token: reply.body.token, source: room.source });
      if (state.status !== 200) result.errors[state.status] = (result.errors[state.status] ?? 0) + 1;
      else {
        result.stateMs.push(state.ms);
        if (!caughtUp && state.body.spectator && !state.body.spectator.catchingUp) { caughtUp = true; result.catchUpMs.push(performance.now() - joined); }
      }
      const wait = 1000 - (performance.now() - cycle);
      if (wait > 0) await new Promise(next => setTimeout(next, wait));
    }
  })));
  return result;
}

async function probe() {
  const result = { createStatuses: {}, startStatuses: {} };
  for (let index = 0; index < 40; index++) {
    const reply = await call("POST", "/api/multiplayer/create", { body: {}, source: "127.0.1." + (index + 1) });
    result.createStatuses[reply.status] = (result.createStatuses[reply.status] ?? 0) + 1;
  }
  return result;
}

try {
  await Promise.race([ready, new Promise((_, fail) => setTimeout(() => fail(Error("server did not start")), 20_000))]);
  const setupStarted = performance.now();
  const rooms = [];
  for (let index = 0; index < roomsWanted; index++) rooms.push(await setupRoom(index));
  const active = rooms.filter(room => !room.error);
  const setupMs = performance.now() - setupStarted;
  const sample = async () => { const count = samples.length; while (samples.length === count) await new Promise(next => setTimeout(next, 50)); return samples.at(-1); };
  const before = await sample();
  const watching = runSpectators(active, Number(args.spectators ?? 0));
  const stats = transport === "ws" ? await runWs(active) : await runHttp(active);
  const spectators = await watching;
  const after = await sample();
  const steady = samples.filter(sample => sample.at >= before.at && sample.at <= after.at);
  const wall = (after.at - before.at) / 1000;
  const output = { transport, rooms: active.length, refusedRooms: rooms.filter(room => room.error).map(room => room.status),
    size, seconds, pollMs: transport === "http" ? pollMs : null, setupMs: Math.round(setupMs),
    server: { cpuPercent: Math.round(((after.cpuUserUs + after.cpuSystemUs) - (before.cpuUserUs + before.cpuSystemUs)) / (wall * 1e4) * 10) / 10,
      rssMbMax: Math.round(Math.max(...steady.map(sample => sample.rss)) / 1048576 * 10) / 10,
      heapMbMax: Math.round(Math.max(...steady.map(sample => sample.heapUsed)) / 1048576 * 10) / 10,
      pumpMsMean: Math.round((after.pumpMs - before.pumpMs) / Math.max(1, after.pumps - before.pumps) * 1000) / 1000 },
    // M-B3 tick health. lag* are cumulative since server start (setup is a few seconds); realTime is live ticks
    // stepped per room per second over the measured window divided by the nominal 5/s (1.0 = real time).
    ticks: { clock: after.clock, realTime: Math.round((after.ticks - before.ticks) / Math.max(1, rooms.filter(room => !room.error).length) / wall / 5 * 1000) / 1000,
      lagP50: after.lagP50, lagP95: after.lagP95, lagP99: after.lagP99, lagMax: after.lagMax,
      droppedMs: after.droppedMs - before.droppedMs, deferred: after.deferred - before.deferred,
      shadowTicks: (after.shadowTicks ?? 0) - (before.shadowTicks ?? 0), shadowFailures: after.shadowFailures, roomFailures: after.roomFailures },
    spectators: { perRoom: Number(args.spectators ?? 0), joined: spectators.joined, statuses: spectators.statuses, errors: spectators.errors,
      stateMs: { p50: quantile(spectators.stateMs, .5), p95: quantile(spectators.stateMs, .95) },
      catchUpMs: { p50: quantile(spectators.catchUpMs, .5), max: quantile(spectators.catchUpMs, 1) } },
    stress: Number(args.stress ?? 0),
    clients: active.length * 2 };
  if (transport === "http") Object.assign(output, {
    stateMs: { p50: quantile(stats.stateMs, .5), p95: quantile(stats.stateMs, .95), p99: quantile(stats.stateMs, .99) },
    actionMs: { p50: quantile(stats.actionMs, .5), p95: quantile(stats.actionMs, .95) },
    enemySeesOrderMs: { p50: quantile(stats.enemySeesMs, .5), p95: quantile(stats.enemySeesMs, .95) },
    pollsPerClientPerSecond: Math.round(stats.polls / output.clients / seconds * 100) / 100,
    newFramesPerClientPerSecond: Math.round(stats.newFrames / output.clients / seconds * 100) / 100,
    repeatedFrameShare: Math.round(stats.repeatedFrames / Math.max(1, stats.polls) * 1000) / 1000,
    skippedTicksPerClientPerSecond: Math.round(stats.skippedTicks / output.clients / seconds * 100) / 100,
    downKBpsPerClientWire: Math.round(stats.wireBytes / output.clients / seconds / 102.4) / 10,
    downKBpsPerClientRaw: Math.round(stats.rawBytes / output.clients / seconds / 102.4) / 10,
    commands: stats.commands, rejected: stats.rejected, errors: stats.errors });
  else Object.assign(output, {
    ackMs: { p50: quantile(stats.ackMs, .5), p95: quantile(stats.ackMs, .95), p99: quantile(stats.ackMs, .99) },
    enemySeesOrderMs: { p50: quantile(stats.enemySeesMs, .5), p95: quantile(stats.enemySeesMs, .95) },
    frameIntervalMs: { p50: quantile(stats.frameIntervalMs, .5), p95: quantile(stats.frameIntervalMs, .95), p99: quantile(stats.frameIntervalMs, .99) },
    newFramesPerClientPerSecond: Math.round(stats.newFrames / output.clients / seconds * 100) / 100,
    skippedTicksPerClientPerSecond: Math.round(stats.skippedTicks / output.clients / seconds * 100) / 100,
    downKBpsPerClientWire: Math.round(stats.wireBytes / output.clients / seconds / 102.4) / 10,
    downKBpsPerClientRaw: Math.round(stats.rawBytes / output.clients / seconds / 102.4) / 10,
    snapshots: stats.snapshots, deltas: stats.deltas,
    reconnect: { drops: stats.reconnects, resumed: stats.resumed, resumeMs: { p50: quantile(stats.resumeMs, .5), p95: quantile(stats.resumeMs, .95) },
      duplicateAcks: stats.duplicates },
    // Exactly-once check: every accepted command ran once on the server (resent seqs were deduplicated).
    commands: stats.commands, accepted: stats.accepted, serverCommands: after.commands - before.commands,
    rejected: stats.rejected, errors: stats.errors, serverWs: after.ws });
  if (args.probe) output.probe = await probe();
  console.log(JSON.stringify(output, null, 1));
} finally {
  for (const agent of agents.values()) agent.destroy();
  for (const stressor of stressors) stressor.kill();
  server.kill();
}
