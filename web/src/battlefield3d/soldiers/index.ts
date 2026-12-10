// The 3D army layer: every regiment as individual procedural figures (presentation only).
//
// One InstancedMesh per (model, side, level of detail) shares a merged geometry; per-instance
// matrices place figures and a per-instance `aState` drives the shader pose system
// (materials.ts). Figure placement, casualties and animation state come from the pure logic in
// presentation.ts, which reads only the sampled Frame and the authoritative recent Events.
// Original code; all models are procedural (models.ts), nothing is downloaded.
import * as THREE from "three";
import type { FactionId } from "../../gameplay/factions";
import type { Side } from "../../gameplay/field";
import type { ArmyLayer, FrameInput, LayerContext } from "../types";
import { ContactShadows } from "./contact";
import { createSoldierMaterials } from "./materials";
import { buildModel } from "./models";
import {
  CorpsePool, EventIndex, Regiment, STATE, corpseFade, farFigureBoost, type Figure, type ModelId, type RegimentContext, type UnitView,
} from "./presentation";

type Bucket = {
  model: ModelId; side: Side; faction: FactionId; hi: boolean; cap: number; count: number;
  mesh: THREE.InstancedMesh; matrices: Float32Array; states: Float32Array; stateAttr: THREE.InstancedBufferAttribute;
};

// The fallen stay where they fell. Corpses draw in the same instance buckets as the living (cap =
// the regiment's starting figures), so a corpse only reuses the slot its man vacated: these caps
// bound CPU fill work, not GPU cost beyond the battle's opening frame. M-A3 raised them from
// 150/260/400 so a 15v15+ field keeps its dead well into the battle.
const corpseCaps = { low: 250, medium: 500, high: 900 } as const;
// Hi-detail models reach further than before so angled and close views read as full regiments.
const lodDistance = { low: 18, medium: 30, high: 44 } as const;
const contactOpacity = { low: .62, medium: .5, high: .46 } as const;

export function createArmyLayer(ctx: LayerContext): ArmyLayer {
  return new SoldierArmy(ctx);
}

class SoldierArmy implements ArmyLayer {
  readonly object = new THREE.Group();
  private readonly materials = createSoldierMaterials();
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private buckets: Bucket[] = [];
  private bucketIndex = new Map<string, number>();
  private regiments: Regiment[] = [];
  /** Bucket pair (hi = 2k, lo = 2k + 1) per regiment figure. */
  private figureBuckets: Int16Array[] = [];
  private readonly ids = new Map<number, number>();
  private readonly events = new EventIndex();
  private readonly corpses: CorpsePool;
  private lastTick = -Infinity;
  private secPerTick = 0.8;
  private readonly rctx: RegimentContext;
  private readonly indexOf = (id: number | undefined) => id === undefined ? -1 : this.ids.get(id) ?? -1;
  private counts = { figures: 0, horses: 0, guns: 0, drawCalls: 0 };
  private currentTime = 0;
  private contact?: ContactShadows;

  constructor(private readonly ctx: LayerContext) {
    this.object.name = "army";
    this.corpses = new CorpsePool(corpseCaps[ctx.settings.quality] ?? 400);
    this.rctx = {
      tick: 0, time: 0, dt: 0, secPerTick: 0.8, heightAt: ctx.heightAt, jump: true, events: this.events, units: [],
      onFall: (fig, reg, start) => this.onFall(fig, reg, start),
    };
  }

  private factionOf(unit: UnitView): FactionId {
    return unit.faction ?? (unit.side === "blue" ? this.ctx.setup.blueFaction : this.ctx.setup.redFaction) ?? "neutral";
  }

  private geometry(model: ModelId, side: Side, faction: FactionId, hi: boolean) {
    const key = `${model}|${side}|${faction}|${hi ? 1 : 0}`;
    let g = this.geometries.get(key);
    if (!g) { g = buildModel(model, side, faction, hi); this.geometries.set(key, g); }
    return g;
  }

  /** Rebuilds regiments (and meshes when the required capacity changed) from the current frame. */
  private reset(units: readonly UnitView[]) {
    this.corpses.clear();
    this.ids.clear();
    units.forEach((u, i) => this.ids.set(u.id, i));
    this.events.resize(units.length);
    this.regiments = units.map((u, i) => new Regiment(i, u, this.factionOf(u), this.ctx.settings.figureScale));
    const need = new Map<string, { model: ModelId; side: Side; faction: FactionId; count: number }>();
    for (const reg of this.regiments) for (const fig of reg.figures) {
      const key = `${fig.model}|${reg.side}|${reg.faction}`;
      const entry = need.get(key);
      if (entry) entry.count++; else need.set(key, { model: fig.model, side: reg.side, faction: reg.faction, count: 1 });
    }
    const fits = need.size > 0 && [...need].every(([key, e]) => {
      const k = this.bucketIndex.get(key);
      return k !== undefined && this.buckets[2 * k].cap >= e.count;
    });
    if (!fits) this.rebuildMeshes([...need.values()]);
    this.figureBuckets = this.regiments.map(reg => Int16Array.from(reg.figures, fig =>
      this.bucketIndex.get(`${fig.model}|${reg.side}|${reg.faction}`) ?? 0));
  }

  private rebuildMeshes(need: { model: ModelId; side: Side; faction: FactionId; count: number }[]) {
    this.disposeMeshes();
    const shadows = this.ctx.settings.shadowMap > 0;
    this.contact = new ContactShadows(need.reduce((sum, e) => sum + e.count, 0), contactOpacity[this.ctx.settings.quality] ?? .5);
    this.object.add(this.contact.mesh);
    need.forEach((e, k) => {
      this.bucketIndex.set(`${e.model}|${e.side}|${e.faction}`, k);
      for (const hi of [true, false]) {
        const base = this.geometry(e.model, e.side, e.faction, hi);
        const geometry = new THREE.BufferGeometry();
        for (const name of ["position", "normal", "color", "aPart"]) geometry.setAttribute(name, base.getAttribute(name));
        geometry.setIndex(base.getIndex());
        const cap = Math.max(1, e.count);
        const states = new Float32Array(cap * 4);
        const stateAttr = new THREE.InstancedBufferAttribute(states, 4);
        stateAttr.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("aState", stateAttr);
        const mesh = new THREE.InstancedMesh(geometry, this.materials.color, cap);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.customDepthMaterial = this.materials.depth;
        mesh.frustumCulled = false;
        mesh.castShadow = shadows;
        mesh.receiveShadow = shadows;
        mesh.count = 0;
        mesh.visible = false;
        mesh.name = `army:${e.model}:${e.side}:${hi ? "hi" : "lo"}`;
        this.object.add(mesh);
        this.buckets.push({ model: e.model, side: e.side, faction: e.faction, hi, cap, count: 0, mesh,
          matrices: mesh.instanceMatrix.array as Float32Array, states, stateAttr });
      }
    });
  }

  private changedKinds(units: readonly UnitView[]) {
    for (let i = 0; i < units.length; i++) if (this.regiments[i].kind !== units[i].kind || this.regiments[i].side !== units[i].side) return true;
    return false;
  }

  private onFall(fig: Figure, reg: Regiment, start: number) {
    const k = this.figureBuckets[reg.index]?.[fig.index] ?? 0;
    this.corpses.add(fig.model, reg.side, fig.x, fig.y, fig.z, fig.facing, fig.scale, fig.seed, start, this.currentTime, k);
  }

  update(input: FrameInput) {
    const units = input.frame?.units as readonly UnitView[] | undefined;
    if (!units || units.length === 0) { this.hideAll(); return; }
    const { tick, time, dt } = input;
    this.currentTime = time;
    let jump = false;
    if (this.regiments.length !== units.length || tick < this.lastTick - 0.5 || this.changedKinds(units)) {
      this.reset(units); jump = true;
    }
    const dTick = tick - this.lastTick;
    if (Math.abs(dTick) > 12) jump = true;
    if (!jump && dt > 0 && dTick > 1e-4 && dTick < 6) {
      const inst = Math.min(2, Math.max(0.05, dt / dTick));
      this.secPerTick += (inst - this.secPerTick) * Math.min(1, dt * 1.5);
    }
    this.lastTick = tick;
    this.events.scan(input.recent, tick, this.indexOf);
    const r = this.rctx;
    r.tick = tick; r.time = time; r.dt = jump ? 0 : dt; r.secPerTick = this.secPerTick; r.jump = jump; r.units = units;
    for (let i = 0; i < this.regiments.length; i++) {
      if (!this.regiments[i].update(units[i], r)) {
        // Strength went up (seek backwards / replay restart): rebuild without animation.
        this.reset(units); r.jump = true; r.dt = 0;
        for (let j = 0; j < this.regiments.length; j++) this.regiments[j].update(units[j], r);
        break;
      }
    }
    this.corpses.update(time);
    this.materials.uniforms.uTime.value = time;
    this.fill(input.camera, time);
  }

  private fill(camera: THREE.PerspectiveCamera, time: number) {
    for (const b of this.buckets) b.count = 0;
    const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
    const lod = lodDistance[this.ctx.settings.quality] ?? 24, lod2 = lod * lod;
    let figures = 0, horses = 0, guns = 0;
    const contact = this.contact;
    contact?.begin();
    for (let i = 0; i < this.regiments.length; i++) {
      const reg = this.regiments[i], fb = this.figureBuckets[i];
      for (let n = 0; n < reg.figures.length; n++) {
        const fig = reg.figures[n];
        if (!fig.alive) continue;
        const dx = fig.x - cx, dz = fig.z - cz, dy = fig.y - cy, d2 = dx * dx + dz * dz + dy * dy;
        const b = this.buckets[2 * fb[n] + (d2 < lod2 ? 0 : 1)];
        if (!b || b.count >= b.cap) continue;
        const s = d2 > 2500 ? fig.scale * farFigureBoost(Math.sqrt(d2)) : fig.scale;
        write(b, fig.x, fig.y, fig.z, fig.facing, s, fig.state, fig.start, fig.cycle, fig.flags + fig.seed);
        contact?.add(fig.model, fig.x, fig.y, fig.z, fig.facing, s);
        if (fig.model === "gun") guns++; else { figures++; if (reg.info.horse) horses++; }
      }
    }
    const items = this.corpses.items;
    for (let i = 0; i < items.length; i++) {
      const c = items[i];
      const dx = c.x - cx, dz = c.z - cz, dy = c.y - cy, d2 = dx * dx + dz * dz + dy * dy;
      const b = this.buckets[2 * c.tag + (d2 < lod2 ? 0 : 1)];
      if (!b || b.count >= b.cap) continue;
      const fade = Number.isFinite(c.fadeStart) ? Math.min(1, (time - c.fadeStart) / corpseFade) : 0;
      const s = d2 > 2500 ? c.scale * farFigureBoost(Math.sqrt(d2)) : c.scale;
      write(b, c.x, c.y - fade * 0.14, c.z, c.facing, s, STATE.fall, c.start, 0, c.seed);
    }
    let drawCalls = contact?.end() ?? 0;
    for (const b of this.buckets) {
      b.mesh.count = b.count;
      b.mesh.visible = b.count > 0;
      if (b.count === 0) continue;
      drawCalls++;
      const im = b.mesh.instanceMatrix;
      im.clearUpdateRanges(); im.addUpdateRange(0, b.count * 16); im.needsUpdate = true;
      b.stateAttr.clearUpdateRanges(); b.stateAttr.addUpdateRange(0, b.count * 4); b.stateAttr.needsUpdate = true;
    }
    this.counts.figures = figures; this.counts.horses = horses; this.counts.guns = guns; this.counts.drawCalls = drawCalls;
  }

  private hideAll() {
    for (const b of this.buckets) { b.count = 0; b.mesh.count = 0; b.mesh.visible = false; }
    if (this.contact) { this.contact.begin(); this.contact.end(); }
    this.counts.figures = this.counts.horses = this.counts.guns = this.counts.drawCalls = 0;
  }

  stats() {
    return { ...this.counts, corpses: this.corpses.items.length, regiments: this.regiments.length,
      meshes: this.buckets.length, secPerTick: Math.round(this.secPerTick * 1000) / 1000 };
  }

  private disposeMeshes() {
    for (const b of this.buckets) { this.object.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.dispose(); }
    if (this.contact) { this.object.remove(this.contact.mesh); this.contact.dispose(); this.contact = undefined; }
    this.buckets = [];
    this.bucketIndex.clear();
  }

  dispose() {
    this.disposeMeshes();
    for (const g of this.geometries.values()) g.dispose();
    this.geometries.clear();
    this.materials.dispose();
    this.corpses.clear();
    this.regiments = [];
  }
}

function write(b: Bucket, x: number, y: number, z: number, facing: number, s: number, state: number, start: number, cycle: number, w: number) {
  const m = b.matrices, o = b.count * 16, c = Math.cos(facing) * s, sn = Math.sin(facing) * s;
  m[o] = c; m[o + 1] = 0; m[o + 2] = sn; m[o + 3] = 0;
  m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
  m[o + 8] = -sn; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
  const st = b.states, p = b.count * 4;
  st[p] = state; st[p + 1] = start; st[p + 2] = cycle; st[p + 3] = w;
  b.count++;
}
