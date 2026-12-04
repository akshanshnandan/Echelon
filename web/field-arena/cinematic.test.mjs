import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { duration, eventTime, fps, moment, shots } from "./cinematic-timeline.mjs";
import { integrated, sourceFile } from "./cinematic-files.mjs";

const root = resolve(import.meta.dirname, "../..");
const match = JSON.parse(await readFile(resolve(root, sourceFile)));

test("every 60 FPS frame has a unique interpolated battle time", () => {
  const ticks = Array.from({ length: duration * fps }, (_, index) => moment(index / fps).tick);
  assert.equal(new Set(ticks).size, duration * fps);
  for (const shot of shots) {
    const first = moment(shot.start).tick;
    const last = moment(shot.end - 1 / fps).tick;
    assert.ok(first >= shot.first && last < shot.last);
    assert.ok(last > first);
  }
});

test("visible combat and objective changes are drawn from the selected verified recording", () => {
  const visible = match.events.filter(event => eventTime(event.tick) !== null);
  for (const type of ["cannon", "volley", "charge_hit", "route"])
    assert.ok(visible.some(event => event.type === type), `${type} must occur in the cut`);
  assert.ok(match.digest.length === 64);
  if (integrated) {
    assert.equal(match.setup.size, 15);
    assert.equal(match.setup.movement, "stable-v1");
    assert.ok(visible.some(event => event.type === "bayonet_hit"));
    assert.ok(visible.some(event => event.type === "charge_hit" && eventTime(event.tick) < 2));
  } else {
    assert.equal(match.scenario.pool, "development");
    assert.equal(match.scenario.setup.size, 15);
    assert.deepEqual(match.entrants.map(agent => agent.id), ["scripted", "objective"]);
  }
});

test("event mapping never moves a cue outside its corresponding shot", () => {
  for (const event of match.events) {
    const time = eventTime(event.tick);
    if (time === null) continue;
    const shot = shots.find(candidate => event.tick >= candidate.first && event.tick < candidate.last);
    assert.ok(time >= shot.start && time < shot.end);
    assert.ok(Math.abs(moment(time).tick - event.tick) < 1e-7);
  }
});
