import { describe, expect, it } from "vitest";
import type { Event, Frame, Unit } from "../../gameplay/field";
import type { UnitKind } from "../../gameplay/catalog";
import { volleyDelay, volleyRippleTicks } from "../scale";
import { EffectScheduler, Pool, sampleProjectile, samplePuff, type Puff, type PuffSample, type ProjectileSample } from "./schedule";

const flat = () => 0;

function unit(id: number, kind: UnitKind, x: number, y: number, facing = 0): Unit {
  return { id, side: id < 2 ? "blue" : "red", kind, x, y, facing, alive: 100, killed: 0, wounded: 0, inflictedKilled: 0,
    inflictedWounded: 0, morale: 100, ammo: 10, ready: 0, routing: false, rallied: 0, routed: 0, momentum: 0, lastMove: 0, orders: [] };
}

function frame(units: Unit[], tick = 0): Frame {
  return { tick, units, phase: "battle", objective: null, control: { blue: 0, red: 0 } };
}

const units = () => [unit(0, "line", 20, 30), unit(1, "field", 15, 20), unit(2, "line", 40, 30, Math.PI),
  unit(3, "heavy", 30, 40), unit(4, "archer", 20, 50)];

const ev = (id: number, tick: number, type: string, unitId?: number, target?: number, f?: Frame): Event => ({
  id, tick, type, unit: unitId, target, point: unitId !== undefined && f ? { x: f.units[unitId].x, y: f.units[unitId].y } : undefined,
});

const budgets = { smoke: 600, sparks: 180, dust: 260, projectiles: 108, decals: 64, heightAt: flat };

const total = (s: EffectScheduler) => s.smoke.size + s.dust.size + s.sparks.size + s.projectiles.size + s.decals.size;

describe("effect scheduling", () => {
  it("spawns nothing without events", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units());
    for (let t = 0; t < 50; t += 0.5) s.update(f, t, []);
    expect(total(s)).toBe(0);
  });

  it("rolls the volley's flashes down the line with the musketeers' recoil delay", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    s.update(f, 10, [ev(1, 10, "volley", 0, 2, f)]);
    // Unit 0 faces +x toward its target, so the line's lateral axis is +z (rx = 0, ry = 1).
    const sparks = s.sparks.items.slice().sort((a, b) => b.z - a.z);
    expect(sparks.length).toBeGreaterThanOrEqual(3);
    for (const p of sparks) {
      const delay = p.birth - 10;
      expect(delay).toBeGreaterThanOrEqual(0);
      expect(delay).toBeLessThanOrEqual(volleyRippleTicks + 0.05);
      expect(Math.abs(delay - volleyDelay(p.z - 30, 2.1 / 2))).toBeLessThanOrEqual(0.045);
    }
    // One flank fires first, the other last: a ripple, not a simultaneous pop.
    expect(sparks[sparks.length - 1].birth - sparks[0].birth).toBeGreaterThan(volleyRippleTicks * 0.5);
  });

  it("turns a volley into bounded flashes and a lingering, drifting smoke bank", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    const volley = ev(1, 10, "volley", 0, 2, f);
    s.update(f, 10, [volley]);
    expect(s.sparks.size).toBeGreaterThanOrEqual(3);
    expect(s.sparks.size).toBeLessThanOrEqual(10);
    expect(s.smoke.size).toBeGreaterThanOrEqual(3);
    expect(s.smoke.size).toBeLessThanOrEqual(14);
    // Flashes sit on the front rank (toward the target at +x) at muzzle height.
    const out: PuffSample = { x: 0, y: 0, z: 0, size: 0, alpha: 0, rot: 0 };
    for (const spark of s.sparks.items) {
      expect(spark.x).toBeGreaterThan(20);
      expect(spark.y).toBeCloseTo(0.33, 5);
      expect(Math.abs(spark.z - 30)).toBeLessThanOrEqual(1.1);
    }
    // Smoke still present ~6 s (30 ticks) later, thinner, and drifted downwind.
    const puff = s.smoke.items[0];
    expect(samplePuff(puff, puff.birth + 1, s.wind, out)).toBe(true);
    const early = { ...out };
    s.update(f, 40, [volley]);
    expect(s.smoke.size).toBeGreaterThan(0);
    expect(s.sparks.size).toBe(0);
    expect(samplePuff(puff, 40, s.wind, out)).toBe(true);
    expect(out.alpha).toBeLessThan(early.alpha);
    expect(out.x).toBeGreaterThan(early.x);
    expect(out.size).toBeGreaterThan(early.size);
    // All gone after ~10 s.
    s.update(f, 62, []);
    expect(s.smoke.size).toBe(0);
  });

  it("never spawns the same event twice", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    const events = [ev(1, 10, "volley", 0, 2, f), ev(2, 10, "cannon", 1, 2, f)];
    s.update(f, 10, events);
    const ids = (pool: { items: { event: number }[] }) => pool.items.map(p => p.event);
    const before = { smoke: ids(s.smoke), dust: ids(s.dust), sparks: ids(s.sparks), projectiles: ids(s.projectiles) };
    for (let t = 10.1; t < 12; t += 0.1) s.update(f, t, events);
    expect(s.smoke.size).toBe(before.smoke.length);
    expect(s.dust.size).toBe(before.dust.length);
    expect(s.projectiles.size).toBe(before.projectiles.length);
    expect(s.seenCount).toBe(2);
  });

  it("respects hard budgets under heavy fire", () => {
    const caps = { smoke: 90, sparks: 40, dust: 40, projectiles: 24, decals: 8, heightAt: flat };
    const s = new EffectScheduler(caps);
    const f = frame(units(), 0);
    const kinds: [string, number, number][] = [["volley", 0, 2], ["cannon", 1, 2], ["arrows", 4, 2], ["charge", 3, 2], ["clash", 2, 0], ["hoof", 3, undefined as never]];
    let id = 0;
    const all: Event[] = [];
    for (let t = 0; t < 80; t++) {
      for (const [type, u, target] of kinds) all.push(ev(id++, t, type, u, target, f));
      f.units[3].x = 30 + t * 0.3;
      const window = all.filter(e => e.tick >= t - 36 && e.tick <= t);
      s.update(f, t, window);
      expect(s.smoke.size).toBeLessThanOrEqual(caps.smoke);
      expect(s.sparks.size).toBeLessThanOrEqual(caps.sparks);
      expect(s.dust.size).toBeLessThanOrEqual(caps.dust);
      expect(s.projectiles.size).toBeLessThanOrEqual(caps.projectiles);
      expect(s.decals.size).toBeLessThanOrEqual(caps.decals);
    }
    expect(s.smoke.size).toBe(caps.smoke);
  });

  it("clears and rebuilds identically after a backwards seek", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 20);
    const events = [ev(1, 10, "volley", 0, 2, f), ev(2, 18, "cannon", 1, 2, f), ev(3, 30, "volley", 2, 0, f)];
    s.update(f, 20, events.filter(e => e.tick <= 20));
    const snapshot = JSON.stringify([s.smoke.items, s.sparks.items, s.projectiles.items, s.decals.items]);
    s.update(f, 31, events);
    expect(s.seenCount).toBe(3);
    // Seek back: effects of the future volley vanish; the rebuild matches the first pass exactly.
    s.update(f, 20, events.filter(e => e.tick <= 20));
    expect(s.seenCount).toBe(2);
    expect(s.smoke.items.some(p => p.event === 3)).toBe(false);
    expect(JSON.stringify([s.smoke.items, s.sparks.items, s.projectiles.items, s.decals.items])).toBe(snapshot);
  });

  it("ignores events outside the window or in the future", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 100);
    s.update(f, 100, [ev(1, 50, "volley", 0, 2, f), ev(2, 101, "cannon", 1, 2, f)]);
    expect(total(s)).toBe(0);
    expect(s.seenCount).toBe(0);
  });

  it("is deterministic per event id", () => {
    const a = new EffectScheduler(budgets), b = new EffectScheduler(budgets);
    const f = frame(units(), 5);
    const events = [ev(7, 5, "volley", 0, 2, f), ev(8, 5, "arrows", 4, 2, f), ev(9, 5, "cannon", 1, 2, f)];
    a.update(f, 5, events); b.update(f, 5, events);
    expect(JSON.stringify(a.smoke.items)).toBe(JSON.stringify(b.smoke.items));
    expect(JSON.stringify(a.projectiles.items)).toBe(JSON.stringify(b.projectiles.items));
    const c = new EffectScheduler(budgets);
    c.update(f, 5, [{ ...events[0], id: 70 }]);
    expect(JSON.stringify(c.smoke.items.map(p => p.z))).not.toBe(JSON.stringify(a.smoke.items.filter(p => p.event === 7).map(p => p.z)));
  });

  it("fires solid shot on an arc that grazes short, skips through and leaves bounded dirt sprays", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    s.update(f, 10, [ev(1, 10, "cannon", 1, 2, f)]);
    expect(s.projectiles.size).toBe(1);
    const ball = s.projectiles.items[0];
    expect(ball.kind).toBe("ball");
    expect(ball.segments.length).toBeGreaterThanOrEqual(3);
    const first = ball.segments[0];
    const range = Math.hypot(40 - first.ax, 30 - first.az);
    expect(Math.hypot(first.bx - first.ax, first.bz - first.az)).toBeLessThan(range);
    const last = ball.segments[ball.segments.length - 1];
    expect(Math.hypot(last.bx - first.ax, last.bz - first.az)).toBeGreaterThan(range * 0.95);
    for (const segment of ball.segments.slice(1)) expect(segment.h).toBeLessThanOrEqual(first.h);
    const out: ProjectileSample = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
    expect(sampleProjectile(ball, ball.birth + (first.t0 + first.t1) / 2, out)).toBe(true);
    expect(out.y).toBeGreaterThan(first.ay);
    // A muzzle blast raises a little dust at the gun at once; dirt sprays downrange wait for each graze.
    const atGun = (p: Puff) => Math.hypot(p.x - 15, p.z - 20) < 2;
    const blast = s.dust.items.filter(atGun);
    expect(blast.length).toBeGreaterThan(0);
    expect(blast.length).toBeLessThanOrEqual(8);
    for (const p of blast) { expect(p.birth).toBeGreaterThanOrEqual(10); expect(p.birth).toBeLessThan(10.2); }
    expect(s.dust.items.filter(p => !atGun(p)).every(p => p.birth > 10 + first.t1 * 0.9)).toBe(true);
    expect(s.decals.size).toBeGreaterThan(0);
    expect(s.decals.size).toBeLessThanOrEqual(2);
    expect(s.sparks.size).toBeGreaterThan(0);
  });

  it("sends arrows on high arcs toward the target", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    s.update(f, 10, [ev(1, 10, "arrows", 4, 2, f)]);
    expect(s.projectiles.size).toBeGreaterThanOrEqual(4);
    for (const arrow of s.projectiles.items) {
      expect(arrow.kind).toBe("arrow");
      const seg = arrow.segments[0];
      expect(Math.hypot(seg.bx - 40, seg.bz - 30)).toBeLessThanOrEqual(1.2);
      expect(seg.h).toBeGreaterThan(1);
    }
    expect(s.smoke.size).toBe(0);
  });

  it("raises dust only behind units that are actually moving", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    const charge = ev(1, 10, "charge", 3, 2, f);
    s.update(f, 10, [charge]);
    expect(s.dust.size).toBeGreaterThan(0);
    for (let t = 10.25; t <= 22; t += 0.25) {
      f.units[3].x += 0.2; // moving toward +x
      s.update(f, t, [charge]);
    }
    const placed = s.dust.items.filter(p => p.placed);
    expect(placed.length).toBeGreaterThan(0);
    for (const puff of placed) expect(puff.x).toBeLessThan(f.units[3].x);
    // A stationary unit raises no dust.
    const still = new EffectScheduler(budgets);
    const g = frame(units(), 10);
    const hoof = ev(2, 10, "hoof", 3, undefined, g);
    for (let t = 10; t <= 20; t += 0.25) still.update(g, t, [hoof]);
    expect(still.dust.items.filter(p => p.placed && p.life > 0).length).toBe(0);
  });

  it("puts small contact haze between clashing bodies", () => {
    const s = new EffectScheduler(budgets);
    const f = frame([unit(0, "line", 20, 30), unit(1, "heavy", 21.5, 30)], 10);
    s.update(f, 10, [ev(1, 10, "charge_hit", 1, 0, f), ev(2, 10, "bayonet_hit", 0, 1, f)]);
    expect(s.dust.size).toBeGreaterThan(0);
    for (const puff of s.dust.items) {
      expect(puff.x).toBeGreaterThan(19); expect(puff.x).toBeLessThan(22.5);
    }
  });

  it("keeps effects minimal in reduced mode", () => {
    const full = new EffectScheduler(budgets), reduced = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    const events = [ev(1, 10, "volley", 0, 2, f), ev(2, 10, "cannon", 1, 2, f), ev(3, 10, "arrows", 4, 2, f)];
    full.update(f, 10, events); reduced.update(f, 10, events, true);
    expect(total(reduced)).toBeLessThan(total(full) / 3);
    expect(reduced.decals.size).toBe(0);
    expect(reduced.smoke.size).toBeLessThanOrEqual(2);
  });

  it("caps a pool by replacing the particle that expires soonest", () => {
    const pool = new Pool<{ birth: number; life: number }>(2);
    expect(pool.add({ birth: 0, life: 5 })).toBe(true);
    expect(pool.add({ birth: 0, life: 10 })).toBe(true);
    expect(pool.add({ birth: 0, life: 3 })).toBe(false);
    expect(pool.add({ birth: 1, life: 20 })).toBe(true);
    expect(pool.items.map(p => p.life).sort((a, b) => a - b)).toEqual([10, 20]);
    expect(new Pool(0).add({ birth: 0, life: 1 })).toBe(false);
    pool.cull(15);
    expect(pool.size).toBe(1);
  });

  it("samples nothing before birth or after death", () => {
    const s = new EffectScheduler(budgets);
    const f = frame(units(), 10);
    s.update(f, 10, [ev(1, 10, "volley", 0, 2, f)]);
    const puff: Puff = s.smoke.items[0];
    const out: PuffSample = { x: 0, y: 0, z: 0, size: 0, alpha: 0, rot: 0 };
    expect(samplePuff(puff, puff.birth - 0.01, s.wind, out)).toBe(false);
    expect(samplePuff(puff, puff.birth + puff.life, s.wind, out)).toBe(false);
  });
});
