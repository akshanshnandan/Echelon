import test from "node:test";
import assert from "node:assert/strict";
import { assertComposable, firstMismatch, orbitPose, pickWindow } from "../tools/sbs-lib.mjs";

const frames = ticks => ticks.map((tick, i) => ({ i, tick, clock: `0:${String(Math.floor(tick / 5)).padStart(2, "0")}` }));

test("firstMismatch finds the first differing tick or clock", () => {
  assert.equal(firstMismatch(frames([10, 10, 11]), frames([10, 10, 11])), -1);
  assert.equal(firstMismatch(frames([10, 10, 11]), frames([10, 11, 11])), 1);
  const b = frames([10, 10, 11]); b[2] = { ...b[2], clock: "9:99" };
  assert.equal(firstMismatch(frames([10, 10, 11]), b), 2);
  assert.equal(firstMismatch(frames([10, 10, 11]), frames([10, 10])), 2, "length difference is a mismatch");
});

test("pickWindow starts before the first near-peak contact and fits inside the replay", () => {
  const scan = [0, 20, 40, 60, 80, 100].map((tick, k) => ({ tick, contacts: [0, 1, 5, 6, 2, 0][k] }));
  const w = pickWindow(scan, 300, 12);
  assert.equal(w.best, 6);
  assert.equal(w.peak.tick, 60, "first sample with >= 90% of peak");
  assert.equal(w.span, 60);
  assert.equal(w.t0, 45);
  assert.equal(pickWindow(scan, 70, 12).t0, 10, "clamped so t0 + span <= end");
  assert.equal(pickWindow([{ tick: 0, contacts: 0 }], 30, 12).t0, 0, "never negative");
  assert.throws(() => pickWindow([], 100, 12));
});

test("orbitPose keeps the fight centred and moves smoothly", () => {
  const a = orbitPose(0, 360, { x: 50, y: 40 }, 30), b = orbitPose(359, 360, { x: 50, y: 40 }, 30);
  assert.deepEqual(a.target, { x: 50, y: 40 });
  assert.equal(a.distance, 40.5);
  assert.equal(orbitPose(0, 360, { x: 0, y: 0 }, 5).distance, 26, "minimum distance");
  assert.ok(b.pitch < a.pitch && b.yaw > a.yaw);
  assert.ok(Math.abs(orbitPose(1, 360, { x: 0, y: 0 }, 30).yaw - a.yaw) < 0.001, "no jumps between frames");
});

test("assertComposable refuses unverified or inconsistent captures", () => {
  const ok = { sameTicks: true, passes: { "3d": frames([5, 6]), "2d": frames([5, 6]) } };
  assert.equal(assertComposable(ok).length, 2);
  assert.throws(() => assertComposable({ ...ok, sameTicks: false }), /refusing/);
  assert.throws(() => assertComposable({ sameTicks: true, passes: {} }), /no frame log/);
  assert.throws(() => assertComposable({ sameTicks: true, passes: { "3d": frames([5, 6]), "2d": frames([5, 7]) } }), /mismatch at 1/);
});
