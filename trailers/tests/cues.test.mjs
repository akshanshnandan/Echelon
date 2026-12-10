// node --test trailers/tests/
import test from "node:test";
import assert from "node:assert/strict";
import { cuesFromTimeline } from "../audio/cues_from_timeline.mjs";
import { cuesT2, T2_SYNC } from "../audio/cues_t2.mjs";

const SECTIONS = ["golden", "council", "battle", "night", "fortress", "dawn", "title", "end"];

const t2Timeline = () => ({
  duration: 53, concept: true,
  cuts: [{ t0: 0, t1: 5, name: "map" }, { t0: 5, t1: 8.6, name: "siege" }],
  events: [
    { t: 5.45, type: "cannon", pan: .4, dist: 6, onScreen: true, shot: "siege" },
    { t: 5.5, type: "cannon", pan: .4, dist: 6, onScreen: true, shot: "siege" },      // inside the 0.1 s gap: merged
    { t: 6.0, type: "impact", size: 1.1, pan: -.2, dist: 40, onScreen: false, shot: "siege" },
    { t: 15.0, end: 18.2, type: "hooves", pan: 1.4, dist: 3, onScreen: true, shot: "cav" },
    { t: 18.15, type: "charge_hit", pan: 0, dist: 3, onScreen: true, shot: "cav" },
    { t: 20.8, type: "route", pan: 0, dist: 10, onScreen: true, shot: "line" },         // no sound of its own
    { t: 35.1, type: "musket", pan: -.3, dist: 12, onScreen: true, shot: "night" },
    { t: 12.0, type: "volley", n: 20, pan: 0, dist: 80, onScreen: false, shot: "council" },
    { t: 60, type: "volley", n: 20, pan: 0, dist: 5, onScreen: true, shot: "after the end" }, // outside the film: dropped
  ],
});

test("cuesT2 maps concept events to mix.py types, sorted, inside the film", () => {
  const c = cuesT2(t2Timeline());
  const times = c.events.map(e => e.t);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.ok(c.events.every(e => e.t >= 0 && e.t <= c.duration));
  const types = new Set(c.events.map(e => e.type));
  for (const t of ["cannon", "impact", "charge", "musket", "volley", "boom", "whoosh"]) assert.ok(types.has(t), t);
  assert.equal(c.events.filter(e => e.type === "cannon").length, 1, "cannon hits closer than 0.1 s are merged");
  const charge = c.events.find(e => e.type === "charge"); assert.equal(charge.dur, 3.2);
  assert.ok(Math.abs(charge.pan) <= .85, "pan is clamped");
  const offVolley = c.events.find(e => e.type === "volley"); assert.ok(offVolley.gain <= -7, "off-screen events are attenuated");
  assert.ok(c.events.every(e => typeof e.src === "string" && e.src.length > 0), "every cue names its source");
});

test("cuesT2 sync block is a valid compose_t2 cue aligned to the picture edit", () => {
  const c = cuesT2(t2Timeline());
  const ts = SECTIONS.map(k => c.sync[k]);
  ts.slice(1).forEach((t, i) => assert.ok(t > ts[i], `${SECTIONS[i + 1]} after ${SECTIONS[i]}`));
  assert.ok(c.sync.end <= c.sync.duration);
  assert.ok(c.sync.accents.every(a => a >= T2_SYNC.battle && a < T2_SYNC.night), "battle accents inside the battle cue");
  assert.ok(c.sync.fortress_accents.every(a => a >= T2_SYNC.fortress && a < T2_SYNC.dawn));
  assert.ok(c.beds.every(b => b.t1 > b.t0 && b.t0 >= 0 && b.t1 <= c.duration));
});

test("cuesFromTimeline (Trailer One) keeps the replay source on every event cue", () => {
  const tl = { duration: 29, cuts: [{ t0: 0, t1: 3, name: "open" }, { t0: 13, t1: 16, name: "battle" }],
    events: [{ t: 1.2, type: "volley", n: 18, pan: .2, dist: 6, onScreen: true, track: "material-100k-81001", tick: 40 },
      { t: 1.25, type: "volley", n: 18, pan: .2, dist: 6, onScreen: true, track: "material-100k-81001", tick: 41 },
      { t: 14, type: "charge_hit", pan: 0, dist: 4, onScreen: true, track: "material-100k-81001", tick: 300 }] };
  const c = cuesFromTimeline(tl);
  assert.equal(c.events.filter(e => e.type === "volley").length, 1, "volleys closer than 0.12 s merge");
  assert.ok(c.events.filter(e => e.type !== "boom" && e.type !== "whoosh").every(e => e.src.includes("material-100k-81001")));
  assert.ok(!c.events.some(e => e.type === "cannon" || e.type === "cannon_far"), "no artillery sounds in Trailer One");
});

test("cuesFromTimeline follows the film's sync block (re-cut Trailer One)", () => {
  const sync = { hit: 0, defeat: 2.4, pivot: 6.6, battle: 10.0, resolve: 21.4, end: 26.1 };
  const tl = { duration: 26.6, sync, events: [],
    cuts: [{ t0: 0, t1: 2.4, name: "open" }, { t0: 6.6, t1: 10, name: "orders" }, { t0: 10, t1: 11.6, name: "archers" }, { t0: 21.4, t1: 24, name: "held" }] };
  const c = cuesFromTimeline(tl);
  for (const k of Object.keys(sync)) assert.equal(c.sync[k], sync[k], k);
  assert.deepEqual(c.events.filter(e => e.type === "boom").map(e => e.t), [0, 6.6, 10, 21.4], "structural hits land on the new cuts");
  assert.ok(c.events.some(e => e.type === "whoosh" && Math.abs(e.t - 5.8) < 1e-9), "transition whoosh leads the pivot");
  assert.ok(c.beds.every(b => b.t1 > b.t0 && b.t1 <= c.duration));
  const amb = c.beds.filter(b => b.type === "battle_ambience");
  assert.ok(amb[0].t1 < sync.pivot && amb[1].t0 === sync.battle);
});
