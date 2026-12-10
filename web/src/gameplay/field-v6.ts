import { artillery, mounted } from "./catalog";
import { active, distance, type Setup, type Unit } from "./field";
import { FieldV5 } from "./field-v5";
import { specialRegiments } from "./factions";
import type { UnitV3 } from "./rules-v3";
import type { Engagement, UnitV4 } from "./rules-v4";
import { artilleryFalloffFloor, regroupClearance, regroupMorale, regroupTicks, rulesV6Changes, version6,
  type RulesV6Changes, type UnitV6 } from "./rules-v6";

const sectorRank: Record<Engagement, number> = { front: 0, flank: 1, rear: 2 };
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Third experimental revision. FieldV5 and older classes, and their recordings, are unchanged;
 * each override below implements one entry of `RulesV6Changes` and is a no-op when it is off.
 */
export class FieldV6 extends FieldV5 {
  override readonly version: string = version6;
  readonly changes: Readonly<RulesV6Changes>;
  /** The cavalry charge whose shot is being computed, if any (set only inside `shot`). */
  private charging: { id: number; target: number; sector: Engagement } | null = null;

  /** `changes` is for ablation measurements only; recordings always replay with every change on. */
  constructor(setup: Setup, changes: Partial<RulesV6Changes> = {}) {
    super(setup);
    this.changes = Object.freeze({ ...rulesV6Changes, ...changes });
    for (const unit of this.frame.units as UnitV6[]) Object.assign(unit, { regroupClear: 0, chargeSector: null });
  }

  override unit(id: number): UnitV6 | undefined { return super.unit(id) as UnitV6 | undefined; }

  override emit(type: string, unit?: Unit, target?: Unit, losses?: { killed: number; wounded: number }) {
    // Every cavalry charge launch (direct or after an approach) emits "charge" exactly once.
    if (type === "charge" && unit && target && this.changes?.chargeSector)
      (unit as UnitV6).chargeSector = super.attackSector(unit, target as UnitV4);
    super.emit(type, unit, target, losses);
  }

  protected override range(unit: Unit) {
    const range = super.range(unit);
    const special = (unit as UnitV6).special;
    if (!this.changes.specialRange || !special || unit.ammo <= 0 || range[1] !== this.rules[unit.kind].range) return range;
    return [range[0], specialRegiments[special].range];
  }

  protected override attackSector(source: Unit, target: UnitV4): Engagement {
    const sector = super.attackSector(source, target);
    const charge = this.charging;
    // V3 clears chargeTarget at the moment of impact, so a null target here means "this shot is the hit".
    if (!charge || charge.id !== source.id || charge.target !== target.id || (source as UnitV3).chargeTarget !== null ||
        target.formation === "square") return sector;
    return sectorRank[charge.sector] > sectorRank[sector] ? charge.sector : sector;
  }

  protected override ownFireModifier(source: UnitV4, target: Unit): number {
    if (this.changes.squareVolley && source.formation === "square" && !source.pendingFormation && mounted(target.kind)) return 1;
    return super.ownFireModifier(source, target);
  }

  protected override shot(source: Unit, enemies: readonly Unit[]) {
    const unit = source as UnitV6;
    const ranged = source.ammo > 0;
    this.charging = this.changes.chargeSector && unit.chargeSector && unit.chargeTarget !== null &&
      this.frame.tick < unit.chargeUntil ? { id: unit.id, target: unit.chargeTarget, sector: unit.chargeSector } : null;
    let shot: ReturnType<FieldV5["shot"]>;
    try { shot = super.shot(source, enemies); } finally { this.charging = null; }
    if (shot && this.changes.artilleryFalloff && ranged && artillery(source.kind)) {
      const half = this.range(source)[1] / 2;
      const gap = distance(source, shot.target);
      if (gap > half) shot.demand = Math.max(1, Math.round(shot.demand *
        (1 - (1 - artilleryFalloffFloor) * Math.min(1, (gap - half) / half))));
    }
    return shot;
  }

  override step() {
    if (this.frame.phase !== "battle") return;
    super.step();
    for (const unit of this.frame.units as UnitV6[]) {
      if (unit.chargeSector && unit.chargeTarget === null) unit.chargeSector = null;
      if (!this.changes.autoRegroup) continue;
      if (!unit.routing || !unit.alive || unit.rallied) { unit.regroupClear = 0; continue; }
      const threatened = this.frame.units.some(enemy => enemy.side !== unit.side && active(enemy) &&
        distance(enemy, unit) < regroupClearance);
      unit.regroupClear = threatened ? 0 : unit.regroupClear + 1;
      if (unit.regroupClear < regroupTicks || this.frame.phase !== "battle") continue;
      // Same effect as a manual rally (which it uses up), at lower morale.
      unit.routing = false;
      unit.morale = round(regroupMorale);
      unit.rallied++;
      unit.regroupClear = 0;
      unit.orders = [];
      unit.activity = "holding";
      this.emit("rally", unit);
    }
  }
}
