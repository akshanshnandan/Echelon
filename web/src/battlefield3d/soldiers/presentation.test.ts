import { describe, expect, it } from "vitest";
import { catalog } from "../../gameplay/catalog";
import type { Event, Unit } from "../../gameplay/field";
import {
  CorpsePool, EventIndex, FLAG, Regiment, STATE, corpseCapFor, dropWeaponShare, figureFlags, figureState, kindInfo, regimentActivity, routFacing, slotTemplate, visibleFigures,
  type ActivityInput, type Figure, type RegimentContext, type UnitView,
} from "./presentation";
import { regimentFootprint, volleyDelay, volleyRippleTicks } from "../scale";

function unit(over: Partial<UnitView> = {}): UnitView {
  return {
    id: 0, side: "blue", kind: "line", x: 50, y: 40, facing: 0, alive: catalog.line.people, killed: 0, wounded: 0, inflictedKilled: 0,
    inflictedWounded: 0, morale: 80, ammo: 60, ready: 0, routing: false, rallied: 0, routed: 0, momentum: 0, lastMove: -10,
    orders: [], ...over,
  } as UnitView;
}

function context(units: Unit[], over: Partial<RegimentContext> = {}) {
  const falls: { fig: Figure; start: number }[] = [];
  const events = new EventIndex();
  events.resize(units.length);
  const ctx: RegimentContext = {
    tick: 0, time: 0, dt: 1 / 60, secPerTick: 0.5, heightAt: () => 0, jump: false, events, units,
    onFall: (fig, _reg, start) => falls.push({ fig, start }), ...over,
  };
  return { ctx, falls, events };
}

const step = (reg: Regiment, u: UnitView, ctx: RegimentContext, frames = 1) => {
  for (let i = 0; i < frames; i++) { ctx.time += ctx.dt; ctx.tick += ctx.dt / ctx.secPerTick; expect(reg.update(u, ctx)).toBe(true); }
};

describe("visible figures", () => {
  it("is monotonic in alive and never zero while anyone lives", () => {
    let previous = 0;
    for (let alive = 0; alive <= 800; alive++) {
      const v = visibleFigures(alive, 800, 39);
      expect(v).toBeGreaterThanOrEqual(previous);
      if (alive > 0) expect(v).toBeGreaterThanOrEqual(1);
      previous = v;
    }
    expect(visibleFigures(0, 800, 39)).toBe(0);
    expect(visibleFigures(800, 800, 39)).toBe(39);
  });
});

describe("regiment casualties", () => {
  it("drops exactly one figure per threshold crossing and none while strength holds", () => {
    const u = unit();
    const { ctx, falls } = context([u]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 5);
    expect(falls.length).toBe(0);
    let expected = 0;
    const strengths: number[] = [];
    for (let alive = reg.full; alive > 0; alive -= Math.max(1, Math.round(reg.full / 113))) strengths.push(alive);
    strengths.push(0);
    for (const alive of strengths) {
      const before = visibleFigures(u.alive, reg.full, reg.total);
      u.alive = alive;
      step(reg, u, ctx);
      expected += before - visibleFigures(alive, reg.full, reg.total);
      expect(falls.length).toBe(expected);
      expect(reg.visible).toBe(visibleFigures(alive, reg.full, reg.total));
      step(reg, u, ctx, 2);
      expect(falls.length).toBe(expected);
    }
    // The colour falls last.
    expect(falls[falls.length - 1].fig.role).toBe("standard");
  });

  it("keeps occupied slots as a stable prefix and moves no one without a loss", () => {
    const u = unit();
    const { ctx } = context([u]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 3);
    const slots = reg.figures.map(f => f.slot);
    step(reg, u, ctx, 30);
    expect(reg.figures.map(f => f.slot)).toEqual(slots);
    u.alive = Math.round(reg.full * 0.6);
    step(reg, u, ctx);
    const owner = Array.from(reg.owner);
    for (let s = 0; s < reg.rankers; s++) expect(owner[s] >= 0).toBe(s < reg.livingRankers);
    for (const fig of reg.figures) if (fig.alive && fig.role === "ranker") expect(reg.owner[fig.slot]).toBe(fig.index);
  });

  it("times the fall to the authoritative loss event", () => {
    const enemy = unit({ id: 1, side: "red", x: 60, facing: Math.PI });
    const u = unit();
    const { ctx, falls, events } = context([u, enemy]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 2);
    const volley: Event = { id: 9, tick: ctx.tick, type: "volley", unit: 1, target: 0, killed: 40, wounded: 20 };
    events.scan([volley], ctx.tick, id => id ?? -1);
    u.alive = Math.round(reg.full * 0.9);
    step(reg, u, ctx);
    expect(falls.length).toBeGreaterThan(0);
    for (const f of falls) expect(Math.abs(f.start - ctx.time)).toBeLessThan(0.6);
    // Victims stand toward the attacker (front rank, +f).
    const fronts = falls.filter(f => f.fig.role === "ranker").length;
    expect(fronts).toBeGreaterThan(0);
  });

  it("asks for a rebuild when strength goes back up", () => {
    const u = unit({ alive: Math.round(catalog.line.people / 2) });
    const { ctx } = context([u]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx);
    u.alive = catalog.line.people;
    expect(reg.update(u, ctx)).toBe(false);
  });
});

describe("routing", () => {
  it("faces each side toward its own edge", () => {
    expect(Math.cos(routFacing("blue"))).toBeLessThan(-0.99);
    expect(Math.cos(routFacing("red"))).toBeGreaterThan(0.99);
  });

  it("turns routing figures toward their edge with bounded disorder", () => {
    for (const side of ["blue", "red"] as const) {
      const u = unit({ side, facing: side === "blue" ? 0 : Math.PI });
      const { ctx } = context([u]);
      const reg = new Regiment(0, u, "france", 1);
      step(reg, u, ctx, 2);
      u.routing = true;
      const dir = side === "blue" ? -1 : 1;
      for (let i = 0; i < 120; i++) { u.x += dir * 0.05; u.lastMove = ctx.tick; step(reg, u, ctx); }
      expect(reg.activity).toBe("rout");
      for (const fig of reg.figures) {
        if (!fig.alive) continue;
        expect(Math.cos(fig.facing) * dir).toBeGreaterThan(0.5);
        expect(Math.hypot(fig.x - u.x, fig.z - u.y)).toBeLessThan(6);
      }
    }
  });

  it("has most routing foot rankers throw their weapons away, stable per man, and re-arms on rally", () => {
    const u = unit();
    const { ctx } = context([u]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 2);
    expect(reg.figures.some((f) => f.flags & FLAG.unarmed)).toBe(false);
    u.routing = true;
    for (let i = 0; i < 40; i++) { u.x -= 0.05; u.lastMove = ctx.tick; step(reg, u, ctx); }
    const rankers = reg.figures.filter((f) => f.alive && f.role === "ranker");
    const unarmed = rankers.filter((f) => f.flags & FLAG.unarmed);
    expect(unarmed.length / rankers.length).toBeGreaterThan(dropWeaponShare - 0.25);
    expect(unarmed.length / rankers.length).toBeLessThan(dropWeaponShare + 0.25);
    const before = new Set(unarmed.map((f) => f.index));
    step(reg, u, ctx, 10);
    expect(new Set(reg.figures.filter((f) => f.flags & FLAG.unarmed).map((f) => f.index))).toEqual(before);
    expect(reg.figures.filter((f) => f.role !== "ranker").every((f) => !(f.flags & FLAG.unarmed))).toBe(true);
    u.routing = false;
    step(reg, u, ctx, 60);
    expect(reg.figures.some((f) => f.flags & FLAG.unarmed)).toBe(false);
  });

  it("never disarms cavalry", () => {
    for (let i = 0; i < 50; i++)
      expect(figureFlags({ model: "heavy", role: "ranker", rank: 0, seed: i / 50 }, "rout", true) & FLAG.unarmed).toBe(0);
  });
});

describe("pike blocks", () => {
  it("levels pikes in the front two ranks and holds the rest at the port", () => {
    const u = unit({ kind: "pike", alive: catalog.pike.people });
    const { ctx } = context([u]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 2);
    const pikemen = reg.figures.filter((f) => f.alive && f.role === "ranker");
    expect(Math.max(...pikemen.map((f) => f.rank))).toBeGreaterThanOrEqual(2);
    for (const f of pikemen) expect(!!(f.flags & FLAG.port)).toBe(f.rank >= 2);
    expect(figureFlags({ model: "line", role: "ranker", rank: 3, seed: 0.5 }, "melee", false) & FLAG.port).toBe(0);
  });
});

describe("volley ripple", () => {
  it("fires each file when the ripple reaches it, flank to flank, in step with its muzzle flash", () => {
    const enemy = unit({ id: 1, side: "red", x: 54, facing: Math.PI });
    const u = unit();
    const { ctx, events } = context([u, enemy]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 3);
    const eventTime = ctx.time;
    events.scan([{ id: 4, tick: ctx.tick, type: "volley", unit: 0, target: 1 } as Event], ctx.tick, id => id ?? -1);
    step(reg, u, ctx);
    const half = regimentFootprint("line", "line").front / 2;
    const firing = reg.figures.filter(f => f.alive && f.role === "ranker" && f.state === STATE.fire);
    expect(firing.length).toBeGreaterThan(4);
    for (const fig of firing) {
      const expected = eventTime + volleyDelay(reg.template.l[fig.slot], half) * ctx.secPerTick;
      expect(Math.abs(fig.start - expected)).toBeLessThanOrEqual(0.05);
    }
    const starts = firing.map(f => f.start);
    expect(Math.max(...starts) - Math.min(...starts)).toBeGreaterThan(volleyRippleTicks * ctx.secPerTick * 0.5);
  });

  it("recoils a gun exactly at its authoritative shot, its crew flinching just after", () => {
    const enemy = unit({ id: 1, side: "red", x: 80, facing: Math.PI });
    const u = unit({ kind: "field", alive: catalog.field.people });
    const { ctx, events } = context([u, enemy]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 3);
    const crew = reg.figures.filter(f => f.role !== "gun");
    expect(crew.length).toBeGreaterThan(0);
    for (const fig of crew) expect(fig.flags & FLAG.crew).toBe(FLAG.crew);
    expect(reg.figures.some(f => f.state === STATE.fire)).toBe(false);
    const eventTime = ctx.time;
    events.scan([{ id: 5, tick: ctx.tick, type: "cannon", unit: 0, target: 1 } as Event], ctx.tick, id => id ?? -1);
    step(reg, u, ctx);
    const gun = reg.figures.find(f => f.role === "gun")!;
    expect(gun.state).toBe(STATE.fire);
    expect(Math.abs(gun.start - eventTime)).toBeLessThanOrEqual(0.02);
    const flinching = crew.filter(f => f.state === STATE.fire);
    expect(flinching.length).toBeGreaterThan(0);
    for (const fig of flinching) {
      expect(fig.start).toBeGreaterThan(gun.start + 0.04);
      expect(fig.start).toBeLessThan(gun.start + 0.15);
    }
  });
});

describe("event → state mapping", () => {
  const base: ActivityInput = { routing: false, moving: false, charging: false, ranged: true, turning: false, speedFrac: 1,
    fireAge: -1, meleeAge: -1, fireWindow: 3, reloadWindow: 20, meleeWindow: 12 };
  it("maps authoritative state and events to regiment activity", () => {
    expect(regimentActivity(base)).toBe("idle");
    expect(regimentActivity({ ...base, fireAge: 1 })).toBe("fire");
    expect(regimentActivity({ ...base, fireAge: 10 })).toBe("reload");
    expect(regimentActivity({ ...base, meleeAge: 2 })).toBe("melee");
    expect(regimentActivity({ ...base, routing: true, meleeAge: 1 })).toBe("rout");
    expect(regimentActivity({ ...base, moving: true })).toBe("march");
    expect(regimentActivity({ ...base, moving: true, speedFrac: 1.5 })).toBe("run");
    expect(regimentActivity({ ...base, moving: true, charging: true })).toBe("charge");
    expect(regimentActivity({ ...base, turning: true })).toBe("turn");
  });

  it("maps activity to per-figure animation states", () => {
    const line = kindInfo("line");
    expect(figureState("fire", "ranker", line, 0, 0, 0)).toBe(STATE.fire);
    expect(figureState("fire", "ranker", line, 2, 0, 0)).toBe(STATE.reload);
    expect(figureState("fire", "standard", line, 0, 0, 0)).toBe(STATE.idle);
    expect(figureState("march", "ranker", line, 0, 0.5, 1)).toBe(STATE.march);
    expect(figureState("march", "ranker", line, 0, 0, 1)).toBe(STATE.idle);
    expect(figureState("melee", "ranker", line, 0, 0, 0)).toBe(STATE.melee);
    expect(figureState("rout", "ranker", line, 0, 1, 2)).toBe(STATE.rout);
    expect(figureState("fire", "gun", kindInfo("field"), 0, 0, 0)).toBe(STATE.fire);
    expect(figureState("charge", "ranker", kindInfo("heavy"), 0, 2, 2)).toBe(STATE.charge);
  });

  it("stops the gait immediately for a stationary authoritative volley", () => {
    const u = unit();
    const { ctx, events } = context([u]);
    const reg = new Regiment(0, u, "france", 1);
    step(reg, u, ctx, 2);
    const front = reg.figures.find(fig => fig.role === "ranker" && fig.rank === 0)!;
    // This is the previous frame's smoothed speed after a march has stopped.
    front.speed = 1;
    front.cycle = 0.4;
    events.scan([{ id: 1, tick: ctx.tick, type: "volley", unit: u.id, target: 1, killed: 0 }],
      ctx.tick, id => id ?? -1);
    step(reg, u, ctx);
    expect(reg.activity).toBe("fire");
    expect(front.speed).toBeGreaterThan(0.04);
    expect(front.state).toBe(STATE.fire);
    expect(front.cycle).toBe(0.4);
  });

  it("indexes the latest events per unit", () => {
    const ev = new EventIndex();
    ev.resize(2);
    ev.scan([
      { id: 1, tick: 5, type: "volley", unit: 0, target: 1, killed: 3 },
      { id: 2, tick: 7, type: "clash", unit: 1, target: 0, killed: 2 },
      { id: 3, tick: 99, type: "volley", unit: 0, target: 1, killed: 3 },
    ], 10, id => id ?? -1);
    expect(ev.fire[0]).toBe(5);
    expect(ev.melee[0]).toBe(7);
    expect(ev.melee[1]).toBe(7);
    expect(ev.loss[1]).toBe(5);
    expect(ev.lossSource[0]).toBe(1);
  });
});

describe("formation templates", () => {
  it("are cached, sized and front-to-back ordered", () => {
    const t = slotTemplate("line", "line", 36);
    expect(slotTemplate("line", "line", 36)).toBe(t);
    expect(t.n).toBe(36);
    for (let i = 0; i < t.n; i++) if (t.behind[i] >= 0) expect(t.f[t.behind[i]]).toBeLessThan(t.f[i]);
    const sq = slotTemplate("line", "square", 36);
    const faces = new Set(Array.from(sq.a).map(a => Math.round(a * 100)));
    expect(faces.size).toBe(4);
  });
});

describe("corpse pool", () => {
  it("never keeps more than cap settled bodies and recycles the oldest", () => {
    const pool = new CorpsePool(10, 4);
    for (let i = 0; i < 100; i++) pool.add("line", "blue", i, 0, 0, 0, 0.24, 0.5, i, i);
    expect(pool.settled).toBeLessThanOrEqual(10);
    expect(pool.items.length).toBeLessThanOrEqual(14);
    pool.update(1000);
    expect(pool.items.length).toBe(10);
    expect(pool.items[0].x).toBe(90);
  });

  it("keeps 250/500/900 fallen per quality preset and sinks only the oldest beyond that", () => {
    expect([corpseCapFor("low"), corpseCapFor("medium"), corpseCapFor("high")]).toEqual([250, 500, 900]);
    expect(corpseCapFor("unknown")).toBe(400);
    for (const quality of ["low", "medium", "high"] as const) {
      const cap = corpseCapFor(quality);
      const pool = new CorpsePool(cap);
      // A long 25v25 battle: far more casualties than the cap, one authoritative fall each.
      const deaths = cap + 300;
      for (let i = 0; i < deaths; i++) pool.add("line", i % 2 ? "red" : "blue", i, 0, 0, 0, .24, i, i, i * .01);
      expect(pool.settled).toBe(cap);
      pool.update(deaths * .01 + 10);
      expect(pool.items.length).toBe(cap);
      // The newest `cap` bodies remain, in order; the first 300 sank away.
      expect(pool.items[0].x).toBe(300);
      expect(pool.items[cap - 1].x).toBe(deaths - 1);
    }
  });
});
