// Exercise the built production HTTP server, including the action response and a
// reconnect-style poll. Run `npm run build:online` first, then this script.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const port = 18776;
const base = `http://127.0.0.1:${port}/api/multiplayer`;
const server = spawn(process.execPath, ["dist-online/server.js"], {
  cwd: new URL("..", import.meta.url),
  env: { ...process.env, PORT: String(port), ECHELON_START_PYTHON: "0" },
  stdio: "ignore",
});
const request = async (path, method = "GET", body, token) => {
  const response = await fetch(base + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json() };
};

try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api/health`); ready = true; break; }
    catch { await delay(100); }
  }
  assert(ready, "server did not start");
  const blue = await request("/create", "POST", {});
  assert.equal(blue.status, 201);
  const red = await request("/join", "POST", { code: blue.data.code });
  assert.equal(red.status, 200);
  const code = `/${blue.data.code}`;
  for (const seat of [blue.data, red.data]) {
    const result = await request(`${code}/action`, "POST", { type: "ready", ready: true }, seat.token);
    assert.equal(result.status, 200);
  }
  const started = await request(`${code}/action`, "POST", { type: "start" }, blue.data.token);
  assert.equal(started.status, 200);
  const redIds = started.data.match.frame.units.filter(unit => unit.side === "red").map(unit => unit.id);
  const order = { type: "command", match: 1,
    action: { type: "order", ids: redIds, point: { x: 68, y: 40 } } };
  const own = await request(`${code}/action`, "POST", order, red.data.token);
  assert.equal(own.status, 200);
  assert(own.data.match.frame.units.filter(unit => unit.side === "red" && unit.alive)
    .some(unit => unit.orders.length > 0));
  for (let i = 0; i < 2; i++) {
    const seen = await request(`${code}/state`, "GET", undefined, blue.data.token);
    assert.equal(seen.status, 200);
    assert(seen.data.match.frame.units.filter(unit => unit.side === "red")
      .every(unit => unit.orders.length === 0));
  }
  const forged = await request(`${code}/action`, "POST", order, blue.data.token);
  assert.equal(forged.status, 422);
  console.log("HTTP confidentiality probe passed: action response, polling, reconnect, and command ownership");
} finally {
  server.kill();
}
