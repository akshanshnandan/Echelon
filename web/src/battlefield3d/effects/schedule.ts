// Pure effect scheduling for the 3D battlefield. No three.js here: this module turns the
// authoritative event window into bounded, deterministic particle descriptions that the
// rendering layer (index.ts) samples every frame.
//
// Rules:
// - Effects spawn only from events in the recent window, each event exactly once (keyed by id).
// - Every particle is a pure function of (spawn parameters, tick - birth); variation is seeded by
//   the event id, so a backwards replay seek clears everything and rebuilds identical effects.
// - Pools are hard capped by the quality budgets; when full, the particle that would expire
//   soonest is replaced (or the newcomer dropped if it would expire sooner still).
import { artillery, mounted, type UnitKind } from "../../gameplay/catalog";
import { effectWindow } from "../../gameplay/effects";
import type { Event, Frame, Point, Unit } from "../../gameplay/field";
import { muzzleHeight, regimentFootprint, volleyDelay, type Layout } from "../scale";
import type { HeightSampler } from "../types";
import { seededRandom } from "./random";

export type Puff = {
  event: number;
  /** Tick at which the particle appears. */
  birth: number;
  /** Lifetime in ticks. */
  life: number;
  /** Spawn position (y is absolute height). */
  x: number; y: number; z: number;
  /** Constant velocity per tick, and downward acceleration per tick² (dirt clumps). */
  vx: number; vy: number; vz: number; gravity: number;
  /** Decaying burst displacement (muzzle blast pushing smoke forward). */
  bx: number; by: number; bz: number; burstTau: number;
  /** Asymptotic rise. */
  rise: number; riseTau: number;
  /** Multiplier on the battlefield wind drift. */
  wind: number;
  /** Lowest allowed height. */
  ground: number;
  size0: number; grow: number;
  alpha: number; fadeIn: number; fadePower: number;
  r: number; g: number; b: number;
  rot: number; spin: number;
  /** Texture tile: 0 soft puff, 1 flash. */
  tile: 0 | 1;
  additive: boolean;
  /** Lazily placed behind a moving unit when the particle is born. */
  follow?: { unit: number; back: number; side: number; lift: number };
  placed: boolean;
};

export type Segment = { t0: number; t1: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number; h: number };
export type Projectile = { event: number; birth: number; life: number; kind: "ball" | "arrow"; size: number; segments: Segment[] };
export type Decal = { event: number; birth: number; life: number; x: number; y: number; z: number; size: number; rot: number; alpha: number };

export type PuffSample = { x: number; y: number; z: number; size: number; alpha: number; rot: number };
export type ProjectileSample = { x: number; y: number; z: number; dx: number; dy: number; dz: number };

export type EffectBudgets = { smoke: number; sparks: number; dust: number; projectiles: number; decals: number };
export type SchedulerConfig = EffectBudgets & { heightAt: HeightSampler; window?: number; wind?: Point };

/** Battlefield wind in field units per tick (matches the 2D drift direction in map.ts). */
export const defaultWind: Point = { x: 0.075, y: -0.03 };

export function samplePuff(p: Puff, tick: number, wind: Point, out: PuffSample): boolean {
  const a = tick - p.birth;
  if (!p.placed || a < 0 || a >= p.life) return false;
  const k = 1 - Math.exp(-a / p.burstTau);
  const r = 1 - Math.exp(-a / p.riseTau);
  const u = a / p.life;
  out.x = p.x + p.vx * a + p.bx * k + wind.x * a * p.wind;
  out.z = p.z + p.vz * a + p.bz * k + wind.y * a * p.wind;
  out.y = Math.max(p.ground, p.y + p.vy * a - 0.5 * p.gravity * a * a + p.by * k + p.rise * r);
  // Fast early expansion, then a slow spread (smoke billows out of the muzzle, then hangs).
  out.size = p.size0 + p.grow * Math.pow(u, 0.4);
  out.alpha = p.alpha * (p.fadeIn > 0 ? Math.min(1, a / p.fadeIn) : 1) * Math.pow(1 - u, p.fadePower);
  out.rot = p.rot + p.spin * a;
  return out.alpha > 0.002;
}

export function sampleProjectile(p: Projectile, tick: number, out: ProjectileSample): boolean {
  const a = tick - p.birth;
  if (a < 0 || a >= p.life) return false;
  const s = p.segments.find(segment => a < segment.t1) ?? p.segments[p.segments.length - 1];
  const span = Math.max(1e-6, s.t1 - s.t0);
  const u = Math.min(1, Math.max(0, (a - s.t0) / span));
  out.x = s.ax + (s.bx - s.ax) * u;
  out.z = s.az + (s.bz - s.az) * u;
  out.y = s.ay + (s.by - s.ay) * u + 4 * s.h * u * (1 - u);
  out.dx = (s.bx - s.ax) / span;
  out.dz = (s.bz - s.az) / span;
  out.dy = ((s.by - s.ay) + 4 * s.h * (1 - 2 * u)) / span;
  return true;
}

export function sampleDecal(d: Decal, tick: number): number {
  const a = tick - d.birth;
  if (a < 0 || a >= d.life) return 0;
  const u = a / d.life;
  return d.alpha * Math.min(1, a / 0.8) * (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4);
}

/** A hard-capped pool. When full, the item that would expire soonest is replaced. */
export class Pool<T extends { birth: number; life: number }> {
  readonly items: T[] = [];
  constructor(readonly capacity: number) {}

  add(item: T): boolean {
    if (this.capacity <= 0 || item.life <= 0) return false;
    if (this.items.length < this.capacity) { this.items.push(item); return true; }
    let worst = -1, end = Infinity;
    for (let i = 0; i < this.items.length; i++) {
      const e = this.items[i].birth + this.items[i].life;
      if (e < end) { end = e; worst = i; }
    }
    if (worst < 0 || item.birth + item.life <= end) return false;
    this.items[worst] = item;
    return true;
  }

  cull(tick: number) {
    let n = 0;
    for (const item of this.items) if (tick < item.birth + item.life) this.items[n++] = item;
    this.items.length = n;
  }

  clear() { this.items.length = 0; }
  get size() { return this.items.length; }
}

const unitById = (frame: Frame, id: number | undefined): Unit | undefined =>
  id === undefined ? undefined : frame.units[id]?.id === id ? frame.units[id] : frame.units.find(unit => unit.id === id);

const layoutOf = (unit: Unit | undefined): Layout => {
  const formation = (unit as (Unit & { formation?: unknown }) | undefined)?.formation;
  return formation === "column" || formation === "square" ? formation : "line";
};

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

type Motion = { x: number; y: number; dx: number; dy: number; moving: boolean };

export class EffectScheduler {
  readonly smoke: Pool<Puff>;
  readonly dust: Pool<Puff>;
  readonly sparks: Pool<Puff>;
  readonly projectiles: Pool<Projectile>;
  readonly decals: Pool<Decal>;
  readonly wind: Point;
  readonly window: number;
  private readonly heightAt: HeightSampler;
  private readonly seen = new Map<number, number>();
  private readonly motion = new Map<number, Motion>();
  private lastTick = -Infinity;
  private readonly density: { smoke: number; sparks: number; dust: number; projectiles: number };

  constructor(config: SchedulerConfig) {
    const cap = (n: number) => Math.max(0, Math.floor(n));
    this.smoke = new Pool<Puff>(cap(config.smoke));
    this.dust = new Pool<Puff>(cap(config.dust));
    this.sparks = new Pool<Puff>(cap(config.sparks));
    this.projectiles = new Pool<Projectile>(cap(config.projectiles));
    this.decals = new Pool<Decal>(cap(config.decals));
    this.heightAt = config.heightAt;
    this.window = config.window ?? effectWindow;
    this.wind = config.wind ?? defaultWind;
    this.density = {
      smoke: clamp(config.smoke / 600, 0.12, 1), sparks: clamp(config.sparks / 180, 0.15, 1),
      dust: clamp(config.dust / 260, 0.12, 1), projectiles: clamp(config.projectiles / 108, 0.15, 1),
    };
  }

  /** Event ids already turned into effects (for tests and diagnostics). */
  get seenCount() { return this.seen.size; }

  clear() {
    this.smoke.clear(); this.dust.clear(); this.sparks.clear(); this.projectiles.clear(); this.decals.clear();
    this.seen.clear();
    this.motion.clear();
    this.lastTick = -Infinity;
  }

  update(frame: Frame, tick: number, recent: readonly Event[], reduced = false) {
    if (tick < this.lastTick - 1e-6) this.clear();
    const advanced = tick > this.lastTick + 1e-3;
    this.lastTick = tick;
    this.track(frame, advanced);
    for (const event of recent) {
      if (this.seen.has(event.id)) continue;
      const age = tick - event.tick;
      if (age < 0 || age > this.window) continue;
      this.seen.set(event.id, event.tick + this.window + 1);
      this.spawn(event, frame, reduced);
    }
    for (const pool of [this.smoke, this.dust, this.sparks]) {
      for (const puff of pool.items) if (!puff.placed && tick >= puff.birth) this.place(puff, frame);
      pool.cull(tick);
    }
    this.projectiles.cull(tick);
    this.decals.cull(tick);
    for (const [id, forget] of this.seen) if (tick > forget) this.seen.delete(id);
  }

  private track(frame: Frame, advanced: boolean) {
    for (const unit of frame.units) {
      const previous = this.motion.get(unit.id);
      if (!previous) {
        this.motion.set(unit.id, { x: unit.x, y: unit.y, dx: Math.cos(unit.facing), dy: Math.sin(unit.facing), moving: false });
        continue;
      }
      if (!advanced) continue;
      const dx = unit.x - previous.x, dy = unit.y - previous.y, d = Math.hypot(dx, dy);
      previous.moving = d > 1e-4;
      if (previous.moving) { previous.dx = dx / d; previous.dy = dy / d; }
      previous.x = unit.x; previous.y = unit.y;
    }
  }

  private place(puff: Puff, frame: Frame) {
    puff.placed = true;
    if (!puff.follow) return;
    const unit = unitById(frame, puff.follow.unit);
    const motion = unit && this.motion.get(unit.id);
    if (!unit || !motion || !motion.moving || !unit.alive) { puff.life = 0; return; }
    const fx = motion.dx, fy = motion.dy;
    const x = unit.x - fx * puff.follow.back - fy * puff.follow.side;
    const z = unit.y - fy * puff.follow.back + fx * puff.follow.side;
    const ground = this.heightAt(x, z);
    puff.x = x; puff.z = z; puff.y = ground + puff.follow.lift; puff.ground = ground + 0.03;
    // Trail puffs store their backward kick magnitude in bx until placed.
    const kick = Math.abs(puff.bx);
    puff.bx = -fx * kick; puff.bz = -fy * kick;
  }

  private spawn(event: Event, frame: Frame, reduced: boolean) {
    switch (event.type) {
      case "volley": return this.volley(event, frame, reduced);
      case "arrows": return this.arrows(event, frame, reduced);
      case "cannon": return this.cannon(event, frame, reduced);
      case "hoof": return this.trail(event, frame, reduced, { count: 2 + 4 * this.density.dust, span: 8, scale: 1 });
      case "route": return this.trail(event, frame, reduced, { count: 2 + 4 * this.density.dust, span: 10, scale: 0.8 });
      case "bayonet": return this.trail(event, frame, reduced, { count: 2 + 3 * this.density.dust, span: 8, scale: 0.75 });
      case "charge":
        this.trail(event, frame, reduced, { count: 4 + 10 * this.density.dust, span: 12, scale: 1.3 });
        if (event.killed !== undefined) this.contact(event, frame, reduced, 1.2);
        return;
      case "charge_hit": return this.contact(event, frame, reduced, 1.3);
      case "clash": return this.contact(event, frame, reduced, 1);
      case "bayonet_hit": return this.contact(event, frame, reduced, 0.9);
      default: return;
    }
  }

  /** Common geometry: origin, facing toward the target, footprint and front-rank centre. */
  private aim(event: Event, frame: Frame, fallbackKind: UnitKind) {
    const source = unitById(frame, event.unit);
    const target = unitById(frame, event.target);
    const origin = event.point ?? source;
    if (!origin) return null;
    const facing = target ? Math.atan2(target.y - origin.y, target.x - origin.x) : source?.facing ?? 0;
    const kind = source?.kind ?? fallbackKind;
    const footprint = regimentFootprint(kind, artillery(kind) || mounted(kind) ? "line" : layoutOf(source));
    const fx = Math.cos(facing), fy = Math.sin(facing);
    return { source, target, origin, kind, footprint, fx, fy, rx: -fy, ry: fx };
  }

  private puff(base: Partial<Puff> & Pick<Puff, "event" | "birth" | "life" | "x" | "y" | "z">): Puff {
    return {
      vx: 0, vy: 0, vz: 0, gravity: 0, bx: 0, by: 0, bz: 0, burstTau: 1.5, rise: 0, riseTau: 10, wind: 1,
      ground: base.y, size0: 0.3, grow: 1, alpha: 0.3, fadeIn: 0.5, fadePower: 1.4, r: 0.9, g: 0.89, b: 0.86,
      rot: 0, spin: 0, tile: 0, additive: false, placed: true, ...base,
    };
  }

  private volley(event: Event, frame: Frame, reduced: boolean) {
    const aim = this.aim(event, frame, "line");
    if (!aim) return;
    const { origin, footprint, fx, fy, rx, ry } = aim;
    const rand = seededRandom(event.id, 1);
    const cx = origin.x + fx * footprint.depth / 2, cz = origin.y + fy * footprint.depth / 2;
    const ground = this.heightAt(cx, cz);
    const flashes = reduced ? 1 : Math.round(clamp(this.density.sparks * 10, 3, 10));
    for (let i = 0; i < flashes; i++) {
      const s = (((i + 0.2 + rand() * 0.6) / flashes) - 0.5) * footprint.front * 0.94;
      const x = cx + rx * s + fx * 0.08, z = cz + ry * s + fy * 0.08;
      // The flash rolls down the line with the same delay as the musketeers' recoil (volleyDelay).
      const birth = event.tick + (reduced ? 0 : volleyDelay(s, footprint.front / 2) + rand() * 0.04);
      this.sparks.add(this.puff({ event: event.id, birth, life: 1.1 + rand() * 0.4,
        x, y: this.heightAt(x, z) + muzzleHeight, z, bx: fx * 0.08, bz: fy * 0.08, burstTau: 0.4, wind: 0,
        size0: 0.2 + rand() * 0.12, grow: -0.06, alpha: 1, fadeIn: 0, fadePower: 1.6, r: 1, g: 0.8, b: 0.45,
        rot: rand() * Math.PI * 2, tile: 1, additive: true }));
    }
    const puffs = reduced ? 1 : Math.round(clamp(4 + 10 * this.density.smoke, 3, 14));
    const size = reduced ? 1 : 1 / Math.sqrt(Math.max(0.4, this.density.smoke));
    for (let j = 0; j < puffs; j++) {
      const s = (((j + rand()) / puffs) - 0.5) * footprint.front;
      const x = cx + rx * s + fx * 0.15, z = cz + ry * s + fy * 0.15;
      const push = 0.35 + rand() * 0.6, shade = 0.84 + rand() * 0.08;
      this.smoke.add(this.puff({ event: event.id, birth: event.tick + (reduced ? rand() * 0.7 : volleyDelay(s, footprint.front / 2) + rand() * 0.15),
        life: reduced ? 6 : 32 + rand() * 16,
        x, y: ground + muzzleHeight - 0.04, z, ground: ground + 0.12,
        bx: fx * push + rx * (rand() - 0.5) * 0.2, by: 0.04, bz: fy * push + ry * (rand() - 0.5) * 0.2, burstTau: 1.6,
        rise: 0.2 + rand() * 0.35, riseTau: 14, wind: 0.8 + rand() * 0.4,
        size0: 0.36 * size, grow: (1.15 + rand() * 0.7) * size, alpha: 0.28, fadeIn: 0.6, fadePower: 1.3,
        r: shade, g: shade - 0.01, b: shade - 0.04, rot: rand() * Math.PI * 2, spin: (rand() - 0.5) * 0.04 }));
    }
  }

  private arrows(event: Event, frame: Frame, reduced: boolean) {
    const aim = this.aim(event, frame, "archer");
    if (!aim?.target) return;
    const { origin, footprint, target, fx, fy, rx, ry } = aim;
    const rand = seededRandom(event.id, 2);
    const count = reduced ? 3 : Math.round(clamp(this.density.projectiles * 12, 4, 12));
    const cx = origin.x + fx * footprint.depth / 2, cz = origin.y + fy * footprint.depth / 2;
    for (let k = 0; k < count; k++) {
      const s = (((k + rand()) / count) - 0.5) * footprint.front * 0.9;
      const ax = cx + rx * s, az = cz + ry * s;
      const angle = rand() * Math.PI * 2, radius = Math.sqrt(rand()) * 1.15;
      const bx = target.x + Math.cos(angle) * radius, bz = target.y + Math.sin(angle) * radius;
      const dist = Math.hypot(bx - ax, bz - az);
      const flight = 1.4 + dist / 10;
      this.projectiles.add({ event: event.id, birth: event.tick + rand() * 0.7, life: flight, kind: "arrow", size: 1,
        segments: [{ t0: 0, t1: flight, ax, ay: this.heightAt(ax, az) + 0.38, az, bx, by: this.heightAt(bx, bz) + 0.04, bz,
          h: 0.9 + dist * 0.18 }] });
    }
  }

  private cannon(event: Event, frame: Frame, reduced: boolean) {
    const aim = this.aim(event, frame, "field");
    if (!aim) return;
    const { origin, target, kind, fx, fy, rx, ry } = aim;
    const siege = kind === "siege";
    const rand = seededRandom(event.id, 3);
    const mx = origin.x + fx * 0.6, mz = origin.y + fy * 0.6;
    const ground = this.heightAt(mx, mz);
    const my = ground + (siege ? 0.24 : 0.2);
    // Gun flash: one bright tongue plus a few sparks; no fireballs.
    this.sparks.add(this.puff({ event: event.id, birth: event.tick, life: 1.3, x: mx + fx * 0.12, y: my, z: mz + fy * 0.12,
      bx: fx * 0.25, bz: fy * 0.25, burstTau: 0.5, wind: 0, size0: siege ? 1.15 : 0.85, grow: -0.3, alpha: 1, fadeIn: 0, fadePower: 1.8,
      r: 1, g: 0.78, b: 0.42, rot: rand() * Math.PI * 2, tile: 1, additive: true }));
    if (!reduced) for (let i = 0; i < 3; i++) {
      this.sparks.add(this.puff({ event: event.id, birth: event.tick + rand() * 0.3, life: 0.8 + rand() * 0.5,
        x: mx + fx * 0.3, y: my, z: mz + fy * 0.3, bx: fx * (0.4 + rand() * 0.5) + rx * (rand() - 0.5) * 0.3,
        by: 0.05 + rand() * 0.1, bz: fy * (0.4 + rand() * 0.5) + ry * (rand() - 0.5) * 0.3, burstTau: 0.5, wind: 0,
        size0: 0.22 + rand() * 0.1, grow: -0.1, alpha: 0.9, fadeIn: 0, fadePower: 1.5, r: 1, g: 0.72, b: 0.36,
        rot: rand() * Math.PI * 2, tile: 1, additive: true }));
    }
    const heavy = siege ? 1.25 : 1;
    const puffs = reduced ? 1 : Math.round(clamp((5 + 9 * this.density.smoke) * (siege ? 1.4 : 1), 4, 16));
    const size = (reduced ? 1.2 : 1 / Math.sqrt(Math.max(0.4, this.density.smoke))) * heavy;
    for (let j = 0; j < puffs; j++) {
      const reach = 0.5 + rand() * 1.9 * heavy, spread = (rand() - 0.5) * 0.9 * heavy, shade = 0.78 + rand() * 0.08;
      this.smoke.add(this.puff({ event: event.id, birth: event.tick + rand() * 0.5, life: reduced ? 8 : 44 + rand() * 18,
        x: mx, y: my, z: mz, ground: ground + 0.15, bx: fx * reach + rx * spread, by: 0.08 + rand() * 0.25,
        bz: fy * reach + ry * spread, burstTau: 1.3, rise: 0.25 + rand() * 0.45, riseTau: 18, wind: 0.8 + rand() * 0.4,
        size0: 0.55 * size, grow: (2.0 + rand() * 1.2) * size, alpha: 0.3, fadeIn: 0.4, fadePower: 1.25,
        r: shade, g: shade - 0.01, b: shade - 0.03, rot: rand() * Math.PI * 2, spin: (rand() - 0.5) * 0.03 }));
    }
    // Muzzle blast: a low fan of dust and torn turf kicked up from the ground in front of the gun.
    if (!reduced) {
      const blast = seededRandom(event.id, 7);
      const clumps = Math.round(clamp((3 + 4 * this.density.dust) * heavy, 2, 8));
      for (let i = 0; i < clumps; i++) {
        const ahead = 0.35 + blast() * 0.6, side = (blast() - 0.5) * 0.7 * heavy;
        const x = mx + fx * ahead + rx * side, z = mz + fy * ahead + ry * side, g = this.heightAt(x, z);
        const push = 0.4 + blast() * 0.8, shade = 0.56 + blast() * 0.1;
        this.dust.add(this.puff({ event: event.id, birth: event.tick + blast() * 0.15, life: 6 + blast() * 5,
          x, y: g + 0.04, z, ground: g + 0.03, bx: fx * push + rx * side * 0.6, by: 0.05 + blast() * 0.08, bz: fy * push + ry * side * 0.6,
          burstTau: 0.6, rise: 0.05, riseTau: 8, wind: 0.6, size0: 0.22 * heavy, grow: 0.9 * heavy, alpha: 0.26, fadeIn: 0.1, fadePower: 1.5,
          r: shade + 0.06, g: shade, b: shade - 0.1, rot: blast() * Math.PI * 2, spin: (blast() - 0.5) * 0.05 }));
      }
    }
    this.roundshot(event, rand, { x: mx, y: my, z: mz }, target, fx, fy, siege, reduced);
  }

  /** Solid shot on a ballistic arc that grazes short of the target and skips through it. */
  private roundshot(event: Event, rand: () => number, muzzle: { x: number; y: number; z: number }, target: Unit | undefined,
    fx: number, fy: number, siege: boolean, reduced: boolean) {
    const aimX = target ? target.x + (rand() - 0.5) * 1.6 : muzzle.x + fx * 20;
    const aimZ = target ? target.y + (rand() - 0.5) * 1.6 : muzzle.z + fy * 20;
    const dist = Math.max(2, Math.hypot(aimX - muzzle.x, aimZ - muzzle.z));
    const dx = (aimX - muzzle.x) / dist, dz = (aimZ - muzzle.z) / dist;
    const radius = siege ? 0.09 : 0.07;
    const segments: Segment[] = [];
    let x = muzzle.x, y = muzzle.y, z = muzzle.z, t = 0;
    let length = dist * (siege ? 0.9 + rand() * 0.1 : 0.78 + rand() * 0.12);
    let height = siege ? 0.6 + dist * 0.08 : 0.25 + dist * 0.012;
    let speed = siege ? 8 : 11;
    const bounces = siege ? 2 : 3;
    for (let b = 0; b <= bounces; b++) {
      const nx = x + dx * length, nz = z + dz * length;
      const ny = this.heightAt(nx, nz) + radius;
      const duration = length / speed;
      segments.push({ t0: t, t1: t + duration, ax: x, ay: y, az: z, bx: nx, by: ny, bz: nz, h: height });
      t += duration;
      x = nx; y = ny; z = nz;
      if (!reduced) this.graze(event, rand, x, y - radius, z, dx, dz, event.tick + t, siege, b);
      length = (b === 0 ? dist * (siege ? 0.3 : 0.35) : length * 0.5) + 0.3;
      height = b === 0 ? (siege ? 0.35 : 0.22) : height * 0.45;
      speed *= 0.72;
    }
    // Final roll along the ground before the ball comes to rest.
    const rx = x + dx * length * 0.6, rz = z + dz * length * 0.6;
    segments.push({ t0: t, t1: t + 1.5, ax: x, ay: y, az: z, bx: rx, by: this.heightAt(rx, rz) + radius, bz: rz, h: 0 });
    t += 1.5;
    this.projectiles.add({ event: event.id, birth: event.tick + 0.05, life: t, kind: "ball", size: radius, segments });
  }

  private graze(event: Event, rand: () => number, x: number, ground: number, z: number, dx: number, dz: number,
    birth: number, siege: boolean, bounce: number) {
    const clumps = Math.round(clamp((4 + 4 * this.density.dust) * (siege ? 1.4 : 1) * (bounce === 0 ? 1 : 0.6), 2, 10));
    for (let i = 0; i < clumps; i++) {
      const vy = 0.22 + rand() * 0.24, side = (rand() - 0.5) * 0.18, gravity = 0.11;
      this.dust.add(this.puff({ event: event.id, birth, life: 2 * vy / gravity + 1.5, x, y: ground + 0.03, z, ground: ground + 0.03,
        vx: dx * (0.05 + rand() * 0.12) - dz * side, vy, vz: dz * (0.05 + rand() * 0.12) + dx * side, gravity, wind: 0,
        size0: 0.06 + rand() * 0.06, grow: 0.03, alpha: 0.9, fadeIn: 0, fadePower: 0.6,
        r: 0.34 + rand() * 0.06, g: 0.26 + rand() * 0.04, b: 0.17, rot: rand() * Math.PI * 2 }));
    }
    for (let i = 0; i < (siege ? 3 : 2); i++) {
      const shade = 0.7 + rand() * 0.08;
      this.dust.add(this.puff({ event: event.id, birth: birth + rand() * 0.3, life: 14 + rand() * 6, x, y: ground + 0.12, z,
        ground: ground + 0.08, bx: dx * 0.3, by: 0.12, bz: dz * 0.3, rise: 0.25, riseTau: 6, wind: 0.6,
        size0: 0.25, grow: siege ? 1.1 : 0.85, alpha: 0.3, fadeIn: 0.3, fadePower: 1.5,
        r: shade, g: shade * 0.86, b: shade * 0.66, rot: rand() * Math.PI * 2, spin: (rand() - 0.5) * 0.04 }));
    }
    if (bounce < 2) this.decals.add({ event: event.id, birth, life: 150, x, y: ground + 0.025, z,
      size: (siege ? 1.1 : 0.75) * (bounce === 0 ? 1 : 0.7) * (0.85 + rand() * 0.3), rot: rand() * Math.PI * 2, alpha: 0.75 });
  }

  /** Dust kicked up behind a moving unit over `span` ticks (placed when each puff is born). */
  private trail(event: Event, frame: Frame, reduced: boolean, options: { count: number; span: number; scale: number }) {
    if (event.unit === undefined) return;
    const unit = unitById(frame, event.unit);
    const footprint = regimentFootprint(unit?.kind ?? "light", layoutOf(unit));
    const rand = seededRandom(event.id, 4);
    const count = reduced ? 1 : Math.round(clamp(options.count, 1, 14));
    const fallback = event.point ?? unit ?? { x: 0, y: 0 };
    for (let i = 0; i < count; i++) {
      const shade = 0.76 + rand() * 0.1;
      this.dust.add(this.puff({ event: event.id, birth: event.tick + (i + rand() * 0.8) / count * options.span,
        life: (14 + rand() * 8) * (reduced ? 0.5 : 1), x: fallback.x, y: 0, z: fallback.y, placed: false,
        follow: { unit: event.unit, back: footprint.depth / 2 + 0.1 + rand() * 0.35, side: (rand() - 0.5) * footprint.front * 0.9, lift: 0.08 },
        bx: 0.25 + rand() * 0.3, by: 0.06, burstTau: 3, rise: 0.25 + rand() * 0.2, riseTau: 8, wind: 0.6,
        size0: 0.35 * options.scale, grow: (1.0 + rand() * 0.5) * options.scale, alpha: 0.3, fadeIn: 0.8, fadePower: 1.5,
        r: shade, g: shade * 0.9, b: shade * 0.72, rot: rand() * Math.PI * 2, spin: (rand() - 0.5) * 0.05 }));
    }
  }

  /** Small dust and powder haze where two bodies meet. */
  private contact(event: Event, frame: Frame, reduced: boolean, scale: number) {
    const source = unitById(frame, event.unit);
    const target = unitById(frame, event.target);
    const from = event.point ?? source;
    if (!from) return;
    let cx = from.x, cz = from.y, nx = 1, nz = 0;
    if (target) {
      const dx = from.x - target.x, dz = from.y - target.y, d = Math.hypot(dx, dz) || 1;
      nx = dx / d; nz = dz / d;
      const reach = Math.min(d / 2, 0.6);
      cx = target.x + nx * reach; cz = target.y + nz * reach;
    }
    const rand = seededRandom(event.id, 5);
    const count = reduced ? 1 : Math.round(clamp((3 + 5 * this.density.dust) * scale, 2, 10));
    const smoky = event.type === "bayonet_hit" || event.type === "clash";
    for (let i = 0; i < count; i++) {
      const s = (rand() - 0.5) * 1.6 * scale;
      const x = cx - nz * s + (rand() - 0.5) * 0.3, z = cz + nx * s + (rand() - 0.5) * 0.3;
      const ground = this.heightAt(x, z);
      const grey = smoky && rand() < 0.4;
      const shade = grey ? 0.84 + rand() * 0.06 : 0.76 + rand() * 0.1;
      this.dust.add(this.puff({ event: event.id, birth: event.tick + rand() * 1.5, life: (10 + rand() * 6) * (reduced ? 0.5 : 1),
        x, y: ground + 0.1, z, ground: ground + 0.06, rise: 0.3 + rand() * 0.2, riseTau: 6, wind: 0.7,
        size0: 0.32 * scale, grow: 0.9 * scale, alpha: 0.3, fadeIn: 0.5, fadePower: 1.5,
        r: shade, g: grey ? shade : shade * 0.9, b: grey ? shade - 0.03 : shade * 0.72,
        rot: rand() * Math.PI * 2, spin: (rand() - 0.5) * 0.05 }));
    }
  }
}
