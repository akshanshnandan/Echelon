import { createServer } from "vite";
import { gzipSync } from "node:zlib";

const vite = await createServer({ configFile: false, logLevel: "silent",
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });
try {
  const { Rooms } = await vite.ssrLoadModule("/src/multiplayer/rooms.ts");
  let now = 0;
  const service = new Rooms(() => now);
  const actors = Array.from({ length: 8 }, () => {
    const blue = service.create(), red = service.join(blue.code);
    service.act(blue.code, blue.token, { type: "settings", size: 15, map: "crossroads" });
    for (const seat of [blue, red]) service.act(seat.code, seat.token, { type: "ready", ready: true });
    service.act(blue.code, blue.token, { type: "start" });
    const initial = service.view(blue.code, blue.token).match.frame;
    for (const [seat, side] of [[blue, "blue"], [red, "red"]]) {
      service.act(seat.code, seat.token, { type: "command", match: 1, action: { type: "order",
        ids: initial.units.filter(unit => unit.side === side).map(unit => unit.id),
        point: { x: side === "blue" ? 73 : 79, y: 53 } } });
    }
    return [blue, red];
  });
  let raw = 0, compressed = 0;
  const timings = [];
  for (let i = 0; i < 250; i++) {
    const start = performance.now();
    now += 200;
    service.pump();
    for (const seats of actors) for (const seat of seats) {
      const payload = JSON.stringify(service.view(seat.code, seat.token));
      raw += Buffer.byteLength(payload);
      compressed += gzipSync(payload, { level: 1 }).length;
    }
    if (i >= 20) timings.push(performance.now() - start);
  }
  timings.sort((a, b) => a - b);
  console.log(JSON.stringify({ rooms: actors.length, formationsPerRoom: 30, medianMs: timings[Math.floor(timings.length / 2)],
    p95Ms: timings[Math.floor(timings.length * .95)], rawBytesPerSecond: raw / 50, compressedBytesPerSecond: compressed / 50 }));
} finally { await vite.close(); }
