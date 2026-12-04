// Public-URL capacity probe. Creates live rooms, then lets them idle for cleanup.
const base = process.env.ECHELON_STAGING_URL;
if (!base?.startsWith("https://")) throw Error("Set ECHELON_STAGING_URL to an HTTPS staging origin");
const size = Number(process.argv[2] ?? 8);
const roomCount = Number(process.argv[3] ?? 1);
const seconds = Number(process.argv[4] ?? 20);
if (![4, 8, 15].includes(size) || roomCount < 1 || roomCount > 3 || seconds < 5 || seconds > 60)
  throw Error("Usage: node scripts/probe-staging.mjs [4|8|15] [1..3 rooms] [5..60 seconds]");

async function call(path, token, body) {
  const start = performance.now();
  const response = await fetch(base + "/api/multiplayer/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(12_000),
  });
  const text = await response.text();
  if (!response.ok) throw Error(path + " returned " + response.status + ": " + text.slice(0, 120));
  return { body: JSON.parse(text), elapsedMs: performance.now() - start, bytes: Buffer.byteLength(text) };
}
const rooms = [];
for (let i = 0; i < roomCount; i++) {
  const blue = (await call("create", null, {})).body;
  const red = (await call("join", null, { code: blue.code })).body;
  await call(blue.code + "/action", blue.token, { type: "settings", size, map: i % 2 ? "orchard" : "crossroads" });
  for (const seat of [blue, red]) await call(seat.code + "/action", seat.token, { type: "ready", ready: true });
  await call(blue.code + "/action", blue.token, { type: "start" });
  const frame = (await call(blue.code + "/state", blue.token)).body.match.frame;
  const orderMs = [];
  for (const [seat, side] of [[blue, "blue"], [red, "red"]]) {
    const id = frame.units.find(unit => unit.side === side).id;
    const order = await call(seat.code + "/action", seat.token, { type: "command", match: 1,
      action: { type: "order", ids: [id], point: { x: side === "blue" ? 54 : 60, y: 32 } } });
    orderMs.push(order.elapsedMs);
  }
  rooms.push({ blue, red, startTick: frame.tick, orderMs });
}
const latencies = [], sizes = [];
const start = performance.now();
let finalTicks = [];
while (performance.now() - start < seconds * 1000) {
  const views = await Promise.all(rooms.flatMap(room => [room.blue, room.red].map(seat =>
    call(seat.code + "/state", seat.token))));
  latencies.push(...views.map(view => view.elapsedMs));
  sizes.push(...views.map(view => view.bytes));
  finalTicks = rooms.map((_, index) => views[index * 2].body.match.frame.tick);
  await new Promise(resolve => setTimeout(resolve, 200));
}
latencies.sort((a, b) => a - b);
const percentile = (list, p) => list[Math.min(list.length - 1, Math.floor(list.length * p))];
console.log(JSON.stringify({ url: base, size, rooms: roomCount, seconds,
  samples: latencies.length, stateRttP50Ms: percentile(latencies, .5),
  stateRttP95Ms: percentile(latencies, .95), commandRttMs: rooms.flatMap(room => room.orderMs),
  ticksAdvanced: rooms.map((room, index) => finalTicks[index] - room.startTick),
  averageStateBytes: Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length) }, null, 2));
