// Pure presentation logic for the 3D army layer: how many figures a regiment shows, where each
// figure stands, which figure falls when the simulation reports losses, and which animation
// state each figure plays. Nothing here touches three.js or the simulation; it only reads the
// sampled Frame and the authoritative recent Event window. Original code, no external assets.
//
// Casualty honesty: a regiment's visible figure count is ceil(total * alive / fullStrength).
// A figure falls only when `alive` crosses one of those thresholds, and the fall is attributed
// to the most recent authoritative loss event that targeted the regiment.
import { artillery, catalog, mounted, type UnitKind } from "../../gameplay/catalog";
import { specialRegiments, type FactionId, type SpecialRegimentId } from "../../gameplay/factions";
import type { Event, Side, Unit } from "../../gameplay/field";
import { regimentFootprint, volleyDelay, type Layout } from "../scale";

/** Animation state ids shared with the vertex shader (see materials.ts). */
export const STATE = { idle: 0, march: 1, run: 2, charge: 3, fire: 4, reload: 5, melee: 6, rout: 7, fall: 8, turn: 9 } as const;
/** Per-instance flag bits shared with the vertex shader. */
export const FLAG = { drum: 1, bow: 2, upright: 4, sword: 8, port: 16, unarmed: 32, crew: 64 } as const;

/** Share of routing rankers that have thrown their weapon away (presentation only). */
export const dropWeaponShare = 0.6;

/**
 * Per-figure flag bits. Pike blocks level their pikes in the front two ranks only; the ranks
 * behind hold theirs raised at the port. Routing rankers (foot) mostly throw their weapons away.
 * Ideas from Echelon's trailer renderer (trailers/engine/army.js, b5fabbe).
 */
export function figureFlags(fig: Pick<Figure, "model" | "role" | "rank" | "seed">, activity: Activity, horse: boolean): number {
  let flags = 0;
  if (fig.model === "archer") flags |= FLAG.bow;
  if (fig.role === "standard") flags |= FLAG.upright;
  else if (fig.role === "officer" || fig.model === "light" || fig.model === "heavy") flags |= FLAG.sword;
  if (fig.role === "drummer" && (activity === "march" || activity === "run" || activity === "charge" ||
    activity === "fire" || activity === "melee")) flags |= FLAG.drum;
  if (fig.model === "pike" && fig.role === "ranker" && fig.rank >= 2) flags |= FLAG.port;
  if (activity === "rout" && fig.role === "ranker" && !horse && noise(Math.floor(fig.seed * 16777216) + 0x9e37) < dropWeaponShare) flags |= FLAG.unarmed;
  // Gun crews flinch away from their piece when it fires and work the rammer while it reloads.
  if (fig.model === "crew") flags |= FLAG.crew;
  return flags;
}

export type ModelId =
  | "line" | "landwehr" | "elite" | "pike" | "archer" | "rifle"
  | "officer" | "drummer" | "standard"
  | "light" | "heavy" | "lightStandard" | "heavyStandard"
  | "gun" | "crew";
export const modelIds: readonly ModelId[] = ["line", "landwehr", "elite", "pike", "archer", "rifle", "officer", "drummer",
  "standard", "light", "heavy", "lightStandard", "heavyStandard", "gun", "crew"];
export type Role = "ranker" | "officer" | "drummer" | "standard" | "gun";
export type Activity = "idle" | "march" | "run" | "charge" | "fire" | "reload" | "melee" | "rout" | "turn";

/** The optional v4/v5 fields the presentation reads from a sampled unit. */
export type UnitView = Unit & {
  formation?: Layout; pendingFormation?: Layout | null; faction?: FactionId; special?: SpecialRegimentId | null;
  chargeApproach?: string | null; entrenched?: boolean;
};

const TAU = Math.PI * 2;
/** Field units per model unit for every figure model (a 1.75-unit man is `soldierHeight` tall). */
export const figureScale = 0.24;
export const gunScale = (kind: UnitKind) => kind === "siege" ? 0.34 : 0.28;
/**
 * Model-space radius of a gun wheel (models.ts lays the carriage out from it) and the ground it
 * covers per turn, in field units. 0.58 makes the wheel about 0.77 of a man's height, close to a
 * Napoleonic field gun's (about 1.4 m wheels), so the piece reads as a wheeled gun at range.
 */
export const gunWheelRadius = 0.58;
export const gunWheelStride = (kind: UnitKind) => 2 * Math.PI * gunWheelRadius * gunScale(kind);

/**
 * Legibility boost for distant figures (visual only). From `farBoostStart` units from the camera
 * a figure is drawn progressively larger, easing out to 1.6x by 60 units: at the opening command
 * view (about 30 units, M-A4) a soldier is about 1.3x, so ranks, coats and colours read as men
 * rather than specks; close-up and ground-level views are untouched. Slot positions are unchanged,
 * so a formation keeps its true frontage and footprint; like the side tint, it is an RTS
 * readability aid, not a change in unit size or in what can be hit or seen.
 */
export const farBoostStart = 16;
export function farFigureBoost(distance: number) {
  const t = Math.min(1, Math.max(0, (distance - farBoostStart) / 44));
  return 1 + .6 * t * (2 - t);
}

export function noise(seed: number) {
  const mixed = Math.imul(Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) ^ (seed << 7), 0x45d9f3b);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}
export const angleDiff = (a: number, b: number) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
};

export function fullStrength(kind: UnitKind, special?: SpecialRegimentId | null) {
  return special ? specialRegiments[special].people : catalog[kind].people;
}

const baseRankers: Record<UnitKind, number> = { line: 36, elite: 30, pike: 40, archer: 24, light: 16, heavy: 14, field: 6, siege: 6 };
/** Rank-and-file figures at full strength (command figures are extra). */
export function rankersFull(kind: UnitKind, special: SpecialRegimentId | null | undefined, scale: number) {
  const s = Math.max(0.25, Math.min(1.5, scale));
  if (artillery(kind)) return Math.max(3, Math.min(6, Math.round(6 * s)));
  const base = special === "landwehr" ? 42 : baseRankers[kind];
  return Math.max(6, Math.round(base * s));
}
/** Command figures in the order they survive: the first entry is the last to fall. */
export function commandRoles(kind: UnitKind): readonly Role[] {
  if (artillery(kind)) return ["gun"];
  if (mounted(kind)) return ["standard", "officer"];
  return ["standard", "officer", "drummer"];
}
/** Figures shown for a regiment: monotonic in alive, at least one while anyone lives. */
export function visibleFigures(alive: number, full: number, total: number) {
  if (!(alive > 0) || total <= 0) return 0;
  return Math.max(1, Math.min(total, Math.ceil(total * alive / Math.max(1, full) - 1e-9)));
}

export function rankerModel(kind: UnitKind, special?: SpecialRegimentId | null): ModelId {
  if (artillery(kind)) return "crew";
  if (kind === "line") return special === "landwehr" ? "landwehr" : "line";
  if (kind === "archer") return special === "rifles" ? "rifle" : "archer";
  return kind;
}
export function commandModel(role: Role, kind: UnitKind, special?: SpecialRegimentId | null): ModelId {
  if (role === "gun") return "gun";
  if (mounted(kind)) return role === "standard" ? (kind === "light" ? "lightStandard" : "heavyStandard") : kind as ModelId;
  if (role === "ranker") return rankerModel(kind, special);
  return role;
}
/** Routing regiments run for their own side's edge: Blue toward x = 0, Red toward the far edge. */
export const routFacing = (side: Side) => side === "blue" ? Math.PI : 0;

// ---------------------------------------------------------------- formation templates

export type Template = {
  n: number;
  f: Float32Array; l: Float32Array; a: Float32Array; rank: Uint8Array;
  /** Slot directly behind (same file, next rank), or -1. */
  behind: Int16Array;
  /** Slot at the mirrored position (about-face), or -1. */
  mirror: Int16Array;
  front: number; rear: number; half: number;
};
const templates = new Map<string, Template>();
const rankDepth: Record<UnitKind, number> = { line: 3, elite: 3, pike: 4, archer: 2, light: 2, heavy: 2, field: 1, siege: 1 };

function centreOut(count: number): number[] {
  const order: number[] = [];
  const mid = (count - 1) / 2;
  const files = Array.from({ length: count }, (_, i) => i);
  files.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
  for (const f of files) order.push(f);
  return order;
}

/** Stable slot template in regiment-local units (+f = facing direction, +l = right). */
export function slotTemplate(kind: UnitKind, layout: Layout, n: number): Template {
  const key = `${kind}|${layout}|${n}`;
  const cached = templates.get(key);
  if (cached) return cached;
  const f = new Float32Array(n), l = new Float32Array(n), a = new Float32Array(n), rank = new Uint8Array(n);
  let k = 0;
  const put = (ff: number, ll: number, aa: number, r: number) => { if (k < n) { f[k] = ff; l[k] = ll; a[k] = aa; rank[k] = r; k++; } };
  if (artillery(kind)) {
    const s = kind === "siege" ? 1.2 : 1;
    const crew: [number, number, number][] = [[0.62, 0.17, -Math.PI / 2], [0.62, -0.17, Math.PI / 2], [0.1, 0.31, 0], [0.1, -0.31, 0],
      [-0.48, 0.13, 0], [-0.66, -0.22, 0]];
    for (const [ff, ll, aa] of crew) put(ff * s, ll * s, aa, 0);
  } else if (layout === "square" && !mounted(kind)) {
    const fp = regimentFootprint(kind, "square");
    const perFace = Math.ceil(n / 4), deep = perFace >= 6 ? 2 : 1, perRow = Math.ceil(perFace / deep);
    const half = fp.front / 2, spacing = (fp.front * 0.86) / Math.max(1, perRow);
    for (let d = 0; d < deep; d++) for (const j of centreOut(perRow)) for (let face = 0; face < 4; face++) {
      const f0 = half - d * 0.17, l0 = (j - (perRow - 1) / 2) * spacing, ang = face * Math.PI / 2;
      const c = Math.cos(ang), sn = Math.sin(ang);
      put(f0 * c - l0 * sn, f0 * sn + l0 * c, ang, d);
    }
  } else {
    const fp = regimentFootprint(kind, layout);
    const ranks = layout === "column" ? Math.max(1, Math.ceil(n / (mounted(kind) ? 3 : 6)))
      : Math.max(1, Math.min(rankDepth[kind], Math.ceil(n / 2)));
    const files = Math.ceil(n / ranks);
    const fileSp = fp.front / files, rankSp = Math.min(fp.depth / ranks, mounted(kind) ? 0.7 : 0.34);
    for (let r = 0; r < ranks; r++) for (const file of centreOut(files))
      put(((ranks - 1) / 2 - r) * rankSp, (file - (files - 1) / 2) * fileSp, 0, r);
  }
  const behind = new Int16Array(n).fill(-1), mirror = new Int16Array(n).fill(-1);
  let front = -Infinity, rear = Infinity, half = 0;
  for (let i = 0; i < n; i++) {
    front = Math.max(front, f[i]); rear = Math.min(rear, f[i]); half = Math.max(half, Math.abs(l[i]));
    const fx = Math.cos(a[i]), fy = Math.sin(a[i]);
    let best = -1, bestD = Infinity, mBest = -1, mD = Infinity;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const df = f[j] - f[i], dl = l[j] - l[i];
      const along = df * fx + dl * fy, across = -df * fy + dl * fx;
      if (a[j] === a[i] && along < -0.05 && Math.abs(across) < 0.06) {
        const d = -along;
        if (d < bestD) { bestD = d; best = j; }
      }
      const md = Math.hypot(f[j] + f[i], l[j] + l[i]);
      if (md < mD) { mD = md; mBest = j; }
    }
    behind[i] = best;
    if (!artillery(kind)) mirror[i] = Math.hypot(2 * f[i], 2 * l[i]) < 1e-6 ? i : mBest;
  }
  const template = { n, f, l, a, rank, behind, mirror, front, rear, half };
  templates.set(key, template);
  return template;
}

/** Local position of a command figure for the current layout. */
export function commandSlot(role: Role, kind: UnitKind, layout: Layout, t: Template, out: { f: number; l: number; a: number }) {
  out.a = 0;
  if (role === "gun") { out.f = 0.14; out.l = 0; return out; }
  const horse = mounted(kind);
  if (layout === "square" && !horse) {
    out.f = role === "officer" ? 0.14 : role === "drummer" ? -0.1 : 0;
    out.l = role === "officer" ? 0.1 : role === "drummer" ? 0.16 : -0.08;
    return out;
  }
  if (role === "officer") { out.f = t.front + (horse ? 0.55 : 0.26); out.l = horse ? 0 : Math.min(0.3, t.half * 0.2); }
  else if (role === "standard") { out.f = t.rear - (horse ? 0.55 : 0.24); out.l = 0; }
  else { out.f = t.rear - 0.24; out.l = 0.2; }
  return out;
}

// ---------------------------------------------------------------- events → activity

const fireTypes = new Set(["volley", "arrows", "cannon"]);
const meleeTypes = new Set(["clash", "charge_hit", "bayonet_hit"]);
const chargeTypes = new Set(["charge", "bayonet", "charge_prepare"]);

/** Latest relevant authoritative event ticks per unit index, rebuilt from `recent` each frame. */
export class EventIndex {
  fire = new Float64Array(0);
  melee = new Float64Array(0);
  charge = new Float64Array(0);
  loss = new Float64Array(0);
  lossSource = new Int32Array(0);
  lossId = new Float64Array(0);

  resize(n: number) {
    if (this.fire.length === n) return;
    this.fire = new Float64Array(n); this.melee = new Float64Array(n); this.charge = new Float64Array(n);
    this.loss = new Float64Array(n); this.lossSource = new Int32Array(n); this.lossId = new Float64Array(n);
  }

  scan(recent: readonly Event[], tick: number, indexOf: (id: number | undefined) => number) {
    this.fire.fill(-Infinity); this.melee.fill(-Infinity); this.charge.fill(-Infinity); this.loss.fill(-Infinity);
    this.lossSource.fill(-1); this.lossId.fill(-1);
    for (let i = 0; i < recent.length; i++) {
      const e = recent[i];
      if (e.tick > tick + 1e-6) continue;
      const u = indexOf(e.unit), t = indexOf(e.target);
      const losses = (e.killed ?? 0) + (e.wounded ?? 0) > 0;
      if (fireTypes.has(e.type)) { if (u >= 0 && e.tick > this.fire[u]) this.fire[u] = e.tick; }
      else if (meleeTypes.has(e.type) || (e.type === "charge" && losses)) {
        if (u >= 0 && e.tick > this.melee[u]) this.melee[u] = e.tick;
        if (t >= 0 && e.tick > this.melee[t]) this.melee[t] = e.tick;
      } else if (chargeTypes.has(e.type)) { if (u >= 0 && e.tick > this.charge[u]) this.charge[u] = e.tick; }
      if (losses && t >= 0 && e.tick >= this.loss[t]) { this.loss[t] = e.tick; this.lossSource[t] = u; this.lossId[t] = e.id; }
    }
  }
}

export type ActivityInput = {
  routing: boolean; moving: boolean; charging: boolean; ranged: boolean; turning: boolean;
  /** Unit speed relative to its catalogue speed (1 = normal pace). */
  speedFrac: number;
  fireAge: number; meleeAge: number;
  fireWindow: number; reloadWindow: number; meleeWindow: number;
};
/** Regiment-level activity from authoritative state and the recent event window. */
export function regimentActivity(a: ActivityInput): Activity {
  if (a.routing) return "rout";
  const melee = a.meleeAge >= 0 && a.meleeAge <= a.meleeWindow;
  const fire = a.ranged && a.fireAge >= 0 && a.fireAge <= a.fireWindow;
  if (melee && (!fire || a.meleeAge <= a.fireAge)) return "melee";
  if (fire) return "fire";
  if (a.moving) return a.charging ? "charge" : a.speedFrac > 1.15 ? "run" : "march";
  if (a.ranged && a.fireAge >= 0 && a.fireAge <= a.reloadWindow) return "reload";
  if (a.turning) return "turn";
  return "idle";
}

export type FigureKindInfo = { horse: boolean; gun: boolean; musket: boolean; bow: boolean; fireRanks: number };
export function kindInfo(kind: UnitKind, special?: SpecialRegimentId | null): FigureKindInfo {
  const bow = kind === "archer" && special !== "rifles";
  return { horse: mounted(kind), gun: artillery(kind), musket: kind === "line" || kind === "elite" || (kind === "archer" && !bow),
    bow, fireRanks: kind === "archer" ? 9 : 2 };
}

/**
 * Per-figure animation state. `moving` is the figure's own speed in field units per second, so a
 * figure closing up a rank walks even while its regiment stands, and nobody marches on the spot.
 */
export function figureState(activity: Activity, role: Role, info: FigureKindInfo, rank: number, speed: number, speedFrac: number): number {
  const walking = speed > 0.04;
  // The gun itself: recoil on its own discharge; wheels roll when the piece is moved.
  if (role === "gun") return activity === "fire" && !walking ? STATE.fire : walking ? STATE.march : STATE.idle;
  const locomotion = (wanted: Activity) => {
    if (!walking) return STATE.idle;
    if (wanted === "rout") return STATE.rout;
    if (wanted === "charge") return STATE.charge;
    if (info.horse) return wanted === "run" || speedFrac > 0.7 ? STATE.run : STATE.march;
    return wanted === "run" ? STATE.run : STATE.march;
  };
  switch (activity) {
    case "rout": return walking ? STATE.rout : STATE.idle;
    case "march": case "run": case "charge": return locomotion(activity);
    case "melee":
      if (role === "standard" || role === "drummer") return STATE.idle;
      if (info.gun) return walking ? STATE.march : STATE.idle;
      return STATE.melee;
    case "fire":
      if (walking) return STATE.march;
      // Crews stand clear and flinch at the discharge (FLAG.crew, timed to the gun's fire start).
      if (info.gun) return role === "ranker" ? STATE.fire : STATE.idle;
      if (role === "officer") return info.horse ? STATE.idle : STATE.fire;
      if (role !== "ranker" || info.horse) return STATE.idle;
      if (info.bow) return STATE.fire;
      if (!info.musket) return STATE.idle;
      return rank < info.fireRanks ? STATE.fire : STATE.reload;
    case "reload":
      if (walking) return STATE.march;
      if (info.gun) return role === "ranker" && rank === 0 ? STATE.melee : STATE.idle;
      if (role !== "ranker" || info.horse || (!info.musket && !info.bow)) return STATE.idle;
      return STATE.reload;
    case "turn": return walking ? STATE.march : STATE.turn;
    default: return walking ? STATE.march : STATE.idle;
  }
}

/** Gait cycles per second for a figure moving at `speed` field units per second. */
export function gaitRate(state: number, horse: boolean, speed: number) {
  const stride = horse ? (state === STATE.march ? 0.42 : state === STATE.run ? 0.62 : 0.95)
    : (state === STATE.march ? 0.34 : 0.5);
  return Math.max(0.45, Math.min(3.2, speed / stride));
}

// ---------------------------------------------------------------- regiment state

export type Figure = {
  index: number; role: Role; model: ModelId; slot: number; alive: boolean;
  x: number; z: number; y: number; facing: number; hx: number; hz: number;
  speed: number; cycle: number; seed: number; state: number; start: number; key: number; flags: number; scale: number;
  rank: number;
};
export type FallCause = { sourceX: number; sourceY: number; eventTick: number };
export type RegimentContext = {
  tick: number; time: number; dt: number; secPerTick: number;
  heightAt: (x: number, y: number) => number;
  /** Large discontinuity (first frame, seek): place figures and corpses without animation. */
  jump: boolean;
  events: EventIndex;
  units: readonly Unit[];
  onFall: (figure: Figure, regiment: Regiment, start: number) => void;
};

const scratchSlot = { f: 0, l: 0, a: 0 };

export class Regiment {
  readonly kind: UnitKind;
  readonly side: Side;
  readonly special: SpecialRegimentId | null;
  readonly faction: FactionId;
  readonly full: number;
  readonly rankers: number;
  readonly command: readonly Role[];
  readonly figures: Figure[] = [];
  readonly info: FigureKindInfo;
  readonly total: number;
  layout: Layout;
  template: Template;
  /** slot → figure index, -1 when empty. Occupied slots are always the prefix [0, livingRankers). */
  readonly owner: Int16Array;
  livingRankers = 0;
  livingCommand = 0;
  frameFacing: number;
  speed = 0;
  activity: Activity = "idle";
  falls = 0;
  private px: number; private py: number; private pf: number;
  private turnUntil = -1;
  private routing = false;
  private initialised = false;

  constructor(readonly index: number, unit: UnitView, faction: FactionId, figureScaleSetting: number) {
    this.kind = unit.kind; this.side = unit.side; this.special = unit.special ?? null; this.faction = faction;
    this.full = fullStrength(unit.kind, this.special);
    this.rankers = rankersFull(unit.kind, this.special, figureScaleSetting);
    this.command = commandRoles(unit.kind);
    this.total = this.rankers + this.command.length;
    this.info = kindInfo(unit.kind, this.special);
    this.layout = layoutOf(unit);
    this.template = slotTemplate(unit.kind, this.layout, this.rankers);
    this.owner = new Int16Array(this.rankers).fill(-1);
    const base = (unit.id + 1) * 7919;
    const add = (role: Role, slot: number) => {
      const seed = noise(base + this.figures.length * 131);
      const model = role === "ranker" ? rankerModel(unit.kind, this.special) : commandModel(role, unit.kind, this.special);
      const scale = role === "gun" ? gunScale(unit.kind) : figureScale * (1 + (noise(base + this.figures.length * 37 + 5) - 0.5) * 0.07);
      this.figures.push({ index: this.figures.length, role, model, slot, alive: false, x: unit.x, z: unit.y, y: 0, facing: unit.facing,
        hx: NaN, hz: NaN, speed: 0, cycle: seed, seed, state: STATE.idle, start: -10, key: -1, flags: 0, scale, rank: 0 });
    };
    for (let s = 0; s < this.rankers; s++) add("ranker", s);
    for (const role of this.command) add(role, -1);
    const visible = visibleFigures(unit.alive, this.full, this.total);
    this.livingRankers = Math.max(0, visible - this.command.length);
    this.livingCommand = Math.min(this.command.length, visible);
    for (let s = 0; s < this.livingRankers; s++) { this.owner[s] = s; this.figures[s].alive = true; }
    for (let c = 0; c < this.livingCommand; c++) this.figures[this.rankers + c].alive = true;
    this.frameFacing = unit.facing;
    this.px = unit.x; this.py = unit.y; this.pf = unit.facing;
  }

  get visible() { return this.livingRankers + this.livingCommand; }

  /** Returns false when the authoritative strength went up (seek backwards): the caller rebuilds. */
  update(unit: UnitView, ctx: RegimentContext): boolean {
    const target = visibleFigures(unit.alive, this.full, this.total);
    if (target > this.visible) return false;
    const layout = layoutOf(unit);
    if (layout !== this.layout) { this.layout = layout; this.template = slotTemplate(this.kind, layout, this.rankers); }
    // About-face: when the authoritative facing reverses, every man turns where he stands.
    if (this.initialised && Math.abs(angleDiff(unit.facing, this.frameFacing)) > 1.9) this.aboutFace();
    this.frameFacing = unit.facing;
    if (target < this.visible) this.casualties(this.visible - target, unit, ctx);
    this.motion(unit, ctx);
    this.initialised = true;
    return true;
  }

  private aboutFace() {
    const t = this.template;
    const next = new Int16Array(this.rankers).fill(-1);
    for (let s = 0; s < this.rankers; s++) {
      const fig = this.owner[s];
      if (fig < 0) continue;
      let m = t.mirror[s];
      if (m < 0 || next[m] >= 0) m = this.firstFree(next);
      next[m] = fig; this.figures[fig].slot = m;
    }
    this.owner.set(next);
    this.compact();
  }

  private firstFree(arr: Int16Array) { for (let i = 0; i < arr.length; i++) if (arr[i] < 0) return i; return 0; }

  /** Restore the prefix invariant: fill each hole below livingRankers with the nearest figure beyond it. */
  private compact() {
    const t = this.template;
    for (let hole = 0; hole < this.livingRankers; hole++) {
      if (this.owner[hole] >= 0) continue;
      let best = -1, bestD = Infinity;
      for (let s = this.livingRankers; s < this.rankers; s++) {
        if (this.owner[s] < 0) continue;
        const d = Math.hypot(t.f[s] - t.f[hole], t.l[s] - t.l[hole]);
        if (d < bestD) { bestD = d; best = s; }
      }
      if (best < 0) break;
      this.move(best, hole);
    }
  }

  private move(from: number, to: number) {
    const fig = this.owner[from];
    this.owner[to] = fig; this.owner[from] = -1;
    if (fig >= 0) this.figures[fig].slot = to;
  }

  private casualties(count: number, unit: UnitView, ctx: RegimentContext) {
    const ev = ctx.events;
    const src = ev.lossSource[this.index];
    const source = src >= 0 ? ctx.units[src] : undefined;
    const eventTick = ev.loss[this.index];
    const eventTime = Number.isFinite(eventTick) ? ctx.time - Math.max(0, ctx.tick - eventTick) * ctx.secPerTick : ctx.time;
    const c = Math.cos(unit.facing), s = Math.sin(unit.facing);
    // Direction to the attacker in regiment-local axes (front by default).
    let dirF = 1, dirL = 0;
    if (source) {
      const dx = source.x - unit.x, dy = source.y - unit.y, d = Math.hypot(dx, dy) || 1;
      dirF = (dx * c + dy * s) / d; dirL = (-dx * s + dy * c) / d;
    }
    const seedBase = (ev.lossId[this.index] + 3) * 977 + this.falls * 31;
    for (let k = 0; k < count; k++) {
      let victim = -1;
      if (this.livingRankers > 0) {
        let best = -Infinity;
        const t = this.template;
        for (let slot = 0; slot < this.livingRankers; slot++) {
          const score = t.f[slot] * dirF + t.l[slot] * dirL + noise(seedBase + slot * 13 + k * 7) * 0.45;
          if (score > best) { best = score; victim = slot; }
        }
        const fig = this.figures[this.owner[victim]];
        this.owner[victim] = -1;
        this.livingRankers--;
        // Close up: the man behind steps forward, file by file, then the rear rank re-dresses.
        let hole = victim;
        while (this.template.behind[hole] >= 0 && this.owner[this.template.behind[hole]] >= 0) {
          const b = this.template.behind[hole];
          this.move(b, hole); hole = b;
        }
        this.compact();
        this.fall(fig, eventTime, k, ctx);
      } else if (this.livingCommand > 0) {
        this.livingCommand--;
        this.fall(this.figures[this.rankers + this.livingCommand], eventTime, k, ctx);
      }
    }
  }

  private fall(fig: Figure, eventTime: number, k: number, ctx: RegimentContext) {
    fig.alive = false;
    fig.slot = -1;
    this.falls++;
    const stagger = noise(fig.index * 71 + this.falls * 13) * 0.25 + k * 0.03;
    const start = ctx.jump ? ctx.time - 10 : Math.max(eventTime, ctx.time - 0.25) + stagger;
    ctx.onFall(fig, this, start);
  }

  private motion(unit: UnitView, ctx: RegimentContext) {
    const { dt, time, tick } = ctx;
    const moved = Math.hypot(unit.x - this.px, unit.y - this.py);
    const instant = dt > 0 ? moved / dt : 0;
    const k = dt > 0 ? 1 - Math.exp(-dt / 0.3) : 1;
    this.speed = !this.initialised || ctx.jump || moved > 4 ? 0 : this.speed + (Math.min(instant, 40) - this.speed) * k;
    if (dt > 0 && Math.abs(angleDiff(unit.facing, this.pf)) / dt > 0.35) this.turnUntil = time + 0.7;
    this.px = unit.x; this.py = unit.y; this.pf = unit.facing;
    if (this.routing && !unit.routing) this.turnUntil = time + 0.7;
    this.routing = unit.routing;

    const ev = ctx.events, i = this.index;
    const cat = catalog[this.kind];
    const cooldown = cat.cooldown / 0.2;
    const fireAge = Number.isFinite(ev.fire[i]) ? tick - ev.fire[i] : -1;
    const meleeAge = Number.isFinite(ev.melee[i]) ? tick - ev.melee[i] : -1;
    const chargeAge = Number.isFinite(ev.charge[i]) ? tick - ev.charge[i] : Infinity;
    const perTick = this.speed * ctx.secPerTick;
    const speedFrac = perTick / Math.max(0.01, cat.speed * 0.2);
    const moving = tick - unit.lastMove <= 1.5 && this.speed > 0.02;
    this.activity = regimentActivity({
      routing: unit.routing, moving, ranged: cat.ammo > 0 && unit.ammo >= 0,
      charging: !!unit.chargeApproach || chargeAge <= 12 || (this.info.horse && unit.momentum >= 3.2),
      turning: time < this.turnUntil, speedFrac, fireAge, meleeAge,
      fireWindow: Math.min(cooldown * 0.4, Math.max(1.5, 1.3 / Math.max(0.02, ctx.secPerTick))),
      reloadWindow: cooldown * 0.85, meleeWindow: 12,
    });

    const c = Math.cos(unit.facing), s = Math.sin(unit.facing);
    const rout = unit.routing;
    const runFacing = routFacing(this.side);
    const maxSpeed = this.speed * 1.3 + 0.38;
    const fireTime = fireAge >= 0 ? time - fireAge * ctx.secPerTick : time;
    const volleyHalf = regimentFootprint(this.kind, this.layout).front / 2;
    const t = this.template;
    for (let n = 0; n < this.figures.length; n++) {
      const fig = this.figures[n];
      if (!fig.alive) continue;
      let lf: number, ll: number, la: number;
      if (fig.role === "ranker") { lf = t.f[fig.slot]; ll = t.l[fig.slot]; la = t.a[fig.slot]; fig.rank = t.rank[fig.slot]; }
      else { commandSlot(fig.role, this.kind, this.layout, t, scratchSlot); lf = scratchSlot.f; ll = scratchSlot.l; la = scratchSlot.a; fig.rank = 0; }
      let facing = unit.facing + la;
      if (rout && fig.role !== "gun") {
        // Bounded disorder: the block loosens and every man drifts within ±0.55 of his place.
        lf = lf * 1.35 + Math.sin(fig.seed * 91 + time * 0.37) * 0.55;
        ll = ll * 1.35 + Math.cos(fig.seed * 53 + time * 0.31) * 0.55;
        facing = runFacing + (fig.seed - 0.5) * 0.7;
      }
      const tx = unit.x + lf * c - ll * s, tz = unit.y + lf * s + ll * c;
      const dx = tx - fig.x, dz = tz - fig.z, dist = Math.hypot(dx, dz);
      let step = 0;
      if (!this.initialised || ctx.jump || dist > 6) { fig.x = tx; fig.z = tz; fig.facing = facing; step = 0; }
      else if (dist > 1e-4) {
        step = Math.min(dist, maxSpeed * (0.85 + fig.seed * 0.3) * dt);
        fig.x += dx / dist * step; fig.z += dz / dist * step;
      }
      const own = dt > 0 ? step / dt : 0;
      fig.speed += (own - fig.speed) * (dt > 0 ? 1 - Math.exp(-dt / 0.15) : 1);
      // Walking men face where they go when far from their place; otherwise their slot facing.
      const desired = dist > 0.35 && own > 0.1 && !rout ? Math.atan2(dz, dx) : facing;
      const turn = angleDiff(desired, fig.facing), maxTurn = 4 * dt;
      fig.facing += Math.abs(turn) <= maxTurn || !this.initialised || ctx.jump ? turn : Math.sign(turn) * maxTurn;
      if (Math.abs(fig.x - fig.hx) > 0.02 || Math.abs(fig.z - fig.hz) > 0.02) {
        fig.y = ctx.heightAt(fig.x, fig.z); fig.hx = fig.x; fig.hz = fig.z;
      }
      // Pose follows displacement in this frame. The smoothed speed lingers after a
      // stop and otherwise makes a stationary firing rank keep marching in place.
      const state = figureState(this.activity, fig.role, this.info, fig.rank, own, speedFrac);
      const isFire = state === STATE.fire;
      const key = isFire ? 1000 + (Number.isFinite(ev.fire[i]) ? ev.fire[i] : 0) : state;
      if (key !== fig.key) {
        fig.key = key; fig.state = state;
        // Discharge when the volley's ripple reaches this file (same delay as its muzzle flash).
        // A gun recoils exactly at its event (the cannon flash has no delay); crews flinch with it.
        fig.start = !isFire ? time : this.info.gun ? fireTime + (fig.role === "gun" ? 0 : 0.05 + fig.seed * 0.08)
          : fireTime + volleyDelay(ll, volleyHalf) * ctx.secPerTick + fig.seed * 0.04;
      }
      if (state === STATE.march || state === STATE.run || state === STATE.charge || state === STATE.rout)
        fig.cycle = (fig.cycle + (fig.role === "gun" ? own / gunWheelStride(this.kind) : gaitRate(state, this.info.horse, own)) * dt) % 1;
      fig.flags = figureFlags(fig, this.activity, this.info.horse);
    }
  }
}

export function layoutOf(unit: UnitView): Layout {
  const l = unit.pendingFormation ?? unit.formation ?? "line";
  return l === "column" || l === "square" ? l : "line";
}

// ---------------------------------------------------------------- corpses

export type Corpse = {
  model: ModelId; side: Side; x: number; y: number; z: number; facing: number; scale: number; seed: number;
  start: number; fadeStart: number; tag: number;
};
export const corpseFade = 2.5;

// The fallen stay where they fell, up to a cap per quality preset. Corpses draw in the same
// instance buckets as the living (cap = the regiment's starting figures), so a corpse only reuses
// the slot its man vacated: these caps bound CPU fill work, not GPU cost beyond the battle's
// opening frame. M-A3 raised them from 150/260/400 so a 15v15+ field keeps its dead well into the battle.
export const corpseCaps = { low: 250, medium: 500, high: 900 } as const;
export const corpseCapFor = (quality: string) => corpseCaps[quality as keyof typeof corpseCaps] ?? 400;

/** Bounded corpse pool: beyond `cap`, the oldest bodies sink away. No allocation after warm-up. */
export class CorpsePool {
  readonly items: Corpse[] = [];
  private free: Corpse[] = [];
  private fading = 0;
  constructor(readonly cap: number, readonly fadeExtra = 48) {}

  add(model: ModelId, side: Side, x: number, y: number, z: number, facing: number, scale: number, seed: number, start: number, time: number, tag = 0) {
    const item = this.free.pop() ?? { model, side, x, y, z, facing, scale, seed, start, fadeStart: Infinity, tag };
    item.model = model; item.side = side; item.x = x; item.y = y; item.z = z; item.facing = facing; item.scale = scale;
    item.seed = seed; item.start = start; item.fadeStart = Infinity; item.tag = tag;
    this.items.push(item);
    this.enforce(time);
  }

  private enforce(time: number) {
    while (this.items.length - this.fading > this.cap) {
      const oldest = this.items[this.fading];
      oldest.fadeStart = time; this.fading++;
    }
    while (this.fading > this.fadeExtra) this.remove();
  }

  private remove() {
    const item = this.items.shift();
    if (item) { this.free.push(item); this.fading = Math.max(0, this.fading - 1); }
  }

  update(time: number) {
    while (this.fading > 0 && time - this.items[0].fadeStart > corpseFade) this.remove();
  }

  /** Living (non-fading) bodies. */
  get settled() { return this.items.length - this.fading; }

  clear() { while (this.items.length) { this.free.push(this.items.pop()!); } this.fading = 0; }
}
